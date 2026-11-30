// src/components/pitch.jsx
// Grass surface with mowing stripes and markings, the ground collider, and the
// scrolling LED advertising boards that keep the ball on the pitch.
import React, { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { RigidBody, CuboidCollider } from '@react-three/rapier';
import * as THREE from 'three';
import { BOARD_GAP_END, BOARD_GAP_SIDE } from '../state/gamestate';
import { LOW_POWER } from '../state/quality';
import { createPitchTexture, createGrassDetail, createLedTexture } from '../utils/proceduraltextures';

const MARGIN = 9; // grass beyond the lines
const BOARD_H = 0.9;
const BOARD_T = 0.22;
const frameMat = new THREE.MeshStandardMaterial({ color: '#111216', roughness: 0.6, metalness: 0.3 });

function useGrassMaterial(length, width) {
  const { gl } = useThree();
  const material = useMemo(() => {
    const aniso = gl.capabilities.getMaxAnisotropy();
    const map = createPitchTexture(length, width, MARGIN, length * 0.25, LOW_POWER ? 2048 : 4096);
    map.anisotropy = aniso;
    const detail = createGrassDetail();
    const repeat = new THREE.Vector2((length + MARGIN * 2) / 1.8, (width + MARGIN * 2) / 1.8);
    for (const t of [detail.color, detail.normal]) {
      t.repeat.copy(repeat);
      t.anisotropy = aniso;
    }
    const mat = new THREE.MeshStandardMaterial({
      map,
      normalMap: detail.normal,
      normalScale: new THREE.Vector2(0.6, 0.6),
      roughness: 0.93,
      metalness: 0,
      envMapIntensity: 0.3,
    });
    // Multiply in the close-up grass grain (uses the normal map's tiled UVs).
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.grassDetail = { value: detail.color };
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D grassDetail;')
        .replace(
          '#include <map_fragment>',
          '#include <map_fragment>\n  diffuseColor.rgb *= mix(vec3(1.0), texture2D(grassDetail, vNormalMapUv).rgb * 2.0, 0.5);'
        );
    };
    mat.userData.textures = [map, detail.color, detail.normal];
    return mat;
  }, [gl, length, width]);
  useEffect(() => () => {
    material.userData.textures.forEach((t) => t.dispose());
    material.dispose();
  }, [material]);
  return material;
}

function Board({ position, rotation, length, variant }) {
  const ledMat = useMemo(() => {
    const tex = createLedTexture(variant);
    tex.repeat.set(length / 16, 1);
    return new THREE.MeshStandardMaterial({
      color: '#000000',
      emissive: '#ffffff',
      emissiveMap: tex,
      emissiveIntensity: 1.6,
      roughness: 0.35,
    });
  }, [length, variant]);

  useEffect(() => () => {
    ledMat.emissiveMap.dispose();
    ledMat.dispose();
  }, [ledMat]);

  useFrame((_, dt) => {
    ledMat.emissiveMap.offset.x += dt * (variant % 2 ? -0.03 : 0.03);
  });

  // Box faces: +x, -x, +y, -y, +z (front, facing the pitch), -z
  const materials = useMemo(() => [frameMat, frameMat, frameMat, frameMat, ledMat, frameMat], [ledMat]);

  return (
    <RigidBody type="fixed" colliders={false} name="board" position={position} rotation={[0, rotation, 0]}>
      <mesh position={[0, BOARD_H / 2, 0]} material={materials} castShadow receiveShadow>
        <boxGeometry args={[length, BOARD_H, BOARD_T]} />
      </mesh>
      <CuboidCollider args={[length / 2, BOARD_H / 2, BOARD_T / 2]} position={[0, BOARD_H / 2, 0]} restitution={0.45} />
      {/* Invisible wall above the boards so the ball stays in play */}
      <CuboidCollider args={[length / 2, 10, 0.3]} position={[0, 10, -0.6]} restitution={0.3} />
    </RigidBody>
  );
}

export default function Pitch({ layout }) {
  const { length, width } = layout;
  const material = useGrassMaterial(length, width);
  const hx = length / 2 + BOARD_GAP_END;
  const hz = width / 2 + BOARD_GAP_SIDE;

  return (
    <>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.002, 0]} material={material} receiveShadow>
        <planeGeometry args={[length + MARGIN * 2, width + MARGIN * 2]} />
      </mesh>

      <RigidBody type="fixed" colliders={false} name="ground">
        <CuboidCollider args={[150, 1, 150]} position={[0, -1, 0]} friction={1.1} restitution={0.55} />
      </RigidBody>

      <Board position={[0, 0, -hz]} rotation={0} length={hx * 2} variant={0} />
      <Board position={[0, 0, hz]} rotation={Math.PI} length={hx * 2} variant={1} />
      <Board position={[-hx, 0, 0]} rotation={Math.PI / 2} length={hz * 2} variant={1} />
      <Board position={[hx, 0, 0]} rotation={-Math.PI / 2} length={hz * 2} variant={0} />
    </>
  );
}
