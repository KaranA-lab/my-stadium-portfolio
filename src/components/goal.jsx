// src/components/goal.jsx
// Full-size goal: white frame, back stanchions, a cloth net that bulges when the
// ball hits it, colliders for posts and net, a shooting-spot ring, a floating
// marker and an LED board naming the project behind it.
import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { RigidBody, CuboidCollider, CylinderCollider, CoefficientCombineRule, useBeforePhysicsStep } from '@react-three/rapier';
import * as THREE from 'three';
import {
  game,
  emit,
  BALL_RADIUS,
  GOAL_WIDTH as W,
  GOAL_HEIGHT as H,
  GOAL_DEPTH_TOP as DT,
  GOAL_DEPTH_BOTTOM as DB,
  POST_RADIUS,
  BOARD_GAP_END,
  BOARD_GAP_SIDE,
} from '../state/gamestate';
import { NetCloth } from '../utils/netcloth';
import { createProjectBoardTexture } from '../utils/proceduraltextures';

const frameMat = new THREE.MeshStandardMaterial({ color: '#f4f5f2', roughness: 0.32, metalness: 0.1 });
const backBarMat = new THREE.MeshStandardMaterial({ color: '#b9bec4', roughness: 0.5, metalness: 0.4 });
const netMat = new THREE.LineBasicMaterial({ color: '#e9ecef', transparent: true, opacity: 0.42, depthWrite: false });
const UP = new THREE.Vector3(0, 1, 0);
const NET_OFFSET = 0.45; // how far the net can stretch before the hidden backstop
const ballLocal = new THREE.Vector3();
const ballWorld = new THREE.Vector3();
const velLocal = new THREE.Vector3();
const tmpV = new THREE.Vector3();
const DEAD = { restitution: 0, restitutionCombineRule: CoefficientCombineRule.Min, friction: 1 };

// Resting net surfaces in goal space, with outward normals.
const NET_PLANES = [
  {
    point: new THREE.Vector3(0, 0, -DB),
    normal: new THREE.Vector3(0, DB - DT, -H).normalize(),
    covers: (p) => Math.abs(p.x) < W / 2 + 0.3,
  },
  { point: new THREE.Vector3(0, H, 0), normal: new THREE.Vector3(0, 1, 0), covers: (p) => p.z < 0 && Math.abs(p.x) < W / 2 },
  { point: new THREE.Vector3(-W / 2, 0, 0), normal: new THREE.Vector3(-1, 0, 0), covers: (p) => p.z < 0 && p.y < H },
  { point: new THREE.Vector3(W / 2, 0, 0), normal: new THREE.Vector3(1, 0, 0), covers: (p) => p.z < 0 && p.y < H },
];

function Bar({ from, to, radius, material, castShadow = true }) {
  const { position, quaternion, length } = useMemo(() => {
    const a = new THREE.Vector3(...from);
    const b = new THREE.Vector3(...to);
    const dir = b.clone().sub(a);
    return {
      position: a.clone().add(b).multiplyScalar(0.5),
      quaternion: new THREE.Quaternion().setFromUnitVectors(UP, dir.clone().normalize()),
      length: dir.length(),
    };
  }, [from, to]);
  return (
    <mesh position={position} quaternion={quaternion} material={material} castShadow={castShadow} receiveShadow>
      <cylinderGeometry args={[radius, radius, length, 16]} />
    </mesh>
  );
}

function ballInGoal(local, margin = 0) {
  return (
    local.z < 0 &&
    local.z > -DB - 0.4 &&
    Math.abs(local.x) < W / 2 + margin &&
    local.y < H + margin &&
    local.y > -1
  );
}

export default function Goal({ goal, spotDistance }) {
  const { index } = goal;
  const isEnd = index === 0 || index === 2;
  const boardZ = -((isEnd ? BOARD_GAP_END : BOARD_GAP_SIDE) - 0.14);

  const cloth = useMemo(() => {
    const v = (x, y, z) => new THREE.Vector3(x, y, z);
    const hw = W / 2;
    const net = new NetCloth(
      [
        { corners: [v(-hw, H, 0), v(hw, H, 0), v(hw, H, -DT), v(-hw, H, -DT)] }, // roof
        { corners: [v(-hw, H, -DT), v(hw, H, -DT), v(hw, 0, -DB), v(-hw, 0, -DB)] }, // back
        { corners: [v(-hw, 0, 0), v(-hw, 0, -DB), v(-hw, H, -DT), v(-hw, H, 0)] }, // left side
        { corners: [v(hw, 0, 0), v(hw, 0, -DB), v(hw, H, -DT), v(hw, H, 0)] }, // right side
      ],
      { interior: v(0, H / 2, -DT / 2) }
    );
    net.settle();
    return net;
  }, []);

  const boardTex = useMemo(() => createProjectBoardTexture(index), [index]);
  const invQuat = useMemo(() => goal.quaternion.clone().invert(), [goal]);
  const ringMat = useRef();
  const marker = useRef();
  const markerMat = useRef();
  const sim = useRef({ acc: 0, awakeFor: 0, scored: false, inside: false, prevZ: 1 });

  useEffect(() => () => {
    cloth.geometry.dispose();
    boardTex.dispose();
  }, [cloth, boardTex]);

  // Runs every physics step so even a 30 m/s shot can't skip past it.
  useBeforePhysicsStep((world) => {
    const body = game.ball.body;
    if (!body || game.ball.world !== world) return;
    const s = sim.current;
    const t = body.translation();
    ballLocal.set(t.x, t.y, t.z).applyMatrix4(goal.inverse);

    // Did the ball come in through the mouth (between the posts, under the bar)?
    const crossed =
      s.prevZ >= 0 &&
      ballLocal.z < 0 &&
      Math.abs(ballLocal.x) < W / 2 - POST_RADIUS &&
      ballLocal.y < H - POST_RADIUS;
    s.prevZ = ballLocal.z;
    if (crossed) s.inside = true;
    else if (s.inside && (ballLocal.z > 0.3 || !ballInGoal(ballLocal, 0.8))) s.inside = false;
    if (!s.inside) return;

    // Goal once the whole ball is over the line.
    if (
      ballLocal.z < -BALL_RADIUS &&
      game.scoredFrom === null &&
      !game.overlayOpen &&
      game.phase === 'play'
    ) {
      game.scoredFrom = index;
      emit('goal', index);
    }

    // The net stretches and soaks up the ball's speed instead of bouncing it
    // back out: velocity pushing into the mesh is bled away.
    const h = world.timestep;
    const v = body.linvel();
    velLocal.set(v.x, v.y, v.z).applyQuaternion(invQuat);
    for (const plane of NET_PLANES) {
      const depth = tmpV.copy(ballLocal).sub(plane.point).dot(plane.normal) + BALL_RADIUS;
      if (depth <= 0 || !plane.covers(ballLocal)) continue;
      const vn = velLocal.dot(plane.normal);
      if (vn > 0) velLocal.addScaledVector(plane.normal, -vn * 0.45); // net giving way
      velLocal.addScaledVector(plane.normal, -Math.min(depth, 0.5) * 30 * h); // and pulling back
    }
    velLocal.multiplyScalar(Math.exp(-3.5 * h)); // mesh friction
    velLocal.applyQuaternion(goal.quaternion);
    body.setLinvel({ x: velLocal.x, y: velLocal.y, z: velLocal.z }, true);
  });

  useFrame((state, delta) => {
    const body = game.ball.body;
    const s = sim.current;
    let local = null;
    if (body) {
      const t = body.translation();
      ballWorld.set(t.x, t.y, t.z);
      ballLocal.copy(ballWorld).applyMatrix4(goal.inverse);
      local = ballLocal;
    }

    // Simulate the net only while the ball is in it or the net is still moving.
    const touching = local && s.inside;
    if (touching) s.awakeFor = 2.5;
    else s.awakeFor -= delta;
    if (s.awakeFor > 0 || cloth.energy > 1e-7) {
      s.acc += Math.min(delta, 0.05);
      const h = 1 / 120;
      let steps = 0;
      while (s.acc >= h && steps < 6) {
        cloth.step(h, touching ? local : null, 0.16);
        s.acc -= h;
        steps++;
      }
    }

    // Marker and ring pulse; they turn green once this project has been opened.
    const t = state.clock.elapsedTime;
    const scored = game.scored.has(index);
    if (scored !== s.scored) {
      s.scored = scored;
      boardTex.setScored(scored);
    }
    const color = scored ? '#3dff8f' : '#38e1ff';
    if (marker.current) {
      marker.current.position.y = H + 1.5 + Math.sin(t * 2 + index) * 0.15;
      marker.current.rotation.y = t * 1.2;
    }
    if (markerMat.current) markerMat.current.emissive.set(color);
    if (ringMat.current) {
      const lined = game.nearGoal === index;
      ringMat.current.color.set(color);
      ringMat.current.opacity = (lined ? 0.5 : 0.22) + Math.sin(t * 3 + index) * 0.1;
    }
  });

  const hw = W / 2;
  const slant = Math.hypot(H, DB - DT);
  const backNormal = new THREE.Vector3(0, DB - DT, -H).normalize();
  const backCentre = new THREE.Vector3(0, H / 2, -(DT + DB) / 2).addScaledVector(backNormal, NET_OFFSET + 0.08);

  return (
    <group position={goal.position} quaternion={goal.quaternion}>
      {/* Frame */}
      <Bar from={[-hw, 0, 0]} to={[-hw, H + POST_RADIUS, 0]} radius={POST_RADIUS} material={frameMat} />
      <Bar from={[hw, 0, 0]} to={[hw, H + POST_RADIUS, 0]} radius={POST_RADIUS} material={frameMat} />
      <Bar from={[-hw - POST_RADIUS, H, 0]} to={[hw + POST_RADIUS, H, 0]} radius={POST_RADIUS} material={frameMat} />
      {/* Back support bars */}
      <Bar from={[-hw, H, -DT]} to={[hw, H, -DT]} radius={0.022} material={backBarMat} />
      <Bar from={[-hw, 0.02, -DB]} to={[hw, 0.02, -DB]} radius={0.022} material={backBarMat} />
      {[-hw, hw].map((x) => (
        <React.Fragment key={x}>
          <Bar from={[x, H, 0]} to={[x, H, -DT]} radius={0.022} material={backBarMat} />
          <Bar from={[x, H, -DT]} to={[x, 0, -DB]} radius={0.022} material={backBarMat} />
          <Bar from={[x, 0.02, 0]} to={[x, 0.02, -DB]} radius={0.022} material={backBarMat} />
        </React.Fragment>
      ))}

      {/* Net */}
      <lineSegments geometry={cloth.geometry} material={netMat} frustumCulled={false} />

      {/* Posts and crossbar */}
      <RigidBody type="fixed" colliders={false} name="post">
        <CylinderCollider args={[H / 2, POST_RADIUS]} position={[-hw, H / 2, 0]} restitution={0.7} />
        <CylinderCollider args={[H / 2, POST_RADIUS]} position={[hw, H / 2, 0]} restitution={0.7} />
        <CylinderCollider args={[hw + POST_RADIUS, POST_RADIUS]} position={[0, H, 0]} rotation={[0, 0, Math.PI / 2]} restitution={0.7} />
      </RigidBody>
      {/* Hidden backstops just outside the net: dead, no bounce */}
      <RigidBody type="fixed" colliders={false} name="net">
        <CuboidCollider
          args={[hw + 0.35, slant / 2 + 0.15, 0.08]}
          position={backCentre.toArray()}
          rotation={[Math.atan2(DB - DT, H), 0, 0]}
          {...DEAD}
        />
        <CuboidCollider args={[0.08, H / 2 + 0.1, DB / 2 + 0.05]} position={[-(hw + NET_OFFSET + 0.08), H / 2, -DB / 2]} {...DEAD} />
        <CuboidCollider args={[0.08, H / 2 + 0.1, DB / 2 + 0.05]} position={[hw + NET_OFFSET + 0.08, H / 2, -DB / 2]} {...DEAD} />
        <CuboidCollider args={[hw + 0.3, 0.08, DT / 2 + 0.05]} position={[0, H + 0.26, -DT / 2]} restitution={0.15} />
      </RigidBody>

      {/* Shooting spot */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.02, spotDistance]}>
        <ringGeometry args={[0.9, 1.0, 64]} />
        <meshBasicMaterial ref={ringMat} transparent depthWrite={false} toneMapped={false} />
      </mesh>

      {/* Floating marker above the crossbar */}
      <mesh ref={marker} position={[0, H + 1.5, 0]} rotation-x={Math.PI}>
        <coneGeometry args={[0.32, 0.6, 4]} />
        <meshStandardMaterial ref={markerMat} color="#0a0a0a" emissiveIntensity={3} toneMapped={false} />
      </mesh>

      {/* LED board naming the project */}
      <mesh position={[0, 0.45, boardZ]}>
        <planeGeometry args={[14, 0.86]} />
        <meshStandardMaterial color="#000000" emissive="#ffffff" emissiveMap={boardTex} emissiveIntensity={1.7} />
      </mesh>
    </group>
  );
}
