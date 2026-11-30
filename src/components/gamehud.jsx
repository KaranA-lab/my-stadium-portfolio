// src/components/gamehud.jsx
// Everything drawn over the 3D view while playing: the shot line you draw, an
// arrow pointing to the ball when it's off screen, prompts and banners.
import React, { useEffect, useRef, useState } from 'react';
import { useAtomValue } from 'jotai';
import { gamePhaseAtom, nearGoalAtom, goalBannerAtom, toastAtom } from '../state/atoms';
import { game, PROJECT_TITLES } from '../state/gamestate';
import { glass, glassDark } from '../utils/glass';
import { IS_TOUCH } from '../state/quality';

const CONTROLS = [
  ['W A S D', 'Move and dribble'],
  ['Drag', 'Look around'],
  ['Draw from the ball', 'Shoot into the goal'],
];
const INTRO_TEXT = IS_TOUCH
  ? 'Move with the joystick, swipe to look around, and draw a line from the ball into the goal to shoot'
  : 'Draw a line from the ball into the goal to shoot. Drag anywhere else to look around';

function drawStroke(ctx, points, alpha, live) {
  if (points.length < 2) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.shadowColor = 'rgba(56,225,255,0.95)';
  ctx.shadowBlur = 16;
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length - 1; i++) {
    const mx = (points[i].x + points[i + 1].x) / 2;
    const my = (points[i].y + points[i + 1].y) / 2;
    ctx.quadraticCurveTo(points[i].x, points[i].y, mx, my);
  }
  const last = points[points.length - 1];
  ctx.lineTo(last.x, last.y);
  ctx.stroke();
  // Start ring on the ball and a dot on the pen tip.
  ctx.shadowBlur = 10;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(points[0].x, points[0].y, 14, 0, Math.PI * 2);
  ctx.stroke();
  if (live) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(last.x, last.y, 6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawArrow(ctx, { x, y, angle }, t) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  const pulse = 1 + Math.sin(t / 180) * 0.08;
  ctx.scale(pulse, pulse);
  ctx.shadowColor = 'rgba(56,225,255,0.9)';
  ctx.shadowBlur = 12;
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.beginPath();
  ctx.moveTo(18, 0);
  ctx.lineTo(-10, -13);
  ctx.lineTo(-4, 0);
  ctx.lineTo(-10, 13);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.font = '600 12px Oswald, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.textAlign = 'center';
  ctx.fillText('BALL', x - Math.cos(angle) * 30, y - Math.sin(angle) * 30 + 4);
  ctx.restore();
}

// Animated "draw to shoot" guide: a curved path from the ball into the goal
// that a glowing fingertip traces again and again, with a label.
function drawHint(ctx, { from, to }, now) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  // Bow the path a little to the right to suggest you can curve it.
  const c = { x: (from.x + to.x) / 2 + (-dy / len) * len * 0.2, y: (from.y + to.y) / 2 + (dx / len) * len * 0.2 };
  const at = (k) => ({
    x: (1 - k) * (1 - k) * from.x + 2 * (1 - k) * k * c.x + k * k * to.x,
    y: (1 - k) * (1 - k) * from.y + 2 * (1 - k) * k * c.y + k * k * to.y,
  });
  const cycle = 1900;
  const p = (now % cycle) / cycle;
  const k = Math.min(1, p / 0.62); // trace, then hold
  const fade = p < 0.8 ? 1 : 1 - (p - 0.8) / 0.2;

  ctx.save();
  ctx.lineCap = 'round';
  // Faint dashed full path.
  ctx.setLineDash([2, 12]);
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.quadraticCurveTo(c.x, c.y, to.x, to.y);
  ctx.stroke();
  ctx.setLineDash([]);

  // Glowing traced part.
  ctx.globalAlpha = fade;
  ctx.shadowColor = 'rgba(56,225,255,0.95)';
  ctx.shadowBlur = 14;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  for (let i = 1; i <= 30; i++) {
    const q = at((i / 30) * k);
    ctx.lineTo(q.x, q.y);
  }
  ctx.stroke();

  // Fingertip.
  const tip = at(k);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(tip.x, tip.y, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(56,225,255,0.9)';
  ctx.beginPath();
  ctx.arc(tip.x, tip.y, 15 + Math.sin(now / 120) * 2, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Target in the goal and a ring on the ball.
  const pulse = 1 + Math.sin(now / 200) * 0.15;
  ctx.shadowBlur = 10;
  ctx.strokeStyle = 'rgba(56,225,255,0.95)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(to.x, to.y, 14 * pulse, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(from.x, from.y, 24, 0, Math.PI * 2);
  ctx.stroke();

  // Label beside the ball.
  ctx.shadowBlur = 0;
  const label = 'DRAW TO SHOOT';
  ctx.font = '700 15px Oswald, sans-serif';
  const w = ctx.measureText(label).width + 28;
  const lx = Math.min(from.x + 36, window.innerWidth - w - 12);
  const ly = from.y - 18;
  ctx.fillStyle = 'rgba(10,5,18,0.6)';
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(lx, ly, w, 30, 15);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, lx + 14, ly + 15.5);
  ctx.restore();
}

function OverlayCanvas() {
  const ref = useRef();
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas.getContext('2d');
    let raf;
    const frame = (now) => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = window.innerWidth;
      const h = window.innerHeight;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const playing = game.phase === 'play' && !game.overlayOpen;
      if (game.stroke) {
        drawStroke(ctx, game.stroke.points, 1, true);
      } else if (game.lastStroke) {
        const a = 1 - (now - game.lastStroke.released) / 500;
        if (a > 0) drawStroke(ctx, game.lastStroke.points, a, false);
        else game.lastStroke = null;
      }
      if (playing && game.hud.hint && !game.stroke && !game.lastStroke) drawHint(ctx, game.hud.hint, now);
      if (playing && game.hud.arrow) drawArrow(ctx, game.hud.arrow, now);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={ref} style={{ position: 'fixed', inset: 0, width: '100vw', height: '100vh', pointerEvents: 'none', zIndex: 6 }} />;
}

function Toast() {
  const toast = useAtomValue(toastAtom);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!toast) return;
    setVisible(true);
    const id = setTimeout(() => setVisible(false), 2200);
    return () => clearTimeout(id);
  }, [toast]);
  if (!toast) return null;
  return (
    <div
      style={{
        ...glassDark,
        position: 'fixed',
        left: '50%',
        bottom: '22%',
        transform: `translateX(-50%) translateY(${visible ? 0 : 10}px)`,
        opacity: visible ? 1 : 0,
        transition: 'opacity 0.3s ease, transform 0.3s ease',
        padding: '0.6rem 1.2rem',
        borderRadius: '999px',
        fontSize: '0.95rem',
        letterSpacing: '0.03em',
        zIndex: 8,
        pointerEvents: 'none',
        whiteSpace: 'nowrap',
      }}
    >
      {toast.text}
    </div>
  );
}

export default function GameHud({ overlayOpen }) {
  const phase = useAtomValue(gamePhaseAtom);
  const nearGoal = useAtomValue(nearGoalAtom);
  const banner = useAtomValue(goalBannerAtom);
  const playing = phase === 'play';
  const [showIntro, setShowIntro] = useState(false);

  // A short "how to play" card when you first land on the pitch.
  useEffect(() => {
    if (!playing || game.shotsTaken > 0) return;
    setShowIntro(true);
    const id = setTimeout(() => setShowIntro(false), IS_TOUCH ? 9000 : 6000);
    return () => clearTimeout(id);
  }, [playing]);

  return (
    <>
      <OverlayCanvas />
      <Toast />

      {playing && !overlayOpen && !IS_TOUCH && (
        <div
          style={{
            ...glassDark,
            position: 'fixed',
            left: '1.25rem',
            bottom: '1.25rem',
            padding: '0.8rem 1rem',
            borderRadius: '0.9rem',
            fontSize: '0.85rem',
            lineHeight: 1.8,
            zIndex: 7,
            pointerEvents: 'none',
          }}
        >
          {CONTROLS.map(([key, label]) => (
            <div key={key} style={{ display: 'flex', gap: '0.8rem' }}>
              <span style={{ minWidth: '6.5rem', fontWeight: 600, letterSpacing: '0.05em' }}>{key}</span>
              <span style={{ opacity: 0.85 }}>{label}</span>
            </div>
          ))}
        </div>
      )}

      {playing && !overlayOpen && showIntro && nearGoal === null && (
        <div
          style={{
            ...glass,
            position: 'fixed',
            left: '50%',
            top: '5.2rem',
            transform: 'translateX(-50%)',
            width: 'max-content',
            maxWidth: 'min(560px, 88vw)',
            padding: '0.85rem 1.6rem',
            borderRadius: '1rem',
            textAlign: 'center',
            zIndex: 7,
            pointerEvents: 'none',
            animation: 'fadeIn 0.4s ease both',
          }}
        >
          <div style={{ fontSize: '1.15rem', fontWeight: 600 }}>Score in a goal to open that project</div>
          <div style={{ fontSize: '0.85rem', opacity: 0.85, marginTop: '0.2rem' }}>{INTRO_TEXT}</div>
        </div>
      )}

      {playing && !overlayOpen && nearGoal !== null && banner === null && (
        <div
          style={{
            ...glass,
            position: 'fixed',
            left: '50%',
            top: '5.2rem',
            transform: 'translateX(-50%)',
            width: 'max-content',
            maxWidth: 'min(560px, 88vw)',
            padding: '0.85rem 1.6rem',
            borderRadius: '1rem',
            textAlign: 'center',
            zIndex: 7,
            pointerEvents: 'none',
          }}
        >
          <div style={{ fontSize: '0.75rem', letterSpacing: '0.25em', color: '#9fe9ff' }}>
            PROJECT 0{nearGoal + 1}
            {game.scored.has(nearGoal) ? '  ·  OPENED' : ''}
          </div>
          <div style={{ fontSize: '1.15rem', fontWeight: 600, margin: '0.15rem 0 0.3rem' }}>{PROJECT_TITLES[nearGoal]}</div>
          <div style={{ fontSize: '0.85rem', opacity: 0.85 }}>Draw a line from the ball into the goal. Score to open this project</div>
        </div>
      )}

      {banner !== null && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9,
            pointerEvents: 'none',
            animation: 'goalPop 0.5s cubic-bezier(.2,1.4,.4,1) both',
          }}
        >
          <div
            style={{
              fontSize: 'clamp(4rem, 14vw, 11rem)',
              fontWeight: 700,
              letterSpacing: '0.06em',
              color: '#fff',
              textShadow: '0 0 30px rgba(255,61,154,0.8), 0 6px 30px rgba(0,0,0,0.6)',
              lineHeight: 1,
            }}
          >
            GOAL!
          </div>
          <div style={{ ...glass, marginTop: '1rem', padding: '0.5rem 1.2rem', borderRadius: '999px', fontSize: '1rem' }}>
            {PROJECT_TITLES[banner]}
          </div>
        </div>
      )}

    </>
  );
}
