// src/components/stadiumexperience.jsx
// Home page: a night-time stadium. ENTER drops you onto the pitch in first person.
import React, { Suspense, useEffect, useLayoutEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Canvas } from '@react-three/fiber';
import { useProgress } from '@react-three/drei';
import { Physics } from '@react-three/rapier';
import { useAtomValue, useSetAtom } from 'jotai';
import { cameraZoomStartedAtom, gamePhaseAtom, goalBannerAtom, nearGoalAtom, projectsFoundAtom } from '../state/atoms';
import { game, on, store } from '../state/gamestate';
import { useStadiumLayout } from '../utils/stadiumlayout';
import { unlockAudio, startCrowd, stopCrowd, cheer, playNet } from '../utils/sounds';
import { glass } from '../utils/glass';

import Football from './football';
import Goal from './goal';
import Pitch from './pitch';
import Player from './player';
import Crowd from './crowd';
import Scoreboard from './scoreboard';
import Atmosphere from './atmosphere';
import { StadiumLights } from './stadiumlights';
import GameHud from './gamehud';
import MobileJoystick from './mobilejoystick';

function World() {
  const { scene, layout, towers, seatMesh, buildingMesh, screen } = useStadiumLayout();
  return (
    <>
      <Atmosphere towers={towers} />
      <StadiumLights towers={towers} />
      <primitive object={scene} />
      {(seatMesh || buildingMesh) && <Crowd seatMesh={seatMesh} buildingMesh={buildingMesh} />}
      {screen && <Scoreboard screen={screen} />}
      <Physics gravity={[0, -9.81, 0]} timeStep={1 / 60}>
        <Pitch layout={layout} />
        {layout.goals.map((g) => (
          <Goal key={g.index} goal={g} spotDistance={layout.spotDistance} />
        ))}
        <Football />
        <Player />
      </Physics>
    </>
  );
}

function EnterButton({ onEnter }) {
  const { progress, active } = useProgress();
  const ready = progress >= 100 && !active;
  const [hover, setHover] = useState(false);
  return (
    <button
      onClick={ready ? onEnter : undefined}
      disabled={!ready}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        ...glass,
        position: 'absolute',
        bottom: '15%',
        left: '50%',
        transform: `translateX(-50%) translateY(${hover && ready ? -3 : 0}px)`,
        padding: '1.05rem 3.4rem',
        fontSize: '1.05rem',
        fontWeight: 600,
        letterSpacing: '0.38em',
        textIndent: '0.38em',
        borderRadius: '999px',
        cursor: ready ? 'pointer' : 'default',
        background: hover && ready
          ? 'linear-gradient(135deg, rgba(255,255,255,0.28), rgba(255,255,255,0.12))'
          : glass.background,
        boxShadow: hover && ready
          ? '0 14px 44px rgba(0,0,0,0.45), 0 0 28px rgba(255,61,154,0.25), inset 0 1px 0 rgba(255,255,255,0.45)'
          : glass.boxShadow,
        transition: 'transform 0.3s ease, background 0.3s ease, box-shadow 0.3s ease, opacity 0.3s ease',
        opacity: ready ? 1 : 0.75,
        zIndex: 10,
        minWidth: '13rem',
      }}
    >
      {ready ? 'ENTER' : `LOADING ${Math.round(progress)}%`}
    </button>
  );
}

export default function StadiumExperience() {
  const zoomStarted = useAtomValue(cameraZoomStartedAtom);
  const setZoomStarted = useSetAtom(cameraZoomStartedAtom);
  const navigate = useNavigate();
  const [leaving, setLeaving] = useState(false);
  const [textInView, setTextInView] = useState(false);
  const [isMobile] = useState(() => window.innerWidth <= 768);

  // Fresh state every time the page mounts. Coming back from a project page
  // (already entered before) resumes play where you were instead of the intro.
  useState(() => {
    game.resumeOnMount = game.hasPlayed && zoomStarted;
    game.phase = 'intro';
    game.overlayOpen = false;
    game.scoredFrom = null;
    game.stroke = null;
    game.lastStroke = null;
    game.shot = null;
    game.hud.hint = null;
  });
  useLayoutEffect(() => {
    store.set(goalBannerAtom, null);
    store.set(nearGoalAtom, null);
    store.set(gamePhaseAtom, 'intro');
  }, []);

  useEffect(() => {
    const id = setTimeout(() => setTextInView(true), 300);
    return () => clearTimeout(id);
  }, []);

  // GOAL! -> celebrate for a moment -> fade out -> open that project's page.
  useEffect(() => {
    const timers = [];
    const off = on('goal', (index) => {
      playNet();
      cheer();
      game.crowdExcite = 1.5;
      game.overlayOpen = true; // freeze controls during the celebration
      game.stroke = null;
      game.scored.add(index);
      store.set(projectsFoundAtom, game.scored.size);
      store.set(goalBannerAtom, index);
      timers.push(setTimeout(() => setLeaving(true), 1300));
      timers.push(setTimeout(() => navigate(`/project-${index + 1}`), 1700));
    });
    return () => {
      off();
      timers.forEach(clearTimeout);
    };
  }, [navigate]);

  useEffect(() => {
    if (zoomStarted) startCrowd();
    else stopCrowd();
  }, [zoomStarted]);

  useEffect(() => () => stopCrowd(), []);

  const handleEnter = () => {
    unlockAudio();
    setZoomStarted(true);
  };

  return (
    <>
      {!zoomStarted && (
        <h1
          style={{
            position: 'absolute',
            top: '10%',
            left: '50%',
            transform: textInView ? 'translate(-50%, -50%)' : 'translate(-50%, -100%)',
            fontSize: '5rem',
            color: 'white',
            fontWeight: '800',
            zIndex: 5,
            fontFamily: 'Oswald, sans-serif',
            textShadow: '2px 2px 8px rgba(0,0,0,0.8)',
            transition: 'transform 1.3s ease, opacity 1.3s ease',
            opacity: textInView ? 1 : 0,
            pointerEvents: 'none',
            textAlign: 'center',
            width: '100%',
          }}
        >
          WELCOME TO MY PORTFOLIO
        </h1>
      )}

      {!zoomStarted && <EnterButton onEnter={handleEnter} />}

      <GameHud overlayOpen={leaving} />

      {isMobile && zoomStarted && (
        <MobileJoystick
          onMove={({ x, y }) => {
            game.input.joystick = x || y ? { x, y } : null;
          }}
        />
      )}

      {leaving && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: '#05040a',
            zIndex: 2000,
            animation: 'fadeIn 0.4s ease both',
          }}
        />
      )}

      <div style={{ position: 'fixed', inset: 0, zIndex: 0 }}>
        <Canvas
          shadows
          dpr={[1, 1.75]}
          camera={{ position: [146, 90, 0], fov: 55, near: 0.05, far: 2000 }}
          gl={{ antialias: false, powerPreference: 'high-performance' }}
          style={{ background: '#05040a' }}
          onCreated={({ gl }) => {
            game.canvas = gl.domElement;
          }}
        >
          <Suspense fallback={null}>
            <World />
          </Suspense>
        </Canvas>
      </div>
    </>
  );
}
