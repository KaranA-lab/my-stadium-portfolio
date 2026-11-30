// src/components/football.jsx
// The match ball: a real-size (22 cm) physics ball that rolls, bounces and spins.
import React, { useEffect, useMemo, useRef } from 'react';
import { useGLTF } from '@react-three/drei';
import { RigidBody, BallCollider, useRapier } from '@react-three/rapier';
import * as THREE from 'three';
import { game, BALL_RADIUS, BALL_MASS, ROLL_DAMPING } from '../state/gamestate';
import { playBounce, playPost } from '../utils/sounds';

const BALL_URL = '/assets/football.glb';

export default function Football() {
  const { scene } = useGLTF(BALL_URL);
  const body = useRef();

  // Centre the model on its origin and scale it to the collider.
  const model = useMemo(() => {
    const box = new THREE.Box3().setFromObject(scene);
    const centre = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const scale = (BALL_RADIUS * 2) / Math.max(size.x, size.y, size.z);
    const holder = new THREE.Group();
    const inner = scene.clone(true);
    inner.position.copy(centre).multiplyScalar(-scale);
    inner.scale.setScalar(scale);
    inner.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.receiveShadow = true;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      mats.forEach((m) => {
        if (m?.isMeshStandardMaterial) {
          m.roughness = 0.42;
          m.metalness = 0;
          m.envMapIntensity = 1.2;
        }
      });
    });
    holder.add(inner);
    return holder;
  }, [scene]);

  // Share the physics body (and the world it lives in) with the rest of the game.
  // Rapier creates the body in RigidBody's own effect, which runs before this one.
  const { world } = useRapier();
  useEffect(() => {
    const mine = body.current;
    game.ball.body = mine;
    game.ball.world = world;
    return () => {
      if (game.ball.body === mine) {
        game.ball.body = null;
        game.ball.world = null;
      }
    };
  }, [world]);

  const handleHit = ({ other }) => {
    const name = other.rigidBodyObject?.name;
    const v = body.current?.linvel();
    const speed = v ? Math.hypot(v.x, v.y, v.z) : 0;
    if (name === 'post') {
      if (game.shot) game.shot.hit = true;
      playPost(speed);
    } else if (name === 'net' || name === 'board') {
      if (game.shot) game.shot.hit = true;
      if (name === 'board') playBounce(speed * 0.8);
    } else if (name === 'ground' && v && Math.abs(v.y) > 2) {
      playBounce(Math.abs(v.y));
    }
  };

  return (
    <RigidBody
      ref={body}
      name="ball"
      colliders={false}
      ccd
      position={[0, BALL_RADIUS + 0.01, 0]}
      linearDamping={ROLL_DAMPING}
      angularDamping={0.9}
      onCollisionEnter={handleHit}
    >
      <BallCollider args={[BALL_RADIUS]} mass={BALL_MASS} restitution={0.62} friction={0.9} />
      <primitive object={model} />
    </RigidBody>
  );
}

useGLTF.preload(BALL_URL);
