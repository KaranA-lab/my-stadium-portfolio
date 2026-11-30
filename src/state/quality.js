// src/state/quality.js
// Device detection, decided once at load.
//  IS_TOUCH: phones and tablets (finger is the main pointer) -> joystick + swipe UI
//  LOW_POWER: lighter graphics (phones, tablets, small windows)
const media = (q) => typeof window !== 'undefined' && !!window.matchMedia?.(q).matches;

export const IS_TOUCH = media('(pointer: coarse)');
export const LOW_POWER = IS_TOUCH || (typeof window !== 'undefined' && window.innerWidth < 820);
