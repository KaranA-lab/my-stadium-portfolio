// src/components/gamehud.jsx
// Everything drawn over the 3D view while playing: crosshair, the shot line you
// draw, an arrow pointing to the ball when it's off screen, prompts and banners.
import React, { useEffect, useRef, useState } from 'react';
import { useAtomValue } from 'jotai';
import { gamePhaseAtom, pointerLockedAtom, nearGoalAtom, goalBannerAtom, toastAtom } from '../state/atoms';
import { game, requestLock, PROJECT_TITLES } from '../state/gamestate';
import { glass, glassDark } from '../utils/glass';

const CONTROLS = [
  ['W A S D', 'Move and dribble'],
  ['Mouse', 'Look around'],
  ['Shift', 'Sprint'],
  ['Hold click + draw', 'Shoot. Bend the line to curve it'],
  ['Space', 'Quick shot at the crosshair'],
  ['R', 'Ball back to your feet'],
  ['H', 'Show / hide these controls'],
  ['Esc', 'Pause'],
];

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
      if (playing && game.locked && !game.stroke) {
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.beginPath();
        ctx.arc(w / 2, h / 2, 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.35)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(w / 2, h / 2, 9, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (game.stroke) {
        drawStroke(ctx, game.stroke.points, 1, true);
      } else if (game.lastStroke) {
        const a = 1 - (now - game.lastStroke.released) / 500;
        if (a > 0) drawStroke(ctx, game.lastStroke.points, a, false);
        else game.lastStroke = null;
      }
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

export default function GameHud({ overlayOpen, isMobile }) {
  const phase = useAtomValue(gamePhaseAtom);
  const locked = useAtomValue(pointerLockedAtom);
  const nearGoal = useAtomValue(nearGoalAtom);
  const banner = useAtomValue(goalBannerAtom);
  const playing = phase === 'play';
  const paused = playing && !locked && !overlayOpen && !isMobile;
  const [showControls, setShowControls] = useState(true);

  // Controls card shows for the first few seconds, then H toggles it.
  useEffect(() => {
    if (!playing) return;
    setShowControls(true);
    const id = setTimeout(() => setShowControls(false), 12000);
    const onKey = (e) => {
      if (e.code === 'KeyH') setShowControls((v) => !v);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(id);
      window.removeEventListener('keydown', onKey);
    };
  }, [playing]);

  return (
    <>
      <OverlayCanvas />
      <Toast />

      {playing && !paused && !overlayOpen && !showControls && (
        <div
          style={{
            ...glassDark,
            position: 'fixed',
            left: '1.25rem',
            bottom: '1.25rem',
            padding: '0.35rem 0.8rem',
            borderRadius: '999px',
            fontSize: '0.75rem',
            letterSpacing: '0.08em',
            zIndex: 7,
            opacity: 0.7,
            pointerEvents: 'none',
          }}
        >
          H · CONTROLS
        </div>
      )}

      {playing && !paused && !overlayOpen && showControls && (
        <div
          style={{
            ...glassDark,
            position: 'fixed',
            left: '1.25rem',
            bottom: '1.25rem',
            padding: '0.8rem 1rem',
            borderRadius: '0.9rem',
            fontSize: '0.78rem',
            lineHeight: 1.75,
            zIndex: 7,
            opacity: 0.85,
            pointerEvents: 'none',
          }}
        >
          {CONTROLS.map(([key, label]) => (
            <div key={key} style={{ display: 'flex', gap: '0.7rem' }}>
              <span style={{ minWidth: '7.5rem', fontWeight: 600, letterSpacing: '0.05em' }}>{key}</span>
              <span style={{ opacity: 0.8 }}>{label}</span>
            </div>
          ))}
        </div>
      )}

      {playing && !paused && !overlayOpen && nearGoal !== null && banner === null && (
        <div
          style={{
            ...glass,
            position: 'fixed',
            left: '50%',
            top: '5.2rem',
            transform: 'translateX(-50%)',
            maxWidth: 'min(560px, 70vw)',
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
          <div style={{ fontSize: '0.8rem', opacity: 0.8 }}>Hold left click and draw a line to the goal. Bend it to curve the shot.</div>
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

      {paused && (
        <div
          onClick={requestLock}
          style={{
            position: 'fixed',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9,
            cursor: 'pointer',
            background: 'rgba(5,2,10,0.25)',
          }}
        >
          <div style={{ ...glass, padding: '1.8rem 2.4rem', borderRadius: '1.4rem', textAlign: 'center', maxWidth: 420 }}>
            <div style={{ fontSize: '2rem', fontWeight: 700, letterSpacing: '0.12em' }}>CLICK TO PLAY</div>
            <div style={{ fontSize: '0.85rem', opacity: 0.8, margin: '0.4rem 0 1.2rem' }}>
              Score in a goal to open that project
            </div>
            <div style={{ textAlign: 'left', fontSize: '0.85rem', lineHeight: 1.9 }}>
              {CONTROLS.map(([key, label]) => (
                <div key={key} style={{ display: 'flex', gap: '1rem' }}>
                  <span style={{ minWidth: '8.5rem', fontWeight: 600 }}>{key}</span>
                  <span style={{ opacity: 0.8 }}>{label}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
