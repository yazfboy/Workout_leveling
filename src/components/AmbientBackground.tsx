import { type CSSProperties, useEffect, useRef } from 'react';
import { useReducedMotion } from 'framer-motion';
import type { AppTabId } from './SystemHeader';

interface AmbientBackgroundProps {
  activeTab: AppTabId;
}

interface TabPalette {
  orbA: string;
  orbB: string;
  orbC: string;
  scanClass: string;
  spotlightColor: string;
  moteClass: string;
}

const TAB_PALETTES: Record<'system' | 'boss' | 'inventory' | 'leaderboard', TabPalette> = {
  system: {
    orbA: 'bg-sky-500/[0.12]',
    orbB: 'bg-blue-600/[0.11]',
    orbC: 'bg-cyan-500/[0.07]',
    scanClass: 'via-sky-400/20',
    spotlightColor: 'rgba(56, 189, 248, 0.065)',
    moteClass: 'bg-sky-200',
  },
  boss: {
    orbA: 'bg-rose-600/[0.12]',
    orbB: 'bg-amber-500/[0.09]',
    orbC: 'bg-sky-500/[0.06]',
    scanClass: 'via-rose-400/20',
    spotlightColor: 'rgba(244, 63, 94, 0.055)',
    moteClass: 'bg-amber-200',
  },
  inventory: {
    orbA: 'bg-violet-500/[0.12]',
    orbB: 'bg-sky-500/[0.10]',
    orbC: 'bg-indigo-500/[0.08]',
    scanClass: 'via-violet-400/20',
    spotlightColor: 'rgba(139, 92, 246, 0.06)',
    moteClass: 'bg-violet-200',
  },
  leaderboard: {
    orbA: 'bg-amber-500/[0.10]',
    orbB: 'bg-sky-500/[0.11]',
    orbC: 'bg-blue-600/[0.08]',
    scanClass: 'via-amber-300/20',
    spotlightColor: 'rgba(245, 158, 11, 0.055)',
    moteClass: 'bg-amber-200',
  },
};

const MICRO_MOTES: {
  id: number;
  left: string;
  top: string;
  size: number;
  duration: string;
  delay: string;
  opacity: number;
  drift: string;
}[] = [
  { id: 1, left: '8%', top: '76%', size: 2, duration: '19s', delay: '0s', opacity: 0.24, drift: '10px' },
  { id: 2, left: '16%', top: '52%', size: 3, duration: '24s', delay: '-6s', opacity: 0.2, drift: '-14px' },
  { id: 3, left: '24%', top: '86%', size: 2, duration: '21s', delay: '-11s', opacity: 0.28, drift: '12px' },
  { id: 4, left: '33%', top: '64%', size: 2.5, duration: '27s', delay: '-4s', opacity: 0.18, drift: '-8px' },
  { id: 5, left: '42%', top: '90%', size: 2, duration: '18s', delay: '-9s', opacity: 0.26, drift: '16px' },
  { id: 6, left: '51%', top: '70%', size: 3, duration: '25s', delay: '-14s', opacity: 0.22, drift: '-12px' },
  { id: 7, left: '60%', top: '82%', size: 2, duration: '22s', delay: '-3s', opacity: 0.3, drift: '8px' },
  { id: 8, left: '68%', top: '58%', size: 2.5, duration: '26s', delay: '-16s', opacity: 0.19, drift: '-10px' },
  { id: 9, left: '76%', top: '88%', size: 2, duration: '20s', delay: '-7s', opacity: 0.27, drift: '14px' },
  { id: 10, left: '84%', top: '68%', size: 3, duration: '28s', delay: '-12s', opacity: 0.21, drift: '-15px' },
  { id: 11, left: '91%', top: '79%', size: 2, duration: '23s', delay: '-5s', opacity: 0.25, drift: '-9px' },
  { id: 12, left: '29%', top: '44%', size: 2, duration: '29s', delay: '-19s', opacity: 0.17, drift: '11px' },
  { id: 13, left: '72%', top: '42%', size: 2, duration: '24s', delay: '-10s', opacity: 0.2, drift: '-11px' },
];

function getPaletteKey(
  activeTab: AppTabId,
): 'system' | 'boss' | 'inventory' | 'leaderboard' {
  if (activeTab === 'boss') return 'boss';
  if (activeTab === 'inventory') return 'inventory';
  if (activeTab === 'leaderboard') return 'leaderboard';
  return 'system';
}

export function AmbientBackground({ activeTab }: AmbientBackgroundProps) {
  const shouldReduceMotion = useReducedMotion();
  const spotlightRef = useRef<HTMLDivElement | null>(null);
  const palette = TAB_PALETTES[getPaletteKey(activeTab)];

  useEffect(() => {
    if (shouldReduceMotion || typeof window === 'undefined') {
      return;
    }

    const isFinePointer = window.matchMedia?.('(pointer: fine)').matches;
    const isReducedMedia = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!isFinePointer || isReducedMedia) {
      return;
    }

    let rafId = 0;
    let nextX = 0;
    let nextY = 0;
    let dirty = false;

    const commitFrame = () => {
      rafId = 0;
      if (!dirty || !spotlightRef.current) return;
      dirty = false;
      spotlightRef.current.style.setProperty('--spot-x', `${nextX}px`);
      spotlightRef.current.style.setProperty('--spot-y', `${nextY}px`);
      spotlightRef.current.style.opacity = '1';
    };

    const handlePointerMove = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      nextX = event.clientX;
      nextY = event.clientY;
      dirty = true;
      if (!rafId) {
        rafId = window.requestAnimationFrame(commitFrame);
      }
    };

    const handlePointerLeave = () => {
      if (spotlightRef.current) {
        spotlightRef.current.style.opacity = '0';
      }
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    document.documentElement.addEventListener('pointerleave', handlePointerLeave);

    return () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
      }
      window.removeEventListener('pointermove', handlePointerMove);
      document.documentElement.removeEventListener('pointerleave', handlePointerLeave);
    };
  }, [shouldReduceMotion]);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden select-none"
    >
      {/* Layer 1: Deep obsidian vertical base gradient */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, #04070f 0%, #070d1c 48%, #050811 100%)',
        }}
      />

      {/* Layer 2: Contextual diffused aurora orbs */}
      <div
        className={`ambient-orb-a absolute -top-32 -left-24 h-[34rem] w-[34rem] rounded-full blur-[110px] transition-colors duration-700 ${palette.orbA}`}
      />
      <div
        className={`ambient-orb-b absolute top-[18%] -right-28 h-[32rem] w-[32rem] rounded-full blur-[115px] transition-colors duration-700 ${palette.orbB}`}
      />
      <div
        className={`ambient-orb-c absolute -bottom-36 left-[28%] h-[28rem] w-[28rem] rounded-full blur-[115px] transition-colors duration-700 ${palette.orbC}`}
      />

      {/* Layer 3: Scientific coordinate grid + radial vignette mask */}
      <div className="ambient-grid-layer absolute inset-0" />

      {/* Layer 4: Ambient telemetry scan line */}
      {!shouldReduceMotion && (
        <div
          className={`ambient-scan-line absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent ${palette.scanClass} to-transparent`}
        />
      )}

      {/* Layer 5: Desktop fine-pointer interactive spotlight (0 React re-renders) */}
      {!shouldReduceMotion && (
        <div
          ref={spotlightRef}
          className="absolute inset-0 opacity-0 transition-opacity duration-500"
          style={{
            background: `radial-gradient(420px circle at var(--spot-x, 50%) var(--spot-y, 20%), ${palette.spotlightColor}, transparent 72%)`,
          }}
        />
      )}

      {/* Layer 6: Subtle floating micro-motes */}
      {!shouldReduceMotion && (
        <div className="absolute inset-0">
          {MICRO_MOTES.map((mote) => (
            <span
              key={mote.id}
              className={`ambient-mote absolute rounded-full transition-colors duration-700 ${palette.moteClass}`}
              style={
                {
                  left: mote.left,
                  top: mote.top,
                  width: `${mote.size}px`,
                  height: `${mote.size}px`,
                  '--mote-dur': mote.duration,
                  '--mote-delay': mote.delay,
                  '--mote-opacity': mote.opacity,
                  '--mote-drift': mote.drift,
                } as CSSProperties
              }
            />
          ))}
        </div>
      )}
    </div>
  );
}
