// src/components/scoreboard.jsx
// The stadium's big screen, showing how many projects you've found.
import React, { useEffect, useMemo } from 'react';
import { useAtomValue } from 'jotai';
import { projectsFoundAtom } from '../state/atoms';
import { createScoreboardTexture } from '../utils/proceduraltextures';

export default function Scoreboard({ screen }) {
  const found = useAtomValue(projectsFoundAtom);
  const tex = useMemo(() => createScoreboardTexture(screen.width / screen.height), [screen]);

  useEffect(() => tex.setFound(found), [tex, found]);
  useEffect(() => () => tex.dispose(), [tex]);

  // Face the pitch, nudged just in front of the model's own panel.
  const { centre, width, height, facesX } = screen;
  const towardPitch = facesX ? -Math.sign(centre.x) : -Math.sign(centre.z);
  const position = facesX
    ? [centre.x + towardPitch * 0.25, centre.y, centre.z]
    : [centre.x, centre.y, centre.z + towardPitch * 0.25];
  const rotationY = facesX ? (towardPitch > 0 ? Math.PI / 2 : -Math.PI / 2) : towardPitch > 0 ? 0 : Math.PI;

  return (
    <mesh position={position} rotation-y={rotationY}>
      <planeGeometry args={[width * 0.96, height * 0.92]} />
      <meshStandardMaterial color="#000000" emissive="#ffffff" emissiveMap={tex} emissiveIntensity={1.4} />
    </mesh>
  );
}
