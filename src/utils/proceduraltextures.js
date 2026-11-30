// src/utils/proceduraltextures.js
// Every texture in the stadium is painted here with <canvas>, so the site needs
// no extra image downloads.
import * as THREE from 'three';
import { PROJECT_TITLES } from '../state/gamestate';

const FONT = 'Oswald, "Arial Narrow", sans-serif';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

// Redraw a canvas texture once the Oswald web font has loaded.
export function whenFontReady(draw) {
  draw();
  if (document.fonts?.load) {
    Promise.all([document.fonts.load(`700 64px Oswald`), document.fonts.load(`400 64px Oswald`)])
      .then(draw)
      .catch(() => {});
  }
}

// ---------------------------------------------------------------------------
// Pitch: mowing stripes, colour variation, worn goalmouths and the markings.
// Canvas x = world x, canvas y = world z (the plane is laid flat with -PI/2 on X).
export function createPitchTexture(length, width, margin, sideGoalX, resolution = 4096) {
  const totalL = length + margin * 2;
  const totalW = width + margin * 2;
  const cw = resolution;
  const px = cw / totalL; // pixels per metre
  const ch = Math.round(totalW * px);
  const canvas = makeCanvas(cw, ch);
  const ctx = canvas.getContext('2d');

  // Grass base, pixel by pixel.
  const img = ctx.createImageData(cw, ch);
  const data = img.data;
  const gw = 120;
  const gh = Math.round((gw * ch) / cw);
  const grid = new Float32Array((gw + 2) * (gh + 2));
  for (let i = 0; i < grid.length; i++) grid[i] = Math.random();
  const stripeW = length / 20;
  for (let y = 0; y < ch; y++) {
    const gy = (y / ch) * gh;
    const y0 = Math.floor(gy);
    const fy = gy - y0;
    for (let x = 0; x < cw; x++) {
      const wx = x / px - margin;
      const stripe = Math.floor(wx / stripeW) & 1;
      const gx = (x / cw) * gw;
      const x0 = Math.floor(gx);
      const fx = gx - x0;
      const a = grid[y0 * (gw + 2) + x0];
      const b = grid[y0 * (gw + 2) + x0 + 1];
      const c = grid[(y0 + 1) * (gw + 2) + x0];
      const d = grid[(y0 + 1) * (gw + 2) + x0 + 1];
      const patch = (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
      const shade = (stripe ? 1.1 : 0.94) * (0.9 + patch * 0.18) + (Math.random() - 0.5) * 0.1;
      const i = (y * cw + x) * 4;
      data[i] = 50 * shade;
      data[i + 1] = 112 * shade;
      data[i + 2] = 40 * shade;
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const X = (wx) => (wx + length / 2 + margin) * px;
  const Z = (wz) => (wz + width / 2 + margin) * px;
  const hx = length / 2;
  const hz = width / 2;
  const k = length / 105; // scale real pitch markings to this pitch

  // Worn patches in front of each goal and on the centre spot.
  const wear = (wx, wz, rx, rz) => {
    for (let i = 0; i < 40; i++) {
      const cx = X(wx + (Math.random() - 0.5) * rx * 1.4);
      const cz = Z(wz + (Math.random() - 0.5) * rz * 1.4);
      const r = (0.4 + Math.random() * 0.9) * px;
      const g = ctx.createRadialGradient(cx, cz, 0, cx, cz, r);
      g.addColorStop(0, 'rgba(112, 96, 58, 0.22)');
      g.addColorStop(1, 'rgba(112, 96, 58, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(cx - r, cz - r, r * 2, r * 2);
    }
  };
  wear(-hx + 2, 0, 3, 6);
  wear(hx - 2, 0, 3, 6);
  [-1, 1].forEach((sx) => [-1, 1].forEach((sz) => wear(sx * sideGoalX, sz * (hz - 2), 6, 3)));
  wear(0, 0, 2, 2);

  // Markings.
  ctx.strokeStyle = 'rgba(226, 230, 220, 0.86)';
  ctx.fillStyle = 'rgba(226, 230, 220, 0.86)';
  ctx.lineWidth = 0.12 * px;
  const rect = (x1, z1, x2, z2) => ctx.strokeRect(X(x1), Z(z1), X(x2) - X(x1), Z(z2) - Z(z1));
  const line = (x1, z1, x2, z2) => {
    ctx.beginPath();
    ctx.moveTo(X(x1), Z(z1));
    ctx.lineTo(X(x2), Z(z2));
    ctx.stroke();
  };
  const arc = (cx, cz, r, a0, a1) => {
    ctx.beginPath();
    ctx.arc(X(cx), Z(cz), r * px, a0, a1);
    ctx.stroke();
  };
  const spot = (cx, cz, r = 0.11) => {
    ctx.beginPath();
    ctx.arc(X(cx), Z(cz), r * px, 0, Math.PI * 2);
    ctx.fill();
  };

  rect(-hx, -hz, hx, hz);
  line(0, -hz, 0, hz);
  arc(0, 0, 9.15 * k, 0, Math.PI * 2);
  spot(0, 0, 0.13);

  const penD = 16.5 * k;
  const penW = 40.32 * k;
  const boxD = 5.5 * k;
  const boxW = 18.32 * k;
  const spotD = 11 * k;
  const arcR = 9.15 * k;
  [-1, 1].forEach((s) => {
    const gx = s * hx;
    rect(Math.min(gx, gx - s * penD), -penW / 2, Math.max(gx, gx - s * penD), penW / 2);
    rect(Math.min(gx, gx - s * boxD), -boxW / 2, Math.max(gx, gx - s * boxD), boxW / 2);
    const sx = gx - s * spotD;
    spot(sx, 0);
    const half = Math.acos((penD - spotD) / arcR);
    if (s < 0) arc(sx, 0, arcR, -half, half);
    else arc(sx, 0, arcR, Math.PI - half, Math.PI + half);
  });
  // Goal areas and spots for the four touchline goals.
  [-1, 1].forEach((sx) =>
    [-1, 1].forEach((sz) => {
      const gx = sx * sideGoalX;
      const gz = sz * hz;
      rect(gx - boxW / 2, Math.min(gz, gz - sz * boxD), gx + boxW / 2, Math.max(gz, gz - sz * boxD));
      spot(gx, gz - sz * spotD);
    })
  );
  // Corner arcs.
  const cr = Math.max(1, k);
  arc(-hx, -hz, cr, 0, Math.PI / 2);
  arc(hx, -hz, cr, Math.PI / 2, Math.PI);
  arc(hx, hz, cr, Math.PI, Math.PI * 1.5);
  arc(-hx, hz, cr, Math.PI * 1.5, Math.PI * 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  return tex;
}

// ---------------------------------------------------------------------------
// Close-up grass grain: a tiling detail texture plus a matching normal map.
export function createGrassDetail() {
  const size = 512;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'rgb(128,128,128)';
  ctx.fillRect(0, 0, size, size);
  ctx.lineCap = 'round';
  for (let i = 0; i < 14000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const a = Math.random() * Math.PI * 2;
    const len = 3 + Math.random() * 9;
    const v = 70 + Math.random() * 130;
    ctx.strokeStyle = `rgb(${v},${v},${v})`;
    ctx.lineWidth = 0.8 + Math.random() * 1.4;
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        const sx = x + ox;
        const sy = y + oy;
        if (sx < -20 || sx > size + 20 || sy < -20 || sy > size + 20) continue;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + Math.cos(a) * len, sy + Math.sin(a) * len);
        ctx.stroke();
      }
    }
  }
  const color = new THREE.CanvasTexture(canvas);

  const src = ctx.getImageData(0, 0, size, size).data;
  const nCanvas = makeCanvas(size, size);
  const nctx = nCanvas.getContext('2d');
  const out = nctx.createImageData(size, size);
  const h = (x, y) => src[(((y + size) % size) * size + ((x + size) % size)) * 4] / 255;
  const strength = 2.2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = (h(x - 1, y) - h(x + 1, y)) * strength;
      const ny = (h(x, y - 1) - h(x, y + 1)) * strength;
      const l = Math.hypot(nx, ny, 1);
      const i = (y * size + x) * 4;
      out.data[i] = ((nx / l) * 0.5 + 0.5) * 255;
      out.data[i + 1] = ((ny / l) * 0.5 + 0.5) * 255;
      out.data[i + 2] = ((1 / l) * 0.5 + 0.5) * 255;
      out.data[i + 3] = 255;
    }
  }
  nctx.putImageData(out, 0, 0);
  const normal = new THREE.CanvasTexture(nCanvas);

  for (const t of [color, normal]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.NoColorSpace;
    t.anisotropy = 16;
  }
  return { color, normal };
}

// ---------------------------------------------------------------------------
// LED advertising boards around the pitch. One tile = 16 m of board.
function ledGrid(ctx, w, h) {
  ctx.fillStyle = 'rgba(0,0,0,0.38)';
  for (let x = 0; x < w; x += 4) ctx.fillRect(x, 0, 1, h);
  for (let y = 0; y < h; y += 4) ctx.fillRect(0, y, w, 1);
}

export function createLedTexture(variant = 0) {
  const w = 2048;
  const h = 128;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const themes = [
    { bg: ['#16001f', '#3a0752'], text: '#ffffff', accent: '#ff3d9a' },
    { bg: ['#000b1f', '#06264d'], text: '#d9f6ff', accent: '#33d6ff' },
  ];
  const t = themes[variant % themes.length];
  const draw = () => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, t.bg[1]);
    g.addColorStop(1, t.bg[0]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.textBaseline = 'middle';
    ctx.font = `700 74px ${FONT}`;
    const parts = variant % 2 === 0
      ? ['KARAN ANILKUMAR', 'UI / UX DESIGNER']
      : ['SCORE A GOAL', 'OPEN A PROJECT'];
    let x = 40;
    const segW = w / parts.length;
    parts.forEach((p, i) => {
      x = i * segW + 40;
      ctx.fillStyle = t.accent;
      ctx.beginPath();
      ctx.arc(x, h / 2, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = t.text;
      ctx.fillText(p, x + 40, h / 2 + 3);
    });
    ledGrid(ctx, w, h);
    tex.needsUpdate = true;
  };
  whenFontReady(draw);
  return tex;
}

// Board behind each goal naming the project it opens.
export function createProjectBoardTexture(index) {
  const w = 2048;
  const h = 132;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  let scored = false;
  const draw = () => {
    ctx.fillStyle = scored ? '#03200f' : '#05010a';
    ctx.fillRect(0, 0, w, h);
    ctx.textBaseline = 'middle';
    ctx.font = `700 64px ${FONT}`;
    const num = `PROJECT 0${index + 1}`;
    ctx.fillStyle = scored ? '#3dff8f' : '#ff3d9a';
    ctx.fillText(num, 48, h / 2 + 3);
    const numW = ctx.measureText(num).width;
    const title = PROJECT_TITLES[index].toUpperCase();
    ctx.fillStyle = '#ffffff';
    let size = 64;
    ctx.font = `700 ${size}px ${FONT}`;
    const tail = scored ? '✓ OPENED' : 'SCORE HERE';
    const avail = w - numW - 48 * 2 - 120 - ctx.measureText(tail).width;
    while (ctx.measureText(title).width > avail && size > 30) {
      size -= 2;
      ctx.font = `700 ${size}px ${FONT}`;
    }
    ctx.fillText(title, 48 + numW + 60, h / 2 + 3);
    ctx.font = `400 52px ${FONT}`;
    ctx.fillStyle = scored ? '#3dff8f' : '#9fe9ff';
    ctx.textAlign = 'right';
    ctx.fillText(tail, w - 48, h / 2 + 3);
    ctx.textAlign = 'left';
    ledGrid(ctx, w, h);
    tex.needsUpdate = true;
  };
  whenFontReady(draw);
  tex.setScored = (value) => {
    scored = value;
    draw();
  };
  return tex;
}

// ---------------------------------------------------------------------------
// Floodlight lamp bank: rows of bright lamps.
export function createLampTexture() {
  const w = 256;
  const h = 128;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#0a0a0c';
  ctx.fillRect(0, 0, w, h);
  const cols = 8;
  const rows = 4;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = (c + 0.5) * (w / cols);
      const y = (r + 0.5) * (h / rows);
      const g = ctx.createRadialGradient(x, y, 0, x, y, 13);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.55, '#fff6e0');
      g.addColorStop(1, 'rgba(255,240,210,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - 14, y - 14, 28, 28);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ---------------------------------------------------------------------------
// Big screen: name, role and how many projects you've found.
export function createScoreboardTexture(aspect) {
  const w = 1024;
  const h = Math.round(w / aspect);
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  let found = 0;
  const draw = () => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#1a0626');
    g.addColorStop(1, '#05010a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${Math.round(h * 0.2)}px ${FONT}`;
    ctx.fillText('KARAN ANILKUMAR', w / 2, h * 0.24);
    ctx.fillStyle = '#ff3d9a';
    ctx.font = `400 ${Math.round(h * 0.085)}px ${FONT}`;
    ctx.fillText('UI / UX DESIGNER  ·  PORTFOLIO', w / 2, h * 0.43);
    ctx.fillStyle = '#9fe9ff';
    ctx.font = `700 ${Math.round(h * 0.1)}px ${FONT}`;
    ctx.fillText(`PROJECTS FOUND  ${found} / 6`, w / 2, h * 0.62);
    const box = h * 0.1;
    const gap = box * 0.45;
    const total = 6 * box + 5 * gap;
    for (let i = 0; i < 6; i++) {
      const x = w / 2 - total / 2 + i * (box + gap);
      ctx.fillStyle = i < found ? '#3dff8f' : 'rgba(255,255,255,0.14)';
      ctx.fillRect(x, h * 0.75, box, box);
    }
    ledGrid(ctx, w, h);
    tex.needsUpdate = true;
  };
  whenFontReady(draw);
  tex.setFound = (n) => {
    found = n;
    draw();
  };
  return tex;
}
