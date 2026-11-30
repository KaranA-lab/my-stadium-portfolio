// src/components/player.jsx
// First-person controller and camera.
//  - Before ENTER: slow drone orbit of the stadium.
//  - On ENTER: camera swoops down to eye height behind the ball.
//  - Playing: mouse looks around, WASD moves relative to where you look and
//    dribbles the ball, holding left click and drawing a line shoots. The
//    drawn line's end is where the ball goes; its bend is how much it curves.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useBeforePhysicsStep } from '@react-three/rapier';
import { useAtomValue } from 'jotai';
import * as THREE from 'three';
import { cameraZoomStartedAtom, gamePhaseAtom, nearGoalAtom, pointerLockedAtom } from '../state/atoms';
import {
  game,
  store,
  showToast,
  releaseLock,
  resetPlayerAndBall,
  placeBallInFront,
  BALL_RADIUS,
  EYE_HEIGHT,
  WALK_SPEED,
  SPRINT_SPEED,
  ROLL_DAMPING,
  GOAL_WIDTH,
  GOAL_HEIGHT,
  GOAL_DEPTH_BOTTOM,
  SHOOTING_RANGE,
} from '../state/gamestate';
import { playKick } from '../utils/sounds';

const SENSITIVITY = 0.0022;
const GRAVITY = 9.81;
const STEP = 1 / 60; // physics step
const UP = new THREE.Vector3(0, 1, 0);
const ORIGIN = new THREE.Vector3(0, 2, 0);

const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v3 = new THREE.Vector3();
const m4 = new THREE.Matrix4();
const q1 = new THREE.Quaternion();
const q2 = new THREE.Quaternion();
const euler = new THREE.Euler(0, 0, 0, 'YXZ');

const setAtom = (atom, value) => {
  if (store.get(atom) !== value) store.set(atom, value);
};
const clamp = THREE.MathUtils.clamp;
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function forward(yaw, out) {
  return out.set(-Math.sin(yaw), 0, -Math.cos(yaw));
}

// Keep the player out of the goal frames and nets.
function pushOutOfGoals(pos) {
  const layout = game.layout;
  if (!layout) return;
  const hw = GOAL_WIDTH / 2 + 0.45;
  const front = 0.45;
  const back = -GOAL_DEPTH_BOTTOM - 0.45;
  for (const goal of layout.goals) {
    v3.copy(pos).applyMatrix4(goal.inverse);
    if (v3.x <= -hw || v3.x >= hw || v3.z >= front || v3.z <= back) continue;
    const exits = [
      [v3.x + hw, () => (v3.x = -hw)],
      [hw - v3.x, () => (v3.x = hw)],
      [front - v3.z, () => (v3.z = front)],
      [v3.z - back, () => (v3.z = back)],
    ].sort((a, b) => a[0] - b[0]);
    exits[0][1]();
    pos.copy(v3.applyMatrix4(goal.matrix)).setY(0);
  }
}

// Where in the world the end of the drawn line points.
function aimPoint(ray, ballPos) {
  const layout = game.layout;
  let best = null;
  let bestT = Infinity;
  for (const goal of layout.goals) {
    const o = v1.copy(ray.origin).applyMatrix4(goal.inverse);
    const d = v2.copy(ray.direction).transformDirection(goal.inverse);
    if (o.z <= 0 || d.z > -1e-4) continue;
    const t = -o.z / d.z;
    const x = o.x + d.x * t;
    const y = o.y + d.y * t;
    if (Math.abs(x) < GOAL_WIDTH / 2 + 3 && y > -2 && y < GOAL_HEIGHT + 3 && t < bestT) {
      bestT = t;
      best = { goal, x, y };
    }
  }
  if (best) {
    // Aim just behind the goal line so the ball ends up in the net.
    return new THREE.Vector3(best.x, Math.max(best.y, BALL_RADIUS), -0.7).applyMatrix4(best.goal.matrix);
  }
  // Not at a goal: aim at the grass under the line's end, or far along it.
  const { origin, direction } = ray;
  if (direction.y < -0.01) {
    const t = (BALL_RADIUS - origin.y) / direction.y;
    const p = origin.clone().addScaledVector(direction, t);
    if (Math.hypot(p.x - ballPos.x, p.z - ballPos.z) < 45) return p;
  }
  const flat = Math.hypot(direction.x, direction.z) || 1;
  const p = origin.clone().addScaledVector(direction, 30 / flat);
  p.y = clamp(p.y, BALL_RADIUS, 14);
  return p;
}

export default function Player() {
  const { camera } = useThree();
  const get = useThree((s) => s.get);
  const zoomStarted = useAtomValue(cameraZoomStartedAtom);
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const fly = useRef({ progress: 0, fromPos: new THREE.Vector3(), fromQuat: new THREE.Quaternion() });
  const bob = useRef(0);
  const hudTimer = useRef(0);

  // --- phase changes from the ENTER button / navbar --------------------------
  useEffect(() => {
    if (zoomStarted) {
      if (game.phase === 'intro') {
        resetPlayerAndBall();
        fly.current.progress = 0;
        fly.current.fromPos.copy(camera.position);
        fly.current.fromQuat.copy(camera.quaternion);
        game.phase = 'entering';
        setAtom(gamePhaseAtom, 'entering');
      }
    } else {
      game.phase = 'intro';
      game.stroke = null;
      setAtom(gamePhaseAtom, 'intro');
      setAtom(nearGoalAtom, null);
      releaseLock();
    }
  }, [zoomStarted, camera]);

  // --- shooting -------------------------------------------------------------
  const ballOnScreen = () => {
    const body = game.ball.body;
    if (!body) return null;
    const { size } = get();
    const t = body.translation();
    const p = v1.set(t.x, t.y, t.z).project(camera);
    if (p.z > 1 || Math.abs(p.x) > 1.2 || Math.abs(p.y) > 1.2) return null;
    return { x: ((p.x + 1) / 2) * size.width, y: ((1 - p.y) / 2) * size.height };
  };

  const launchShot = (points) => {
    const body = game.ball.body;
    if (!body || !game.ball.possessed || points.length < 2) return;
    const S = points[0];
    const E = points[points.length - 1];
    const len = Math.hypot(E.x - S.x, E.y - S.y);
    if (len < 35) return;
    const duration = Math.max(80, E.t - S.t);

    // How far the line bows sideways (positive = to the right).
    const ux = (E.x - S.x) / len;
    const uy = (E.y - S.y) / len;
    let bulge = 0;
    for (const p of points) {
      const d = ux * (p.y - S.y) - uy * (p.x - S.x);
      if (Math.abs(d) > Math.abs(bulge)) bulge = d;
    }
    const curve = clamp(bulge / len, -0.7, 0.7);

    const { size } = get();
    raycaster.setFromCamera(new THREE.Vector2((E.x / size.width) * 2 - 1, -(E.y / size.height) * 2 + 1), camera);
    const t0 = body.translation();
    const B = new THREE.Vector3(t0.x, t0.y, t0.z);
    const T = aimPoint(raycaster.ray, B);
    const D = T.clone().sub(B);
    let flat = Math.hypot(D.x, D.z);
    if (flat < 2) {
      showToast('Draw the line further out, towards where you want the ball to go');
      return;
    }
    if (flat > 55) {
      D.x *= 55 / flat;
      D.z *= 55 / flat;
      flat = 55;
    }

    // Faster swipe = harder shot. Slow swipes become chips.
    const speed = clamp(15 + (len / duration) * 7, 15, 33);
    const tf = Math.max(0.35, flat / speed);
    const dir = v2.set(D.x / flat, 0, D.z / flat);
    const right = new THREE.Vector3(-dir.z, 0, dir.x);
    const bend = clamp(curve * flat * 0.55, -0.32 * flat, 0.32 * flat);
    // A constant sideways pull bows the path by a*t^2/8, so this bends it by `bend` metres.
    const side = right.multiplyScalar((-8 * bend) / (tf * tf));
    const accel = side.clone().setY(-GRAVITY);
    // Solve the launch velocity so the ball lands on the target (matches the physics step).
    const v0 = D.clone()
      .addScaledVector(accel, -0.5 * tf * tf)
      .addScaledVector(accel, -0.5 * tf * STEP)
      .divideScalar(tf);

    body.setLinearDamping(0);
    body.setLinvel({ x: v0.x, y: v0.y, z: v0.z }, true);
    body.setAngvel(
      { x: (v0.z / BALL_RADIUS) * 0.2, y: clamp(bend * 5, -35, 35), z: (-v0.x / BALL_RADIUS) * 0.2 },
      true
    );
    game.shot = { elapsed: 0, tf, side, hit: false, restored: false };
    game.ball.possessed = false;
    playKick(clamp(speed / 30, 0.4, 1));
  };

  // --- input ------------------------------------------------------------------
  useEffect(() => {
    const keys = game.input.keys;
    const canPlay = () => game.phase === 'play' && game.locked && !game.overlayOpen;

    const onKeyDown = (e) => {
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code) && game.phase !== 'intro') {
        e.preventDefault();
      }
      keys.add(e.code);
      if (!canPlay() || e.repeat) return;
      if (e.code === 'KeyR') {
        placeBallInFront();
      } else if (e.code === 'Space') {
        if (!game.ball.possessed) {
          showToast('Walk into the ball first');
          return;
        }
        // Quick shot: straight at the crosshair.
        const start = ballOnScreen();
        const { size } = get();
        if (!start) return;
        const now = performance.now();
        launchShot([
          { ...start, t: now - 260 },
          { x: size.width / 2, y: size.height / 2, t: now },
        ]);
      }
    };
    const onKeyUp = (e) => keys.delete(e.code);
    const onBlur = () => keys.clear();

    const onMouseMove = (e) => {
      if (!canPlay()) return;
      const mx = clamp(e.movementX, -300, 300);
      const my = clamp(e.movementY, -300, 300);
      const s = game.stroke;
      if (s) {
        const { size } = get();
        s.cursor.x = clamp(s.cursor.x + mx, 0, size.width);
        s.cursor.y = clamp(s.cursor.y + my, 0, size.height);
        const last = s.points[s.points.length - 1];
        if (Math.hypot(s.cursor.x - last.x, s.cursor.y - last.y) > 3) {
          s.points.push({ x: s.cursor.x, y: s.cursor.y, t: performance.now() });
        }
      } else {
        game.look.yaw -= mx * SENSITIVITY;
        game.look.pitch = clamp(game.look.pitch - my * SENSITIVITY, -1.35, 1.05);
      }
    };
    const onMouseDown = (e) => {
      if (e.button !== 0 || !canPlay()) return;
      if (!game.ball.possessed) {
        showToast('Walk into the ball first, then draw your shot');
        return;
      }
      const { size } = get();
      const start = ballOnScreen() || { x: size.width / 2, y: size.height * 0.85 };
      game.stroke = { points: [{ ...start, t: performance.now() }], cursor: { ...start } };
    };
    const onMouseUp = (e) => {
      if (e.button !== 0 || !game.stroke) return;
      const s = game.stroke;
      game.stroke = null;
      game.lastStroke = { points: s.points, released: performance.now() };
      if (canPlay()) launchShot(s.points);
    };
    const onLockChange = () => {
      game.locked = !!game.canvas && document.pointerLockElement === game.canvas;
      if (!game.locked) {
        game.stroke = null;
        keys.clear();
      }
      setAtom(pointerLockedAtom, game.locked);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('mouseup', onMouseUp);
    document.addEventListener('pointerlockchange', onLockChange);
    onLockChange();
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('mouseup', onMouseUp);
      document.removeEventListener('pointerlockchange', onLockChange);
    };
    // launchShot/ballOnScreen only read refs and the store
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera, get]);

  // --- ball control, runs every physics step --------------------------------
  useBeforePhysicsStep((world) => {
    const body = game.ball.body;
    if (!body) return;
    const h = world.timestep;
    const t = body.translation();
    const v = body.linvel();

    // Curved shot: keep pulling sideways for the planned flight time.
    const shot = game.shot;
    if (shot) {
      shot.elapsed += h;
      const curving = !shot.hit && shot.elapsed <= shot.tf * 1.15;
      if (curving) {
        const m = body.mass();
        body.applyImpulse({ x: shot.side.x * m * h, y: 0, z: shot.side.z * m * h }, true);
      } else if (!shot.restored) {
        shot.restored = true;
        body.setLinearDamping(ROLL_DAMPING);
      }
      if (shot.elapsed > shot.tf + 1.2) game.shot = null;
    }

    // Lost ball (should not happen, but just in case).
    if (t.y < -3 || Math.abs(t.x) > 200 || Math.abs(t.z) > 200) {
      placeBallInFront();
      return;
    }

    // Possession: close to the ball, ball on the ground, not mid-shot.
    const p = game.player.pos;
    const pv = game.player.vel;
    const dist = Math.hypot(t.x - p.x, t.z - p.z);
    if (game.phase !== 'play' || game.overlayOpen || game.scoredFrom !== null) game.ball.possessed = false;
    else if (!game.shot && dist < 2.3 && t.y < 0.45 && Math.hypot(v.x, v.z) < 12) game.ball.possessed = true;
    else if (dist > 3.2) game.ball.possessed = false;
    if (!game.ball.possessed) return;

    const speed = Math.hypot(pv.x, pv.z);
    if (speed > 0.35) {
      // Dribble: keep the ball rolling just ahead of you, in the direction you look.
      const lead = 1.8 + speed * 0.08;
      const fx = -Math.sin(game.look.yaw);
      const fz = -Math.cos(game.look.yaw);
      let vx = pv.x + (p.x + fx * lead - t.x) * 7;
      let vz = pv.z + (p.z + fz * lead - t.z) * 7;
      const m = Math.hypot(vx, vz);
      if (m > 16) {
        vx *= 16 / m;
        vz *= 16 / m;
      }
      body.setLinvel({ x: vx, y: Math.min(v.y, 0.5), z: vz }, true);
      body.setAngvel({ x: vz / BALL_RADIUS, y: 0, z: -vx / BALL_RADIUS }, true);
    } else {
      // Standing still: trap the ball.
      const k = Math.exp(-5 * h);
      body.setLinvel({ x: v.x * k, y: v.y, z: v.z * k }, true);
    }
  });

  // --- camera and movement, every frame --------------------------------------
  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const layout = game.layout;
    camera.rotation.order = 'YXZ';

    if (game.phase === 'intro') {
      // Slow drone orbit around the stadium.
      const r = (layout?.length ?? 90) * 1.6;
      const a = state.clock.elapsedTime * 0.035;
      v1.set(Math.cos(a) * r, r * 0.62, Math.sin(a) * r * 0.82);
      camera.position.lerp(v1, 1 - Math.exp(-dt * 1.2));
      m4.lookAt(camera.position, ORIGIN, UP);
      q1.setFromRotationMatrix(m4);
      camera.quaternion.slerp(q1, 1 - Math.exp(-dt * 2.5));
      setFov(camera, 55, dt);
      return;
    }

    const pos = game.player.pos;
    const yaw = game.look.yaw;

    if (game.phase === 'entering') {
      const f = fly.current;
      f.progress = Math.min(1, f.progress + dt / 2.6);
      const k = ease(f.progress);
      const eye = v1.set(pos.x, EYE_HEIGHT, pos.z);
      const ctrl = v2.set(f.fromPos.x * 0.3 + eye.x * 0.7, Math.max(f.fromPos.y, 20) * 0.75, f.fromPos.z * 0.3 + eye.z * 0.7);
      camera.position
        .copy(f.fromPos)
        .multiplyScalar((1 - k) * (1 - k))
        .addScaledVector(ctrl, 2 * (1 - k) * k)
        .addScaledVector(eye, k * k);
      // Look at the ball on the way down, then settle into the player's view.
      m4.lookAt(camera.position, v3.set(0, BALL_RADIUS, 0), UP);
      q1.setFromRotationMatrix(m4);
      q2.setFromEuler(euler.set(game.look.pitch, yaw, 0, 'YXZ'));
      camera.quaternion.slerpQuaternions(f.fromQuat, q1, Math.min(1, k * 1.6));
      camera.quaternion.slerp(q2, THREE.MathUtils.smoothstep(k, 0.65, 1));
      setFov(camera, 72, dt);
      if (f.progress >= 1) {
        game.phase = 'play';
        setAtom(gamePhaseAtom, 'play');
      }
      return;
    }

    // --- play: WASD relative to where you're looking -----------------------
    const keys = game.input.keys;
    let fwdIn = 0;
    let rightIn = 0;
    if (game.locked && !game.overlayOpen) {
      fwdIn = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
      rightIn = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    }
    const joy = game.input.joystick;
    if (joy && !game.overlayOpen) {
      fwdIn -= joy.y;
      rightIn += joy.x;
    }
    const n = Math.hypot(fwdIn, rightIn);
    if (n > 1) {
      fwdIn /= n;
      rightIn /= n;
    }
    const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight');
    const maxSpeed = sprint ? SPRINT_SPEED : WALK_SPEED;
    const fwd = forward(yaw, v1);
    const right = v2.set(Math.cos(yaw), 0, -Math.sin(yaw));
    const target = v3.copy(fwd).multiplyScalar(fwdIn * maxSpeed).addScaledVector(right, rightIn * maxSpeed);
    const vel = game.player.vel;
    vel.lerp(target, 1 - Math.exp(-dt * 11));
    pos.addScaledVector(vel, dt);
    if (layout) {
      const b = layout.bounds;
      pos.x = clamp(pos.x, b.minX, b.maxX);
      pos.z = clamp(pos.z, b.minZ, b.maxZ);
      pushOutOfGoals(pos);
    }

    // Camera at eye height with a little head bob.
    const speed = Math.hypot(vel.x, vel.z);
    bob.current += dt * speed * 1.75;
    const bobAmt = Math.min(1, speed / WALK_SPEED);
    camera.position.set(pos.x, EYE_HEIGHT + Math.sin(bob.current * 2) * 0.03 * bobAmt, pos.z);
    camera.rotation.set(game.look.pitch, yaw, Math.sin(bob.current) * 0.006 * bobAmt);
    setFov(camera, sprint && speed > WALK_SPEED ? 77 : 72, dt);

    // HUD: off-screen ball arrow (every frame) and goal prompt (5x a second).
    updateBallArrow(camera, get().size);
    hudTimer.current -= dt;
    if (hudTimer.current <= 0 && layout) {
      hudTimer.current = 0.2;
      let near = null;
      let bestD = SHOOTING_RANGE;
      const look = forward(yaw, v1);
      for (const goal of layout.goals) {
        v2.copy(pos).applyMatrix4(goal.inverse);
        if (v2.z < 1.5) continue;
        const d = Math.hypot(v2.x, v2.z);
        v3.copy(goal.position).sub(pos).setY(0).normalize();
        if (d < bestD && look.dot(v3) > 0.55) {
          bestD = d;
          near = goal.index;
        }
      }
      game.nearGoal = near;
      setAtom(nearGoalAtom, near);
    }
  });

  return null;
}

function setFov(camera, fov, dt) {
  if (Math.abs(camera.fov - fov) < 0.05) return;
  camera.fov += (fov - camera.fov) * (1 - Math.exp(-dt * 4));
  camera.updateProjectionMatrix();
}

const arrowV = new THREE.Vector3();
const camFwd = new THREE.Vector3();
function updateBallArrow(camera, size) {
  const body = game.ball.body;
  if (!body) {
    game.hud.arrow = null;
    return;
  }
  const t = body.translation();
  arrowV.set(t.x, t.y, t.z);
  camera.getWorldDirection(camFwd);
  const behind = arrowV.clone().sub(camera.position).dot(camFwd) < 0;
  arrowV.project(camera);
  let x = arrowV.x;
  let y = arrowV.y;
  if (!behind && Math.abs(x) < 0.94 && Math.abs(y) < 0.92) {
    game.hud.arrow = null;
    return;
  }
  if (behind) {
    x = -x;
    y = -y;
    if (Math.abs(x) < 0.01 && Math.abs(y) < 0.01) y = -1;
  }
  const s = 1 / Math.max(Math.abs(x) / 0.9, Math.abs(y) / 0.84);
  game.hud.arrow = {
    x: ((x * s + 1) / 2) * size.width,
    y: ((1 - y * s) / 2) * size.height,
    angle: Math.atan2(-y, x),
  };
}
