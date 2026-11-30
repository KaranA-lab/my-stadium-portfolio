// src/components/atmosphere.jsx
// Night sky, stars, haze, reflections of the floodlights, and the camera
// "lens": bloom on bright lights, vignette and filmic tone mapping.
import React, { useMemo } from 'react';
import { Stars, Environment, Lightformer } from '@react-three/drei';
import { EffectComposer, Bloom, Vignette, ToneMapping } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import * as THREE from 'three';
import { LOW_POWER } from '../state/quality';

function SkyDome() {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          top: { value: new THREE.Color('#020208') },
          horizon: { value: new THREE.Color('#2a1036') },
          glow: { value: new THREE.Color('#5a2a4a') },
        },
        vertexShader: `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: `
          uniform vec3 top;
          uniform vec3 horizon;
          uniform vec3 glow;
          varying vec3 vDir;
          void main() {
            float h = max(vDir.y, 0.0);
            vec3 col = mix(horizon, top, pow(h, 0.45));
            col += glow * pow(1.0 - h, 10.0) * 0.6;
            gl_FragColor = vec4(col, 1.0);
          }`,
      }),
    []
  );
  return (
    <mesh material={material} renderOrder={-1}>
      <sphereGeometry args={[900, 32, 16]} />
    </mesh>
  );
}

export default function Atmosphere({ towers }) {
  return (
    <>
      <SkyDome />
      <Stars radius={420} depth={120} count={LOW_POWER ? 2000 : 4000} factor={7} saturation={0} fade speed={0.4} />
      <fogExp2 attach="fog" args={['#0d0816', 0.0032]} />

      {/* Reflections: the floodlights mirrored in the ball and frame */}
      <Environment resolution={LOW_POWER ? 128 : 256} frames={1} environmentIntensity={0.8}>
        <color attach="background" args={['#06040c']} />
        {towers.map((t, i) => (
          <Lightformer
            key={i}
            form="rect"
            intensity={5}
            color="#fff2dc"
            position={t.clone().normalize().multiplyScalar(40).setY(26)}
            scale={[12, 5, 1]}
            target={[0, 0, 0]}
          />
        ))}
        <Lightformer form="rect" intensity={0.4} color="#2f6b2a" position={[0, -20, 0]} rotation-x={Math.PI / 2} scale={[80, 80, 1]} />
      </Environment>

      <EffectComposer multisampling={LOW_POWER ? 0 : 4}>
        <Bloom mipmapBlur intensity={0.8} luminanceThreshold={1.35} luminanceSmoothing={0.3} />
        <Vignette offset={0.28} darkness={0.62} />
        <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      </EffectComposer>
    </>
  );
}
