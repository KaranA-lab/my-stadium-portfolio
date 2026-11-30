// src/components/crowd.jsx
// Thousands of spectators placed on the stand steps (one instanced mesh).
// They sway gently and jump when you score.
import React, { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { game } from '../state/gamestate';
import { LOW_POWER } from '../state/quality';

const MAX_PEOPLE = LOW_POWER ? 5000 : 14000;
const SPACING = 0.62; // metres between seats
const SHIRTS = ['#e8e8ee', '#7b2cbf', '#ff3d9a', '#1f1f28', '#2d6cdf', '#d92e2e', '#f2c14e', '#3a3a46', '#9d4edd', '#ffffff'];

function personGeometry() {
  const body = new THREE.CylinderGeometry(0.19, 0.23, 0.72, 6, 1, true);
  body.translate(0, 0.36, 0);
  const head = new THREE.SphereGeometry(0.13, 6, 4);
  head.translate(0, 0.86, 0);
  const tag = (g, v) => g.setAttribute('aHead', new THREE.Float32BufferAttribute(new Array(g.attributes.position.count).fill(v), 1));
  tag(body, 0);
  tag(head, 1);
  return mergeGeometries([body, head]);
}

// Upward-facing triangles of a mesh (or every mesh in a group), in world space.
function upwardTriangles(object) {
  object.updateMatrixWorld(true);
  const out = [];
  const n = new THREE.Vector3();
  object.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const pos = mesh.geometry.attributes.position;
    const index = mesh.geometry.index;
    const m = mesh.matrixWorld;
    const tris = index ? index.count / 3 : pos.count / 3;
    for (let t = 0; t < tris; t++) {
      const v = [0, 1, 2].map((k) =>
        new THREE.Vector3().fromBufferAttribute(pos, index ? index.getX(t * 3 + k) : t * 3 + k).applyMatrix4(m)
      );
      n.crossVectors(v[1].clone().sub(v[0]), v[2].clone().sub(v[0]));
      const area = n.length() / 2;
      if (area < 0.05 || n.normalize().y < 0.4) continue;
      out.push({ v, area, y: (v[0].y + v[1].y + v[2].y) / 3 });
    }
  });
  return out;
}

// Spread people over the stand steps. The front-row seats are one mesh; the
// tiers are the flat steps of the stand building (minus its floor and top rim).
function placeCrowd(seatMesh, buildingMesh) {
  const tris = seatMesh ? upwardTriangles(seatMesh) : [];
  if (buildingMesh) {
    const steps = upwardTriangles(buildingMesh);
    const top = Math.max(...steps.map((s) => s.y));
    tris.push(...steps.filter((s) => s.y > 2 && s.y < top - 0.5));
  }
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const taken = new Set();
  const spots = [];
  for (const { v, area } of tris) {
    const a = v[0];
    e1.subVectors(v[1], a);
    e2.subVectors(v[2], a);
    const count = Math.round((area / (SPACING * SPACING)) * 1.6);
    for (let i = 0; i < count; i++) {
      let u = Math.random();
      let w = Math.random();
      if (u + w > 1) {
        u = 1 - u;
        w = 1 - w;
      }
      const x = a.x + e1.x * u + e2.x * w;
      const y = a.y + e1.y * u + e2.y * w;
      const z = a.z + e1.z * u + e2.z * w;
      const key = `${Math.round(x / SPACING)},${Math.round(z / SPACING)},${Math.round(y)}`;
      if (taken.has(key)) continue;
      taken.add(key);
      if (Math.random() < 0.12) continue; // a few empty seats
      spots.push(x, y, z);
    }
  }
  // Keep a random subset if the stands hold more than the budget.
  const total = spots.length / 3;
  if (total <= MAX_PEOPLE) return spots;
  const keep = [];
  const step = total / MAX_PEOPLE;
  for (let i = 0; i < MAX_PEOPLE; i++) {
    const j = Math.floor(i * step) * 3;
    keep.push(spots[j], spots[j + 1], spots[j + 2]);
  }
  return keep;
}

export default function Crowd({ seatMesh, buildingMesh }) {
  const { mesh, material } = useMemo(() => {
    const geometry = personGeometry();
    const material = new THREE.MeshLambertMaterial({ color: '#ffffff' });
    material.userData.uniforms = {
      uTime: { value: 0 },
      uExcite: { value: 0 },
      uSkin: { value: new THREE.Color('#c99a7a') },
    };
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, material.userData.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          attribute float aHead;
          uniform float uTime;
          uniform float uExcite;
          uniform vec3 uSkin;
          float crowdHash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }`
        )
        .replace(
          '#include <color_vertex>',
          `#include <color_vertex>
          float crowdPh = crowdHash(instanceMatrix[3].xz);
          vColor.rgb = mix(vColor.rgb, uSkin * (0.45 + 0.55 * crowdHash(instanceMatrix[3].zx)), aHead);`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float crowdBeat = max(0.0, sin(uTime * (4.0 + crowdPh * 3.0) + crowdPh * 6.2831));
          transformed.y += crowdBeat * (0.025 + uExcite * 0.42 * step(0.3, crowdPh));
          transformed.x += sin(uTime * 1.3 + crowdPh * 9.0) * 0.03;`
        );
    };

    const spots = placeCrowd(seatMesh, buildingMesh);
    const count = spots.length / 3;
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    const o = new THREE.Object3D();
    const col = new THREE.Color();
    for (let i = 0; i < count; i++) {
      o.position.set(spots[i * 3], spots[i * 3 + 1], spots[i * 3 + 2]);
      o.rotation.y = Math.random() * Math.PI * 2;
      o.scale.setScalar(0.92 + Math.random() * 0.16);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      col.set(SHIRTS[Math.floor(Math.random() * SHIRTS.length)]).multiplyScalar(0.7 + Math.random() * 0.3);
      mesh.setColorAt(i, col);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false;
    return { mesh, material };
  }, [seatMesh, buildingMesh]);

  useEffect(() => () => {
    mesh.geometry.dispose();
    material.dispose();
    mesh.dispose();
  }, [mesh, material]);

  useFrame((state, dt) => {
    game.crowdExcite = Math.max(0, game.crowdExcite - dt * 0.18);
    material.userData.uniforms.uTime.value = state.clock.elapsedTime;
    material.userData.uniforms.uExcite.value = Math.min(1, game.crowdExcite);
  });

  return <primitive object={mesh} />;
}
