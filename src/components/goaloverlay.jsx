// src/components/goaloverlay.jsx
import React from 'react';
import { useNavigate } from 'react-router-dom';
import { PROJECT_TITLES } from '../state/gamestate';
import { glass } from '../utils/glass';

export default function GoalOverlay({ goalIndex, onClose }) {
  const navigate = useNavigate();
  const title = PROJECT_TITLES[goalIndex];

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1000,
        background: 'rgba(5,2,10,0.3)',
        fontFamily: 'Oswald, sans-serif',
      }}
    >
      <div
        style={{
          ...glass,
          padding: '2rem 2.6rem',
          borderRadius: '1.4rem',
          textAlign: 'center',
          maxWidth: 'min(520px, 90vw)',
          animation: 'goalPop 0.45s cubic-bezier(.2,1.3,.4,1) both',
        }}
      >
        <div style={{ fontSize: '0.8rem', letterSpacing: '0.3em', color: '#9fe9ff' }}>PROJECT 0{goalIndex + 1}</div>
        <h2 style={{ fontSize: '2rem', margin: '0.4rem 0 1.4rem', lineHeight: 1.15 }}>{title}</h2>
        <div style={{ display: 'flex', gap: '0.8rem', justifyContent: 'center', flexWrap: 'wrap' }}>
          <button
            onClick={() => navigate(`/project-${goalIndex + 1}`)}
            style={{
              background: '#fff',
              color: '#120018',
              border: 'none',
              padding: '0.8rem 1.6rem',
              borderRadius: '999px',
              cursor: 'pointer',
              fontWeight: 700,
              letterSpacing: '0.08em',
            }}
          >
            VIEW PROJECT
          </button>
          <button
            onClick={onClose}
            style={{
              ...glass,
              padding: '0.8rem 1.6rem',
              borderRadius: '999px',
              cursor: 'pointer',
              fontWeight: 600,
              letterSpacing: '0.08em',
            }}
          >
            KEEP PLAYING
          </button>
        </div>
      </div>
    </div>
  );
}
