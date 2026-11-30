// src/components/stadiumlights.jsx
// Floodlights: a glowing lamp bank on top of each tower, aimed at the pitch,
// with a shadow-casting spotlight. Night matches get four soft ball shadows.
import React, { useMemo } from 'react';
import * as THREE from 'three';
import { createLampTexture } from '../utils/proceduraltextures';
import { LOW_POWER } from '../state/quality';

const housingMat = new THREE.MeshStandardMaterial({ color: '#1c1d22', roughness: 0.5, metalness: 0.6 });

function Floodlight({ top, lampMat, shadows }) {
  const shadowSize = LOW_POWER ? 1024 : 2048;
  const { headPos, quaternion, target, aim } = useMemo(() => {
    const headPos = top.clone().add(new THREE.Vector3(0, 1.6, 0));
    const aim = new THREE.Vector3(top.x * 0.05, 0, top.z * 0.05);
    const m = new THREE.Matrix4().lookAt(headPos, aim, new THREE.Vector3(0, 1, 0));
    const quaternion = new THREE.Quaternion().setFromRotationMatrix(m);
    const target = new THREE.Object3D();
    target.position.copy(aim);
    return { headPos, quaternion, target, aim };
  }, [top]);

  return (
    <>
      <primitive object={target} />
      <group position={headPos} quaternion={quaternion}>
        {/* Lamp bank faces -z (towards the pitch) */}
        <mesh castShadow>
          <boxGeometry args={[9, 4.4, 0.6]} />
          <primitive object={housingMat} attach="material" />
        </mesh>
        <mesh position={[0, 0, -0.31]} rotation-y={Math.PI}>
          <planeGeometry args={[8.4, 3.9]} />
          <primitive object={lampMat} attach="material" />
        </mesh>
      </group>
      <spotLight
        position={headPos.clone().add(new THREE.Vector3().subVectors(aim, headPos).normalize().multiplyScalar(1.2))}
        target={target}
        color="#fff4e2"
        intensity={6500}
        angle={0.95}
        penumbra={0.85}
        decay={2}
        distance={0}
        castShadow={shadows}
        shadow-mapSize-width={shadowSize}
        shadow-mapSize-height={shadowSize}
        shadow-bias={-0.00015}
        shadow-normalBias={0.04}
        shadow-camera-near={8}
        shadow-camera-far={220}
      />
    </>
  );
}

export function StadiumLights({ towers }) {
  const lampMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#000000',
        emissive: '#ffffff',
        emissiveMap: createLampTexture(),
        emissiveIntensity: 9,
        toneMapped: false,
      }),
    []
  );
  return (
    <>
      {towers.map((top, i) => (
        <Floodlight key={i} top={top} lampMat={lampMat} shadows={!LOW_POWER || i % 2 === 0} />
      ))}
      <hemisphereLight args={['#8a90d6', '#1d3a1f', 1.1]} />
      {/* Moonlight so the stands and roofs read against the sky */}
      <directionalLight position={[-60, 120, 40]} intensity={0.55} color="#aab4ff" />
    </>
  );
}
