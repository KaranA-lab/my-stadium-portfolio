// src/utils/netcloth.js
// A goal net as a grid of particles joined by strings (Verlet cloth).
// Sheet borders are tied to the goal frame; the ball pushes the inner
// particles, and the strings pull them back so the net bulges and ripples.
import * as THREE from 'three';

const tmp = new THREE.Vector3();

function bilinear(c, u, v, out) {
  // c = [p00, p10, p11, p01]
  return out
    .set(0, 0, 0)
    .addScaledVector(c[0], (1 - u) * (1 - v))
    .addScaledVector(c[1], u * (1 - v))
    .addScaledVector(c[2], u * v)
    .addScaledVector(c[3], (1 - u) * v);
}

export class NetCloth {
  // interior: a point inside the goal, used to work out which way is "outward"
  constructor(sheets, { spacing = 0.15, slack = 1.015, interior = new THREE.Vector3() } = {}) {
    const points = [];
    const pinned = [];
    const pairs = [];
    const normals = [];
    for (const sheet of sheets) {
      const c = sheet.corners;
      const lenU = c[0].distanceTo(c[1]);
      const lenV = c[0].distanceTo(c[3]);
      const nu = Math.max(2, Math.round(lenU / spacing));
      const nv = Math.max(2, Math.round(lenV / spacing));
      const base = points.length;
      const normal = new THREE.Vector3()
        .crossVectors(c[1].clone().sub(c[0]), c[3].clone().sub(c[0]))
        .normalize();
      const centre = bilinear(c, 0.5, 0.5, new THREE.Vector3());
      if (normal.dot(centre.sub(interior)) < 0) normal.negate();
      for (let j = 0; j <= nv; j++) {
        for (let i = 0; i <= nu; i++) {
          points.push(bilinear(c, i / nu, j / nv, new THREE.Vector3()));
          normals.push(normal);
          pinned.push(i === 0 || j === 0 || i === nu || j === nv);
          const id = base + j * (nu + 1) + i;
          if (i < nu) pairs.push(id, id + 1);
          if (j < nv) pairs.push(id, id + nu + 1);
        }
      }
    }
    const n = points.length;
    this.count = n;
    this.pos = new Float32Array(n * 3);
    this.prev = new Float32Array(n * 3);
    this.invMass = new Float32Array(n);
    this.normal = new Float32Array(n * 3);
    points.forEach((p, i) => {
      p.toArray(this.pos, i * 3);
      p.toArray(this.prev, i * 3);
      normals[i].toArray(this.normal, i * 3);
      this.invMass[i] = pinned[i] ? 0 : 1;
    });
    this.pairs = new Uint32Array(pairs);
    this.restLen = new Float32Array(pairs.length / 2);
    for (let k = 0; k < this.restLen.length; k++) {
      const a = this.pairs[k * 2] * 3;
      const b = this.pairs[k * 2 + 1] * 3;
      this.restLen[k] =
        Math.hypot(this.pos[b] - this.pos[a], this.pos[b + 1] - this.pos[a + 1], this.pos[b + 2] - this.pos[a + 2]) * slack;
    }
    this.geometry = new THREE.BufferGeometry();
    this.positionAttr = new THREE.BufferAttribute(this.pos, 3);
    this.positionAttr.setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('position', this.positionAttr);
    this.geometry.setIndex(new THREE.BufferAttribute(this.pairs, 1));
    this.geometry.computeBoundingSphere();
    this.gravity = 2.5;
    this.energy = 0;
  }

  // ball: sphere centre in the net's local space (or null), radius in metres
  step(dt, ball, radius) {
    const { pos, prev, invMass, pairs, restLen } = this;
    const n = this.count;
    const damping = 0.982;
    const g = this.gravity * dt * dt;
    let energy = 0;
    for (let i = 0; i < n; i++) {
      if (invMass[i] === 0) continue;
      const k = i * 3;
      const vx = (pos[k] - prev[k]) * damping;
      const vy = (pos[k + 1] - prev[k + 1]) * damping;
      const vz = (pos[k + 2] - prev[k + 2]) * damping;
      prev[k] = pos[k];
      prev[k + 1] = pos[k + 1];
      prev[k + 2] = pos[k + 2];
      pos[k] += vx;
      pos[k + 1] += vy - g;
      pos[k + 2] += vz;
      energy = Math.max(energy, vx * vx + vy * vy + vz * vz);
    }
    // Strings only resist stretching, like a real net.
    for (let iter = 0; iter < 4; iter++) {
      for (let c = 0; c < restLen.length; c++) {
        const ia = pairs[c * 2];
        const ib = pairs[c * 2 + 1];
        const wa = invMass[ia];
        const wb = invMass[ib];
        const w = wa + wb;
        if (w === 0) continue;
        const a = ia * 3;
        const b = ib * 3;
        const dx = pos[b] - pos[a];
        const dy = pos[b + 1] - pos[a + 1];
        const dz = pos[b + 2] - pos[a + 2];
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (d <= restLen[c] || d === 0) continue;
        const f = ((d - restLen[c]) / d) * 0.95;
        pos[a] += dx * f * (wa / w);
        pos[a + 1] += dy * f * (wa / w);
        pos[a + 2] += dz * f * (wa / w);
        pos[b] -= dx * f * (wb / w);
        pos[b + 1] -= dy * f * (wb / w);
        pos[b + 2] -= dz * f * (wb / w);
      }
      if (ball) this.collide(ball, radius);
    }
    this.energy = energy;
    this.positionAttr.needsUpdate = true;
  }

  // The ball (from inside the goal) pushes the mesh outward. Strings in front
  // of it are moved along the net's outward direction onto a cap around the
  // ball, so the 15 cm mesh can't slip around a 22 cm ball and it forms a pocket.
  collide(ball, radius) {
    const { pos, invMass, normal } = this;
    const r2 = radius * radius;
    for (let i = 0; i < this.count; i++) {
      if (invMass[i] === 0) continue;
      const k = i * 3;
      tmp.set(pos[k] - ball.x, pos[k + 1] - ball.y, pos[k + 2] - ball.z);
      const along = tmp.x * normal[k] + tmp.y * normal[k + 1] + tmp.z * normal[k + 2];
      if (along < -radius) continue; // string is behind the ball, not in its way
      const lat2 = tmp.lengthSq() - along * along;
      if (lat2 >= r2) continue;
      const need = Math.sqrt(r2 - lat2);
      if (along >= need) continue;
      const push = need - along;
      pos[k] += normal[k] * push;
      pos[k + 1] += normal[k + 1] * push;
      pos[k + 2] += normal[k + 2] * push;
    }
  }

  settle(steps = 120) {
    for (let i = 0; i < steps; i++) this.step(1 / 60, null, 0);
    // Start at rest.
    this.prev.set(this.pos);
    this.energy = 0;
  }
}
