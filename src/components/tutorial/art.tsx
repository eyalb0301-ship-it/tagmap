/** One small animated scene per lesson, drawn in the same symbols the live map uses. */
import { motion, useReducedMotion } from 'framer-motion';
import type { ReactNode } from 'react';
import { LAND } from '../globe/land';

const RED = 'var(--seeker-red)';
const CYAN = 'var(--hider-cyan)';
const AMBER = 'var(--mission-amber)';
const PURPLE = 'var(--powerup-purple)';

const Dot = ({ x, y, c, r = 9 }: { x: number; y: number; c: string; r?: number }) => (
  <g transform={`translate(${x} ${y})`}><circle r={r + 7} fill={c} opacity=".22" /><circle r={r} fill={c} stroke="#fff" strokeWidth="2.5" /></g>
);
const Foot = ({ x, y, a = 0 }: { x: number; y: number; a?: number }) => (
  <g transform={`translate(${x} ${y}) rotate(${a})`} fill="#000" stroke="#fff" strokeWidth="1.2"><ellipse cx="-4" cy="2" rx="2.8" ry="5.2" /><ellipse cx="4" cy="-4" rx="2.8" ry="5.2" /></g>
);
const Boundary = ({ r = 88 }: { r?: number }) => <circle cx="160" cy="110" r={r} fill="none" stroke={CYAN} strokeWidth="2.5" strokeDasharray="8 7" />;

function Loop({ children, animate, d = 3.2 }: { children: ReactNode; animate: Record<string, number[]>; d?: number }) {
  const still = useReducedMotion();
  return <motion.g animate={still ? undefined : animate} transition={{ duration: d, repeat: Infinity, ease: 'easeInOut' }}>{children}</motion.g>;
}

const Lines = () => (
  <g fill="none" stroke="#fff" opacity=".07" strokeWidth="1.4">
    <path d="M-10 52C60 20 120 74 190 40s110-30 150 6" /><path d="M-10 92C70 62 110 118 200 82s90-20 140 8" /><path d="M-10 146C50 118 130 176 210 138s80-16 130 10" /><path d="M-10 192c80-30 130 20 200-8s90-10 140 6" />
  </g>
);

const SCENES: ReactNode[] = [
  // Scatter, then hunt
  <g key="1"><Boundary /><Loop animate={{ x: [0, -34, -34, 0], y: [0, -28, -28, 0] }}><Dot x={150} y={104} c={CYAN} /></Loop><Loop animate={{ x: [0, 40, 40, 0], y: [0, 22, 22, 0] }}><Dot x={168} y={110} c={CYAN} /></Loop><Loop animate={{ x: [0, 0, 30, 0], y: [0, 0, -40, 0] }}><Dot x={150} y={178} c={RED} /></Loop></g>,
  // Hider's map: self, boundary, mission, drop. No seekers.
  <g key="2"><Boundary /><Dot x={150} y={118} c={CYAN} r={11} /><circle cx="206" cy="82" r="20" fill={AMBER} fillOpacity=".2" stroke={AMBER} strokeWidth="2.5" /><rect x="-8" y="-8" width="16" height="16" rx="3" transform="translate(112 72) rotate(45)" fill={PURPLE} stroke="#fff" strokeWidth="2" /></g>,
  // Seeker's map: teammates and clues
  <g key="3"><Boundary /><Dot x={134} y={150} c={RED} r={11} /><Dot x={196} y={146} c={RED} /><circle cx="172" cy="78" r="34" fill={RED} fillOpacity=".18" stroke={RED} strokeWidth="2.5" /><Foot x={104} y={98} a={40} /><Foot x={118} y={84} a={48} /></g>,
  // The hider is off-centre and walks out while the circle stays
  <g key="4"><circle cx="160" cy="110" r="64" fill={RED} fillOpacity=".18" stroke={RED} strokeWidth="3" /><Loop animate={{ opacity: [0.7, 0, 0.7] }} d={2}><circle cx="160" cy="110" r="76" fill="none" stroke={RED} strokeWidth="2" /></Loop><Loop animate={{ x: [0, 0, 78, 78], y: [0, 0, 24, 24] }} d={4.5}><Dot x={190} y={84} c={CYAN} /></Loop></g>,
  // Freeze radius around a seeker
  <g key="5"><circle cx="126" cy="116" r="70" fill="#bfefff" fillOpacity=".14" stroke="#bfefff" strokeWidth="2.5" strokeDasharray="4 6" /><Dot x={126} y={116} c={RED} r={11} /><Dot x={170} y={90} c={CYAN} /><circle cx="170" cy="90" r="19" fill="none" stroke="#e6faff" strokeWidth="4" /><Loop animate={{ x: [0, 26, 0] }}><Dot x={240} y={136} c={CYAN} /></Loop></g>,
  // Prints and the stamina bar
  <g key="6">{[0, 1, 2, 3, 4, 5].map((i) => <Loop key={i} animate={{ opacity: [0, 1, 1, 0.2] }} d={3.4}><Foot x={66 + i * 26} y={118 - Math.sin(i / 1.6) * 24} a={78} /></Loop>)}<Dot x={236} y={118} c={CYAN} r={11} /><rect x="90" y="174" width="140" height="11" rx="5.5" fill="#fff" fillOpacity=".14" /><rect x="90" y="174" width="44" height="11" rx="5.5" fill="var(--warning-orange)" /></g>,
  // Mission ring filling
  <g key="7"><circle cx="160" cy="104" r="50" fill={AMBER} fillOpacity=".16" stroke={AMBER} strokeWidth="3" /><MissionArc /><Dot x={160} y={104} c={CYAN} r={11} /></g>,
  // Drops
  <g key="8">{[[96, 92, 1], [160, 126, 1.5], [226, 84, 1]].map(([x, y, s]) => <g key={x} transform={`translate(${x} ${y})`}><Loop animate={{ scale: [1, 1.14, 1] }} d={2.2}><g transform={`scale(${s})`}><circle r="22" fill={PURPLE} opacity=".25" /><rect x="-10" y="-10" width="20" height="20" rx="4" transform="rotate(45)" fill={PURPLE} stroke="#fff" strokeWidth="2.2" /></g></Loop></g>)}</g>,
  // Steps: the Earth with its ring, and prints that go round it
  <g key="steps"><g transform="translate(85 35) scale(1.5)"><circle cx="50" cy="50" r="38" fill="#0d3263" /><path d={LAND} transform="translate(12 12) scale(.076)" fill="#25a9cf" fillRule="evenodd" /><circle cx="50" cy="50" r="45" fill="none" stroke="#fff" strokeOpacity=".14" strokeWidth="5" /><circle cx="50" cy="50" r="45" fill="none" stroke={CYAN} strokeWidth="5" strokeLinecap="round" pathLength={1} strokeDasharray=".3 1" transform="rotate(-90 50 50)" /></g><Foot x={262} y={150} a={-20} /><Foot x={252} y={176} a={-32} /><Foot x={58} y={70} a={200} /><Foot x={68} y={46} a={214} /></g>,
  // Safety: hatched zone, a route walking round it
  <g key="safety"><defs><pattern id="hz" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)"><path d="M0 0H9" stroke={RED} strokeWidth="5" /></pattern></defs><rect x="122" y="66" width="76" height="68" rx="12" fill="url(#hz)" fillOpacity=".75" stroke={RED} strokeWidth="2.5" /><path d="M70 150C96 176 216 180 238 128S226 46 252 40" fill="none" stroke={CYAN} strokeWidth="3" strokeDasharray="2 9" strokeLinecap="round" /><Dot x={70} y={150} c={CYAN} /></g>,
];

function MissionArc() {
  const still = useReducedMotion();
  return <motion.circle cx="160" cy="104" r="62" fill="none" stroke={AMBER} strokeWidth="7" strokeLinecap="round" transform="rotate(-90 160 104)" initial={{ pathLength: 0.7 }} animate={still ? undefined : { pathLength: [0, 1] }} transition={{ duration: 4, repeat: Infinity, ease: 'linear' }} />;
}

export const Scene = ({ step }: { step: number }) => (
  <svg viewBox="0 0 320 220" aria-hidden className="size-full"><Lines />{SCENES[step]}</svg>
);
