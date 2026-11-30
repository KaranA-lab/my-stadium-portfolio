import { atom } from 'jotai';

export const cameraTransitionAtom = atom(false);  // Added for camera transition toggle
export const cameraZoomStartedAtom = atom(false);
export const goalHitAtom = atom(null); // ✅ This must be here

// First-person game UI state (set from the game loop only when it changes)
export const pointerLockedAtom = atom(false);
export const gamePhaseAtom = atom('intro');
export const nearGoalAtom = atom(null); // index of the goal you're lined up on
export const goalBannerAtom = atom(null); // index of the goal just scored
export const toastAtom = atom(null); // short hint text
export const projectsFoundAtom = atom(0);
