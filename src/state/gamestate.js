// src/state/gamestate.js
// Mutable game state shared by the 3D scene and the HUD. It lives outside React
// on purpose: it changes every frame, and React state would re-render 60x a second.
import * as THREE from 'three';
import { getDefaultStore } from 'jotai';
import { toastAtom } from './atoms';

// World units are metres.
export const BALL_RADIUS = 0.11;
export const BALL_MASS = 0.43;
export const EYE_HEIGHT = 1.62;
export const GOAL_WIDTH = 7.32;
export const GOAL_HEIGHT = 2.44;
export const GOAL_DEPTH_TOP = 0.9; // roof of the net, behind the crossbar
export const GOAL_DEPTH_BOTTOM = 2.0; // where the net meets the grass
export const POST_RADIUS = 0.06;
export const RUN_SPEED = 7; // brisk dribbling pace, no sprint key needed
export const BACK_SPEED = 4;
export const TURN_SPEED = 2.1; // radians per second for A / D
export const VIEW_PITCH = -0.28; // camera tilted down so the ball stays in view
export const ROLL_DAMPING = 0.45; // grass slowing a rolling ball
export const SHOOTING_RANGE = 30; // metres from a goal where the shot prompt appears
export const BOARD_GAP_SIDE = 4; // LED boards: distance outside the touchlines
export const BOARD_GAP_END = 5; // LED boards: distance behind the goal lines

export const PROJECT_TITLES = [
  'Alexander Babu: Ticket Booking Website',
  'RMKV: Wedding Collection',
  'Classmate Notebook: E-commerce Website',
  'Deepsense Company Website',
  'Naturals Bridal Landing Page',
  'MTR Spices Landing Page',
];

export const game = {
  phase: 'intro', // 'intro' (orbiting overview) | 'entering' (fly-in) | 'play' (first person)
  hasPlayed: false, // been on the pitch at least once this visit
  resumeOnMount: false, // coming back from a project page: skip the fly-in
  overlayOpen: false, // celebrating a goal; controls frozen
  layout: null,
  canvas: null,
  input: { keys: new Set(), joystick: null },
  look: { yaw: -Math.PI / 2, pitch: VIEW_PITCH },
  player: { pos: new THREE.Vector3(), vel: new THREE.Vector3(), turning: false },
  ball: { body: null, world: null, possessed: false },
  shot: null, // active curved shot
  stroke: null, // shot being drawn
  lastStroke: null, // released shot, fading out on screen
  scoredFrom: null, // goal index while the ball sits in a net
  scored: new Set(),
  shotsTaken: 0,
  crowdExcite: 0,
  hud: { arrow: null, hint: null }, // hint: animated "draw to shoot" guide line
};

if (import.meta.env.DEV) window.__game = game;

// --- tiny event bus -------------------------------------------------------
const listeners = new Map();
export function on(event, fn) {
  if (!listeners.has(event)) listeners.set(event, new Set());
  listeners.get(event).add(fn);
  return () => listeners.get(event).delete(fn);
}
export function emit(event, payload) {
  listeners.get(event)?.forEach((fn) => fn(payload));
}

export const store = getDefaultStore();

export function showToast(text) {
  store.set(toastAtom, { text, id: performance.now() });
}

// --- pitch layout -----------------------------------------------------------
// Goals sit on the pitch boundary. In a goal's local space the goal line is z = 0,
// the net extends to -z, and +z points into the pitch.
export function buildLayout(length, width) {
  const hx = length / 2;
  const hz = width / 2;
  const sideX = length * 0.25;
  const defs = [
    { pos: [-hx, 0, 0], yaw: Math.PI / 2 },
    { pos: [-sideX, 0, -hz], yaw: 0 },
    { pos: [hx, 0, 0], yaw: -Math.PI / 2 },
    { pos: [sideX, 0, -hz], yaw: 0 },
    { pos: [sideX, 0, hz], yaw: Math.PI },
    { pos: [-sideX, 0, hz], yaw: Math.PI },
  ];
  const goals = defs.map((d, index) => {
    const position = new THREE.Vector3(...d.pos);
    const quaternion = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), d.yaw);
    const matrix = new THREE.Matrix4().compose(position, quaternion, new THREE.Vector3(1, 1, 1));
    const inverse = matrix.clone().invert();
    const inward = new THREE.Vector3(0, 0, 1).applyQuaternion(quaternion);
    return { index, position, yaw: d.yaw, quaternion, matrix, inverse, inward, title: PROJECT_TITLES[index] };
  });
  return {
    length,
    width,
    goals,
    bounds: {
      minX: -hx - BOARD_GAP_END + 0.5,
      maxX: hx + BOARD_GAP_END - 0.5,
      minZ: -hz - BOARD_GAP_SIDE + 0.5,
      maxZ: hz + BOARD_GAP_SIDE - 0.5,
    },
  };
}

// Spawn: ball on the centre spot, player just behind it facing the right-hand goal.
export function resetPlayerAndBall() {
  game.look.yaw = -Math.PI / 2;
  game.look.pitch = VIEW_PITCH;
  game.player.pos.set(-1.55, 0, 0);
  game.player.vel.set(0, 0, 0);
  placeBall(0, 0);
}

export function placeBall(x, z) {
  const body = game.ball.body;
  game.shot = null;
  game.scoredFrom = null;
  if (!body) return;
  body.setLinearDamping(ROLL_DAMPING);
  body.setTranslation({ x, y: BALL_RADIUS + 0.01, z }, true);
  body.setLinvel({ x: 0, y: 0, z: 0 }, true);
  body.setAngvel({ x: 0, y: 0, z: 0 }, true);
}

// Put the ball down in front of the player (after a goal, or on R).
// Always lands inside the pitch lines, so it never spawns in a net or out of play.
export function placeBallInFront(distance = 1.8) {
  const { yaw } = game.look;
  const p = game.player.pos;
  let x = p.x - Math.sin(yaw) * distance;
  let z = p.z - Math.cos(yaw) * distance;
  if (game.layout) {
    const hx = game.layout.length / 2 - 1;
    const hz = game.layout.width / 2 - 1;
    x = Math.max(-hx, Math.min(hx, x));
    z = Math.max(-hz, Math.min(hz, z));
  }
  placeBall(x, z);
}
