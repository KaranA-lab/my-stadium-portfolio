// src/components/player.jsx
// First-person controller and camera.
//  - Before ENTER: slow drone orbit of the stadium.
//  - On ENTER: camera swoops down to eye height behind the ball.
//  - Playing (kept deliberately simple):
//      W / S  run forward / back with the ball,  A / D  turn left / right
//      Mouse  click where you want the ball to go, or draw a curved line to bend it
//    The ball comes back to your feet by itself after a missed shot.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useBeforePhysicsStep } from '@react-three/rapier';
import { useAtomValue } from 'jotai';
import * as THREE from 'three';
import { cameraZoomStartedAtom, gamePhaseAtom, nearGoalAtom } from '../state/atoms';
import {
  game,
  store,
  showToast,
  resetPlayerAndBall,
  placeBallInFront,
  BALL_RADIUS,
  EYE_HEIGHT,
  RUN_SPEED,
  BACK_SPEED,
  TURN_SPEED,
  ROLL_DAMPING,
  VIEW_PITCH,
  GOAL_WIDTH,
  GOAL_HEIGHT,
  GOAL_DEPTH_BOTTOM,
  SHOOTING_RANGE,
} from '../state/gamestate';
import { playKick } from '../utils/sounds';
import { IS_TOUCH } from '../state/quality';

const GRAVITY = 9.81;
const STEP = 1 / 60; // physics step
const DRAW_PX = 25; // shorter than this = a tap, not a drawn line
const LOOK_SENS = IS_TOUCH ? 0.0075 : 0.0045; // radians per pixel dragged
const PITCH_MIN = -1.0;
const PITCH_MAX = 0.35;
const BALL_RETURN_AFTER = 1; // seconds a missed ball sits still before it comes back
const OUT_RETURN_AFTER = 0.4; // seconds a ball can be out of play before it comes back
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
const pressed = (keys, ...codes) => codes.some((c) => keys.has(c));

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

// Where in the world the end of the drawn line (or the click) points.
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
  // Not at a goal: aim at the grass under the pointer, or far along it.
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
  const gl = useThree((s) => s.gl);
  const zoomStarted = useAtomValue(cameraZoomStartedAtom);
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const fly = useRef({ progress: 0, fromPos: new THREE.Vector3(), fromQuat: new THREE.Quaternion() });
  const bob = useRef(0);
  const hudTimer = useRef(0);
  const idleBall = useRef(0);
  const outBall = useRef(0);
  const gesture = useRef(null); // the press currently on the canvas: shoot or look
  const lastYaw = useRef(game.look.yaw);

  // --- phase changes from the ENTER button / navbar --------------------------
  useEffect(() => {
    if (zoomStarted) {
      if (game.phase === 'intro' && game.resumeOnMount) {
        // Back from a project page: carry on from where you were, no fly-in.
        game.resumeOnMount = false;
        placeBallInFront();
        camera.position.set(game.player.pos.x, EYE_HEIGHT, game.player.pos.z);
        camera.rotation.set(game.look.pitch, game.look.yaw, 0, 'YXZ');
        camera.fov = playFov(get().size);
        camera.updateProjectionMatrix();
        game.phase = 'play';
        setAtom(gamePhaseAtom, 'play');
      } else if (game.phase === 'intro') {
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
    }
  }, [zoomStarted, camera, get]);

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
    if (!body || points.length < 2) return;
    const S = points[0];
    const E = points[points.length - 1];
    const len = Math.hypot(E.x - S.x, E.y - S.y);
    if (len < 10) return;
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
    if (flat < 2) return;
    if (flat > 55) {
      D.x *= 55 / flat;
      D.z *= 55 / flat;
      flat = 55;
    }

    // Faster swipe = harder shot. Slow swipes become chips.
    const speed = clamp(15 + (len / duration) * 7, 17, 32);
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
    game.shotsTaken += 1;
    playKick(clamp(speed / 30, 0.4, 1));
  };

  // --- input: keyboard + mouse / touch (no pointer lock needed) ---------------
  //  Press on the ball and draw          -> shoot
  //  Press anywhere else and drag        -> turn and look around
  //  Right-drag (mouse) anywhere         -> look around
  useEffect(() => {
    const keys = game.input.keys;
    const canvas = gl.domElement;
    canvas.style.touchAction = 'none'; // fingers draw / look instead of scrolling the page
    const canPlay = () => game.phase === 'play' && !game.overlayOpen;
    const GAME_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];

    const onKeyDown = (e) => {
      if (GAME_KEYS.includes(e.code) && game.phase !== 'intro') e.preventDefault();
      keys.add(e.code);
    };
    const onKeyUp = (e) => keys.delete(e.code);
    const onBlur = () => keys.clear();

    const toCanvas = (e) => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top, t: performance.now() };
    };
    const onBall = (p) => {
      const b = ballOnScreen();
      if (!b) return false;
      const { size } = get();
      const radius = Math.max(80, 0.12 * Math.min(size.width, size.height));
      return Math.hypot(p.x - b.x, p.y - b.y) < radius;
    };

    const onPointerDown = (e) => {
      if (!canPlay() || gesture.current) return;
      const mouse = e.pointerType === 'mouse';
      if (mouse && e.button !== 0 && e.button !== 2) return;
      e.preventDefault();
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Capture refused; the gesture still works while the pointer stays on the canvas.
      }
      const p = toCanvas(e);
      if ((!mouse || e.button === 0) && onBall(p)) {
        gesture.current = { kind: 'shoot', id: e.pointerId };
        game.stroke = { points: [p] };
      } else {
        gesture.current = { kind: 'look', id: e.pointerId, x: p.x, y: p.y };
        if (mouse) canvas.style.cursor = 'grabbing';
      }
    };
    const onPointerMove = (e) => {
      const g = gesture.current;
      if (!g) {
        // Mouse hover: hint what a press would do here.
        if (e.pointerType === 'mouse' && canPlay()) {
          canvas.style.cursor = game.ball.possessed && onBall(toCanvas(e)) ? 'crosshair' : 'grab';
        }
        return;
      }
      if (e.pointerId !== g.id) return;
      const p = toCanvas(e);
      if (g.kind === 'look') {
        game.look.yaw -= (p.x - g.x) * LOOK_SENS;
        game.look.pitch = clamp(game.look.pitch - (p.y - g.y) * LOOK_SENS, PITCH_MIN, PITCH_MAX);
        g.x = p.x;
        g.y = p.y;
        return;
      }
      const s = game.stroke;
      if (!s) return;
      const last = s.points[s.points.length - 1];
      if (Math.hypot(p.x - last.x, p.y - last.y) > 3) s.points.push(p);
    };
    const endGesture = (e, cancelled) => {
      const g = gesture.current;
      if (!g || e.pointerId !== g.id) return;
      gesture.current = null;
      if (g.kind === 'look') {
        if (e.pointerType === 'mouse') canvas.style.cursor = 'grab';
        return;
      }
      const s = game.stroke;
      game.stroke = null;
      if (!s || cancelled || !canPlay()) return;
      const end = toCanvas(e);
      s.points.push(end);
      const first = s.points[0];
      if (Math.hypot(end.x - first.x, end.y - first.y) < DRAW_PX) return; // just a tap
      if (!game.ball.possessed) {
        showToast('Run into the ball first, then draw');
        return;
      }
      // The line's end is the target, its bend is the curve.
      game.lastStroke = { points: s.points, released: performance.now() };
      launchShot(s.points);
    };
    const onPointerUp = (e) => endGesture(e, false);
    const onPointerCancel = (e) => endGesture(e, true);
    const onContextMenu = (e) => e.preventDefault(); // right-drag looks around

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerCancel);
    canvas.addEventListener('contextmenu', onContextMenu);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerCancel);
      canvas.removeEventListener('contextmenu', onContextMenu);
    };
    // launchShot/ballOnScreen only read refs and the store
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera, get, gl]);

  useEffect(() => {
    gl.domElement.style.cursor = zoomStarted ? 'grab' : '';
  }, [gl, zoomStarted]);

  // --- ball control, runs every physics step --------------------------------
  useBeforePhysicsStep((world) => {
    const body = game.ball.body;
    if (!body || game.ball.world !== world) return;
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
    const ballSpeed = Math.hypot(v.x, v.z);
    if (game.phase !== 'play' || game.overlayOpen || game.scoredFrom !== null) game.ball.possessed = false;
    else if (!game.shot && dist < 2.6 && t.y < 0.45 && ballSpeed < 12) game.ball.possessed = true;
    else if (dist > 3.4) game.ball.possessed = false;

    // A loose ball comes straight back to your feet: quickly once it's over the
    // touchline or goal line (and not in a goal), or once a miss stops rolling.
    const loose = !game.ball.possessed && game.phase === 'play' && !game.overlayOpen && game.scoredFrom === null;
    const layout = game.layout;
    const out =
      layout &&
      (Math.abs(t.x) > layout.length / 2 + BALL_RADIUS || Math.abs(t.z) > layout.width / 2 + BALL_RADIUS);
    if (loose && out) {
      outBall.current += h;
      if (outBall.current > OUT_RETURN_AFTER) {
        outBall.current = 0;
        idleBall.current = 0;
        placeBallInFront();
        return;
      }
    } else {
      outBall.current = 0;
    }
    if (loose && !game.shot) {
      idleBall.current = ballSpeed < 0.6 ? idleBall.current + h : 0;
      if (idleBall.current > BALL_RETURN_AFTER) {
        idleBall.current = 0;
        placeBallInFront();
      }
    } else {
      idleBall.current = 0;
    }
    if (!game.ball.possessed) return;

    const speed = Math.hypot(pv.x, pv.z);
    if (speed > 0.3 || game.player.turning) {
      // Dribble: keep the ball rolling just ahead of you, in the direction you face.
      const lead = 1.8 + speed * 0.08;
      const fx = -Math.sin(game.look.yaw);
      const fz = -Math.cos(game.look.yaw);
      let vx = pv.x + (p.x + fx * lead - t.x) * 8;
      let vz = pv.z + (p.z + fz * lead - t.z) * 8;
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
      q2.setFromEuler(euler.set(game.look.pitch, game.look.yaw, 0, 'YXZ'));
      camera.quaternion.slerpQuaternions(f.fromQuat, q1, Math.min(1, k * 1.6));
      camera.quaternion.slerp(q2, THREE.MathUtils.smoothstep(k, 0.65, 1));
      setFov(camera, playFov(get().size), dt);
      if (f.progress >= 1) {
        game.phase = 'play';
        game.hasPlayed = true;
        setAtom(gamePhaseAtom, 'play');
      }
      return;
    }

    // --- play: W/S run, A/D turn; joystick runs in any direction; drag looks ----
    const keys = game.input.keys;
    let move = 0;
    let turn = 0;
    let strafe = 0;
    if (!game.overlayOpen) {
      move = (pressed(keys, 'KeyW', 'ArrowUp') ? 1 : 0) - (pressed(keys, 'KeyS', 'ArrowDown') ? 1 : 0);
      turn = (pressed(keys, 'KeyA', 'ArrowLeft') ? 1 : 0) - (pressed(keys, 'KeyD', 'ArrowRight') ? 1 : 0);
      const joy = game.input.joystick;
      if (joy) {
        move = clamp(move - joy.y, -1, 1);
        strafe = clamp(joy.x, -1, 1);
      }
    }
    game.look.yaw += turn * TURN_SPEED * dt;
    const yaw = game.look.yaw;
    // Turning by keys or by dragging both swing a dribbled ball round in front.
    game.player.turning = Math.abs(yaw - lastYaw.current) > 1e-4;
    lastYaw.current = yaw;
    // Running tilts the view back down to the ball after looking around.
    if ((move !== 0 || strafe !== 0) && gesture.current?.kind !== 'look') {
      game.look.pitch += (VIEW_PITCH - game.look.pitch) * (1 - Math.exp(-dt * 2.5));
    }

    const fwd = forward(yaw, v1);
    const target = v2
      .copy(fwd)
      .multiplyScalar(move > 0 ? move * RUN_SPEED : move * BACK_SPEED)
      .addScaledVector(v3.set(Math.cos(yaw), 0, -Math.sin(yaw)), strafe * RUN_SPEED * 0.85);
    if (target.length() > RUN_SPEED) target.setLength(RUN_SPEED);
    const vel = game.player.vel;
    vel.lerp(target, 1 - Math.exp(-dt * 6)); // eases into the run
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
    const bobAmt = Math.min(1, speed / RUN_SPEED);
    camera.position.set(pos.x, EYE_HEIGHT + Math.sin(bob.current * 2) * 0.03 * bobAmt, pos.z);
    camera.rotation.set(game.look.pitch, yaw, Math.sin(bob.current) * 0.006 * bobAmt);
    const size = get().size;
    setFov(camera, playFov(size), dt);

    // HUD: off-screen ball arrow and the "draw to shoot" guide (every frame),
    // goal prompt (5x a second).
    updateBallArrow(camera, size);
    const showGuide =
      layout &&
      game.ball.possessed &&
      !game.stroke &&
      !game.shot &&
      !game.overlayOpen &&
      speed < 0.8 &&
      (game.shotsTaken === 0 || game.nearGoal !== null);
    game.hud.hint = showGuide ? guideLine(camera, size, layout) : null;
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

// Screen positions for the guide line: from the ball to the middle of the goal
// you're lined up on (or the goal most in front of you). Null if either is off screen.
const guideV = new THREE.Vector3();
function toScreen(v, camera, size) {
  guideV.copy(v).project(camera);
  if (guideV.z > 1 || Math.abs(guideV.x) > 0.95 || Math.abs(guideV.y) > 0.95) return null;
  return { x: ((guideV.x + 1) / 2) * size.width, y: ((1 - guideV.y) / 2) * size.height, ndcX: guideV.x };
}
function guideLine(camera, size, layout) {
  const body = game.ball.body;
  if (!body) return null;
  const t = body.translation();
  const from = toScreen(guideV.set(t.x, t.y, t.z), camera, size);
  if (!from) return null;
  let goal = game.nearGoal !== null ? layout.goals[game.nearGoal] : null;
  let to = null;
  if (goal) {
    to = toScreen(new THREE.Vector3(0, GOAL_HEIGHT * 0.55, -0.4).applyMatrix4(goal.matrix), camera, size);
  } else {
    for (const g of layout.goals) {
      const p = toScreen(new THREE.Vector3(0, GOAL_HEIGHT * 0.55, -0.4).applyMatrix4(g.matrix), camera, size);
      if (p && (!to || Math.abs(p.ndcX) < Math.abs(to.ndcX))) {
        to = p;
        goal = g;
      }
    }
  }
  if (!to || from.y - to.y < 40) return null;
  return { from, to, goal: goal.index };
}

// Vertical field of view for first person. On an upright phone the screen is
// narrow, so widen it to keep about 62 degrees visible side to side.
function playFov(size) {
  const aspect = size.width / Math.max(1, size.height);
  if (aspect >= 1) return 72;
  const vertical = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(62) / 2) / aspect));
  return clamp(vertical, 72, 95);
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
