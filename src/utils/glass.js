// src/utils/glass.js
// Frosted-glass look shared by the ENTER button and the in-game cards.
export const glass = {
  background: 'linear-gradient(135deg, rgba(255,255,255,0.16), rgba(255,255,255,0.06))',
  backdropFilter: 'blur(18px) saturate(170%)',
  WebkitBackdropFilter: 'blur(18px) saturate(170%)',
  border: '1px solid rgba(255,255,255,0.32)',
  boxShadow: '0 10px 40px rgba(0,0,0,0.35), inset 0 1px 0 rgba(255,255,255,0.35), inset 0 -1px 0 rgba(255,255,255,0.06)',
  color: '#fff',
};

export const glassDark = {
  ...glass,
  background: 'linear-gradient(135deg, rgba(20,10,30,0.55), rgba(10,5,18,0.35))',
  border: '1px solid rgba(255,255,255,0.18)',
};
