import { useEffect, useRef } from 'react';
import { startParallax } from './parallax';

const STARS: [number, number, number][] = [
  [6, 12, 1], [13, 31, 1.4], [21, 8, 1], [27, 22, 1.6], [34, 14, 1], [41, 27, 1], [47, 7, 1.4], [53, 19, 1], [59, 33, 1], [64, 10, 1.6],
  [71, 24, 1], [77, 6, 1], [83, 17, 1.4], [88, 30, 1], [93, 11, 1], [97, 23, 1.6],
];

const Ridge = ({ name, speed, d }: { name: string; speed: number; d: string }) => (
  <div className={`lapis ${name}`} data-laju={speed}><svg viewBox="0 0 1000 200" preserveAspectRatio="none"><path d={d} /></svg></div>
);

export function Latar() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => startParallax(ref.current!), []);
  return (
    <div className="latar" ref={ref} aria-hidden="true">
      <div className="lapis langit" data-laju="0.2">
        {STARS.map(([x, y, r]) => <i key={x} style={{ left: `${x}%`, top: `${y}%`, width: r * 2, height: r * 2 }} />)}
        <b />
      </div>
      <Ridge name="gunung-jauh" speed={0.35} d="M0 120 L170 30 L330 130 L520 8 L700 118 L850 52 L1000 128 V200 H0Z" />
      <Ridge name="gunung" speed={0.5} d="M0 92 L210 28 L420 122 L640 20 L820 104 L1000 36 V200 H0Z" />
      <Ridge name="bukit" speed={0.65} d="M0 60 C180 10 330 20 500 62 S830 120 1000 48 V200 H0Z" />
      <Ridge name="depan" speed={0.8} d="M0 70 C200 10 380 18 560 62 S860 92 1000 40 V200 H0Z" />
    </div>
  );
}
