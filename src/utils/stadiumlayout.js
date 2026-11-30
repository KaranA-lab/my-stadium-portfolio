// src/utils/stadiumlayout.js
// Loads the stadium model, scales it to real-world metres, centres the pitch
// on the origin and reads out where the floodlights, seats and big screen are.
import { useMemo } from 'react';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { buildLayout, game } from '../state/gamestate';

export const STADIUM_URL = '/assets/stadium.glb';
const STADIUM_SCALE = 4; // pitch comes out at roughly 91 m x 53 m

// Flat pitch parts we replace with our own grass and markings.
const REPLACED = ['pitch', 'lines', 'circle', 'circle001', 'circle002', 'bounds'];
const norm = (name) => name.replace(/[.\s_]/g, '').toLowerCase();

export function useStadiumLayout() {
  const { scene } = useGLTF(STADIUM_URL);

  return useMemo(() => {
    scene.scale.setScalar(STADIUM_SCALE);
    scene.rotation.set(0, Math.PI, 0);
    scene.position.set(0, 0, 0);
    scene.updateMatrixWorld(true);

    const find = (name) => {
      let hit = null;
      scene.traverse((o) => {
        if (!hit && norm(o.name) === name) hit = o;
      });
      return hit;
    };

    const pitchBox = new THREE.Box3().setFromObject(find('pitch'));
    const centre = pitchBox.getCenter(new THREE.Vector3());
    scene.position.set(-centre.x, -pitchBox.max.y, -centre.z);
    scene.updateMatrixWorld(true);
    const size = pitchBox.getSize(new THREE.Vector3());

    if (!scene.userData.prepared) {
      scene.userData.prepared = true;
      const towerMat = new THREE.MeshStandardMaterial({ color: '#8d939c', metalness: 0.65, roughness: 0.42 });
      const seatMat = new THREE.MeshStandardMaterial({ color: '#5b4470', roughness: 0.85 });
      scene.traverse((o) => {
        if (!o.isMesh) return;
        const n = norm(o.name);
        if (REPLACED.includes(n)) {
          o.visible = false;
          return;
        }
        o.castShadow = true;
        o.receiveShadow = true;
        if (/^light\d$/.test(n)) {
          o.material = towerMat;
        } else if (n === 'seat') {
          o.material = seatMat;
        } else {
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          mats.forEach((m) => {
            if (!m?.isMeshStandardMaterial) return;
            m.roughness = Math.max(m.roughness ?? 1, 0.7);
            m.metalness = Math.min(m.metalness ?? 0, 0.15);
          });
        }
      });
    }

    const towers = [1, 2, 3, 4]
      .map((i) => find(`light${i}`))
      .filter(Boolean)
      .map((o) => {
        const b = new THREE.Box3().setFromObject(o);
        const c = b.getCenter(new THREE.Vector3());
        return new THREE.Vector3(c.x, b.max.y, c.z);
      });

    const screenObj = find('plane004');
    let screen = null;
    if (screenObj) {
      const b = new THREE.Box3().setFromObject(screenObj);
      const c = b.getCenter(new THREE.Vector3());
      const s = b.getSize(new THREE.Vector3());
      screen = { centre: c, width: Math.max(s.x, s.z), height: s.y, facesX: s.x < s.z };
    }

    const layout = buildLayout(size.x, size.z);
    layout.spotDistance = 11 * (size.x / 105);
    game.layout = layout;

    return { scene, layout, towers, seatMesh: find('seat'), buildingMesh: find('stadiumbuilding'), screen };
  }, [scene]);
}

useGLTF.preload(STADIUM_URL);
