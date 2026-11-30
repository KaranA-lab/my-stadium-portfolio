// src/components/mobilejoystick.jsx
// On-screen thumbstick for phones and tablets. Push it to run with the ball;
// x/y are in -1..1 (y is negative when pushed up). Works with any pointer and
// alongside a second finger that looks around or draws a shot.
import React, { useEffect, useRef } from 'react';
import './mobilejoystick.css';

const RADIUS = 48; // how far the knob can travel, in px

const MobileJoystick = ({ onMove }) => {
  const baseRef = useRef(null);
  const knobRef = useRef(null);
  const active = useRef(null); // { id, cx, cy }

  useEffect(() => {
    const base = baseRef.current;
    const knob = knobRef.current;

    const update = (clientX, clientY) => {
      const a = active.current;
      let dx = clientX - a.cx;
      let dy = clientY - a.cy;
      const d = Math.hypot(dx, dy);
      if (d > RADIUS) {
        dx *= RADIUS / d;
        dy *= RADIUS / d;
      }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      // Small dead zone so a resting thumb doesn't creep.
      const nx = dx / RADIUS;
      const ny = dy / RADIUS;
      const mag = Math.hypot(nx, ny);
      onMove?.(mag < 0.12 ? { x: 0, y: 0 } : { x: nx, y: ny });
    };

    const onDown = (e) => {
      if (active.current) return;
      e.preventDefault();
      e.stopPropagation();
      try {
        base.setPointerCapture(e.pointerId);
      } catch {
        // Some browsers refuse capture; tracking still works while the finger stays on the stick.
      }
      const r = base.getBoundingClientRect();
      active.current = { id: e.pointerId, cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
      base.classList.add('is-active');
      update(e.clientX, e.clientY);
    };
    const onMovePtr = (e) => {
      if (!active.current || e.pointerId !== active.current.id) return;
      e.preventDefault();
      update(e.clientX, e.clientY);
    };
    const onUp = (e) => {
      if (!active.current || e.pointerId !== active.current.id) return;
      active.current = null;
      base.classList.remove('is-active');
      knob.style.transform = 'translate(0px, 0px)';
      onMove?.({ x: 0, y: 0 });
    };

    base.addEventListener('pointerdown', onDown);
    base.addEventListener('pointermove', onMovePtr);
    base.addEventListener('pointerup', onUp);
    base.addEventListener('pointercancel', onUp);
    return () => {
      base.removeEventListener('pointerdown', onDown);
      base.removeEventListener('pointermove', onMovePtr);
      base.removeEventListener('pointerup', onUp);
      base.removeEventListener('pointercancel', onUp);
      onMove?.({ x: 0, y: 0 });
    };
  }, [onMove]);

  return (
    <div className="joystick-container">
      <div className="joystick-base" ref={baseRef}>
        <div className="joystick-knob" ref={knobRef} />
      </div>
      <div className="joystick-label">MOVE</div>
    </div>
  );
};

export default MobileJoystick;
