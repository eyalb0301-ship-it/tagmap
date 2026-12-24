import { useId } from 'react';
import { LAND } from './land';

const R = 45.5;

/** The Earth inside a progress ring. A still picture: nothing here runs, listens or loads. */
export function Globe({ part, label, valueText, className = '' }: { part: number; label: string; valueText: string; className?: string }) {
  const id = useId();
  const p = Number.isFinite(part) ? Math.min(1, Math.max(0, part)) : 0;
  const angle = p * 2 * Math.PI;
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p * 100)} aria-valuetext={valueText} className={`relative aspect-square shrink-0 ${className}`}>
      <div aria-hidden className="absolute inset-[12%] rounded-full shadow-[0_0_1.75rem_rgba(0,150,255,.38)]" />
      <svg aria-hidden viewBox="0 0 100 100" className="absolute inset-0 size-full">
        <defs>
          <linearGradient id={`${id}r`} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#8ff0ff" /><stop offset="1" stopColor="#00a8ff" /></linearGradient>
          <radialGradient id={`${id}s`} cx=".33" cy=".3" r=".75"><stop stopColor="#1d5f9e" /><stop offset=".55" stopColor="#0d3263" /><stop offset="1" stopColor="#061730" /></radialGradient>
          <radialGradient id={`${id}l`} gradientUnits="userSpaceOnUse" cx="330" cy="300" r="720"><stop stopColor="#7fe9ff" /><stop offset=".5" stopColor="#25a9cf" /><stop offset="1" stopColor="#0c4c74" /></radialGradient>
          <radialGradient id={`${id}n`} cx=".4" cy=".38" r=".66"><stop offset=".45" stopColor="#030812" stopOpacity="0" /><stop offset="1" stopColor="#030812" stopOpacity=".7" /></radialGradient>
          <radialGradient id={`${id}a`}><stop offset=".84" stopColor="#5acdff" stopOpacity="0" /><stop offset="1" stopColor="#5acdff" stopOpacity=".5" /></radialGradient>
        </defs>
        <circle cx="50" cy="50" r="38" fill={`url(#${id}s)`} />
        <path d={LAND} transform="translate(12 12) scale(.076)" fill={`url(#${id}l)`} fillRule="evenodd" />
        <circle cx="50" cy="50" r="38" fill={`url(#${id}n)`} />
        <circle cx="50" cy="50" r="38" fill={`url(#${id}a)`} />
        <circle cx="50" cy="50" r={R} fill="none" stroke="rgba(255,255,255,.13)" strokeWidth="3.5" />
        {p > 0 && <circle cx="50" cy="50" r={R} fill="none" stroke={`url(#${id}r)`} strokeWidth="3.5" strokeLinecap="round" pathLength={1} strokeDasharray="1 2" strokeDashoffset={1 - p} transform="rotate(-90 50 50)" />}
        {/* Where you are now. Visible from the first step, long before the arc is. */}
        <circle cx={50 + R * Math.sin(angle)} cy={50 - R * Math.cos(angle)} r="3.6" fill="#fff" stroke="#00d4ff" strokeWidth="1.6" />
      </svg>
    </div>
  );
}
