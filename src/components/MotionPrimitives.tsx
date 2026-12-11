import { type ReactNode, useEffect, useState } from 'react';
import {
  AnimatePresence,
  motion,
  useReducedMotion,
  useSpring,
  type Variants,
} from 'framer-motion';

export const SPRING_SNAPPY = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 32,
  mass: 0.8,
};

export const SPRING_SMOOTH = {
  type: 'spring' as const,
  stiffness: 280,
  damping: 28,
  mass: 0.9,
};

export const EASE_OUT_EXPO = [0.16, 1, 0.3, 1] as const;

interface PageSectionProps {
  children: ReactNode;
  className?: string;
}

export function PageSection({ children, className = '' }: PageSectionProps) {
  const shouldReduceMotion = useReducedMotion();

  return (
    <motion.section
      initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.24, ease: EASE_OUT_EXPO }}
      className={className}
    >
      {children}
    </motion.section>
  );
}

const staggerContainerVariants: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.045,
      delayChildren: 0.02,
    },
  },
};

const staggerItemVariants: Variants = {
  hidden: { opacity: 0, y: 10 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.24, ease: EASE_OUT_EXPO },
  },
};

interface StaggerListProps {
  children: ReactNode;
  className?: string;
  'data-testid'?: string;
}

export function StaggerList({
  children,
  className = '',
  'data-testid': dataTestId,
}: StaggerListProps) {
  const shouldReduceMotion = useReducedMotion();

  if (shouldReduceMotion) {
    return (
      <div className={className} data-testid={dataTestId}>
        {children}
      </div>
    );
  }

  return (
    <motion.div
      variants={staggerContainerVariants}
      initial="hidden"
      animate="visible"
      className={className}
      data-testid={dataTestId}
    >
      {children}
    </motion.div>
  );
}

interface StaggerItemProps {
  children: ReactNode;
  className?: string;
  'data-testid'?: string;
}

export function StaggerItem({
  children,
  className = '',
  'data-testid': dataTestId,
}: StaggerItemProps) {
  const shouldReduceMotion = useReducedMotion();

  if (shouldReduceMotion) {
    return (
      <div className={className} data-testid={dataTestId}>
        {children}
      </div>
    );
  }

  return (
    <motion.div variants={staggerItemVariants} className={className} data-testid={dataTestId}>
      {children}
    </motion.div>
  );
}

interface AnimatedNumberProps {
  value: number;
  className?: string;
  'data-testid'?: string;
  prefix?: string;
  suffix?: string;
}

export function AnimatedNumber({
  value,
  className = '',
  'data-testid': dataTestId,
  prefix = '',
  suffix = '',
}: AnimatedNumberProps) {
  const shouldReduceMotion = useReducedMotion();
  const target = Math.round(value);
  const spring = useSpring(target, { stiffness: 340, damping: 32, mass: 0.6 });
  const [displayValue, setDisplayValue] = useState<number>(target);

  useEffect(() => {
    if (shouldReduceMotion) {
      spring.jump(target);
      setDisplayValue(target);
      return;
    }

    const unsubscribeChange = spring.on('change', (latest) => {
      if (Math.abs(latest - target) < 0.4) {
        setDisplayValue(target);
      } else {
        setDisplayValue(Math.round(latest));
      }
    });
    const unsubscribeComplete = spring.on('animationComplete', () => {
      setDisplayValue(target);
    });

    spring.set(target);
    if (Math.abs(spring.get() - target) < 0.4) {
      setDisplayValue(target);
    }

    return () => {
      unsubscribeChange();
      unsubscribeComplete();
    };
  }, [spring, target, shouldReduceMotion]);

  const shown = shouldReduceMotion ? target : displayValue;

  return (
    <span data-testid={dataTestId} className={`tabular-nums ${className}`.trim()}>
      {prefix}
      {shown}
      {suffix}
    </span>
  );
}

interface CollapsiblePanelProps {
  isOpen: boolean;
  children: ReactNode;
  className?: string;
}

export function CollapsiblePanel({ isOpen, children, className = '' }: CollapsiblePanelProps) {
  const shouldReduceMotion = useReducedMotion();

  return (
    <AnimatePresence initial={false}>
      {isOpen && (
        <motion.div
          key="collapsible-content"
          initial={shouldReduceMotion ? { opacity: 1, height: 'auto' } : { opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          exit={shouldReduceMotion ? { opacity: 0, height: 0 } : { opacity: 0, height: 0 }}
          transition={
            shouldReduceMotion
              ? { duration: 0 }
              : { duration: 0.24, ease: EASE_OUT_EXPO }
          }
          className={`overflow-hidden ${className}`.trim()}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

interface StatVector {
  str: number;
  vit: number;
  end: number;
  agi: number;
}

interface StatRadarChartProps {
  base: StatVector;
  effective?: StatVector;
  showEffectiveOverlay?: boolean;
  className?: string;
}

const RADAR_CX = 152;
const RADAR_CY = 130;
const RADAR_RADIUS = 74;
const RADAR_LEVELS = [25, 50, 75, 100] as const;

function buildRadarPolygon(stats: StatVector, maxVisual = 108): string {
  const scale = (val: number) => (Math.max(0, Math.min(val, maxVisual)) / 100) * RADAR_RADIUS;
  const topY = RADAR_CY - scale(stats.str);
  const rightX = RADAR_CX + scale(stats.vit);
  const bottomY = RADAR_CY + scale(stats.end);
  const leftX = RADAR_CX - scale(stats.agi);
  return `${RADAR_CX},${topY.toFixed(1)} ${rightX.toFixed(1)},${RADAR_CY} ${RADAR_CX},${bottomY.toFixed(1)} ${leftX.toFixed(1)},${RADAR_CY}`;
}

function getVertexCoords(stats: StatVector, maxVisual = 108) {
  const scale = (val: number) => (Math.max(0, Math.min(val, maxVisual)) / 100) * RADAR_RADIUS;
  return [
    { key: 'str', cx: RADAR_CX, cy: RADAR_CY - scale(stats.str) },
    { key: 'vit', cx: RADAR_CX + scale(stats.vit), cy: RADAR_CY },
    { key: 'end', cx: RADAR_CX, cy: RADAR_CY + scale(stats.end) },
    { key: 'agi', cx: RADAR_CX - scale(stats.agi), cy: RADAR_CY },
  ];
}

export function StatRadarChart({
  base,
  effective,
  showEffectiveOverlay = false,
  className = '',
}: StatRadarChartProps) {
  const shouldReduceMotion = useReducedMotion();
  const centerPoints = `${RADAR_CX},${RADAR_CY} ${RADAR_CX},${RADAR_CY} ${RADAR_CX},${RADAR_CY} ${RADAR_CX},${RADAR_CY}`;
  const basePoints = buildRadarPolygon(base, 100);
  const baseVertices = getVertexCoords(base, 100);
  const hasOverlay = Boolean(showEffectiveOverlay && effective);
  const effectivePoints = hasOverlay && effective ? buildRadarPolygon(effective, 108) : '';
  const effectiveVertices = hasOverlay && effective ? getVertexCoords(effective, 108) : [];

  const strDelta = hasOverlay && effective ? effective.str - base.str : 0;
  const vitDelta = hasOverlay && effective ? effective.vit - base.vit : 0;
  const endDelta = hasOverlay && effective ? effective.end - base.end : 0;
  const agiDelta = hasOverlay && effective ? effective.agi - base.agi : 0;

  const ariaSummary = hasOverlay && effective
    ? `Biểu đồ radar 4 chỉ số: STR gốc ${base.str} (hiệu lực ${effective.str}), VIT gốc ${base.vit} (hiệu lực ${effective.vit}), END gốc ${base.end} (hiệu lực ${effective.end}), AGI gốc ${base.agi} (hiệu lực ${effective.agi}).`
    : `Biểu đồ radar 4 chỉ số: STR ${base.str}, VIT ${base.vit}, END ${base.end}, AGI ${base.agi}.`;

  return (
    <div className={`flex flex-col items-center justify-center ${className}`.trim()}>
      <svg
        viewBox="0 0 304 260"
        role="img"
        aria-label={ariaSummary}
        className="h-auto w-full max-w-[296px]"
      >
        <defs>
          <radialGradient id="radar-base-fill" cx="50%" cy="50%" r="55%">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.30" />
            <stop offset="100%" stopColor="#0284c7" stopOpacity="0.08" />
          </radialGradient>
          <radialGradient id="radar-effective-fill" cx="50%" cy="50%" r="55%">
            <stop offset="0%" stopColor="#a78bfa" stopOpacity="0.24" />
            <stop offset="100%" stopColor="#7c3aed" stopOpacity="0.06" />
          </radialGradient>
        </defs>

        {/* Concentric diamond rings (25 / 50 / 75 / 100) */}
        {RADAR_LEVELS.map((level) => {
          const r = (level / 100) * RADAR_RADIUS;
          const ringPoints = `${RADAR_CX},${RADAR_CY - r} ${RADAR_CX + r},${RADAR_CY} ${RADAR_CX},${RADAR_CY + r} ${RADAR_CX - r},${RADAR_CY}`;
          return (
            <polygon
              key={level}
              points={ringPoints}
              fill="none"
              stroke={level === 100 ? 'rgba(148, 163, 184, 0.24)' : 'rgba(148, 163, 184, 0.13)'}
              strokeWidth={level === 100 ? '1.15' : '1'}
              strokeDasharray={level === 50 ? '2 3' : undefined}
            />
          );
        })}

        {/* Primary crosshairs */}
        <line
          x1={RADAR_CX}
          y1={RADAR_CY - RADAR_RADIUS}
          x2={RADAR_CX}
          y2={RADAR_CY + RADAR_RADIUS}
          stroke="rgba(148, 163, 184, 0.18)"
          strokeWidth="1"
        />
        <line
          x1={RADAR_CX - RADAR_RADIUS}
          y1={RADAR_CY}
          x2={RADAR_CX + RADAR_RADIUS}
          y2={RADAR_CY}
          stroke="rgba(148, 163, 184, 0.18)"
          strokeWidth="1"
        />

        {/* Subtle numeric ticks along vertical top axis */}
        {[25, 50, 75, 100].map((tick) => {
          const y = RADAR_CY - (tick / 100) * RADAR_RADIUS;
          return (
            <text
              key={tick}
              x={RADAR_CX + 5}
              y={y + 3}
              className="fill-slate-400 text-[9px] tabular-nums"
            >
              {tick}
            </text>
          );
        })}

        {/* Effective stats overlay polygon (when equipment active) */}
        {hasOverlay && effectivePoints && (
          <motion.polygon
            initial={shouldReduceMotion ? false : { points: centerPoints, opacity: 0 }}
            animate={{ points: effectivePoints, opacity: 1 }}
            transition={
              shouldReduceMotion
                ? { duration: 0 }
                : { duration: 0.45, ease: EASE_OUT_EXPO }
            }
            points={effectivePoints}
            fill="url(#radar-effective-fill)"
            stroke="#a78bfa"
            strokeWidth="1.6"
            strokeDasharray="4 3"
            strokeLinejoin="round"
          />
        )}

        {/* Base stats polygon */}
        <motion.polygon
          initial={shouldReduceMotion ? false : { points: centerPoints, opacity: 0 }}
          animate={{ points: basePoints, opacity: 1 }}
          transition={
            shouldReduceMotion
              ? { duration: 0 }
              : { duration: 0.4, ease: EASE_OUT_EXPO }
          }
          points={basePoints}
          fill="url(#radar-base-fill)"
          stroke="#38bdf8"
          strokeWidth="2"
          strokeLinejoin="round"
        />

        {/* Effective vertex markers */}
        {hasOverlay &&
          effectiveVertices.map((pt) => (
            <circle
              key={`eff-${pt.key}`}
              cx={pt.cx}
              cy={pt.cy}
              r="2.8"
              className="fill-violet-300 stroke-[#050811]"
              strokeWidth="1"
            />
          ))}

        {/* Base vertex markers */}
        {baseVertices.map((pt) => (
          <circle
            key={`base-${pt.key}`}
            cx={pt.cx}
            cy={pt.cy}
            r="3.2"
            className="fill-sky-300 stroke-[#050811]"
            strokeWidth="1.2"
          />
        ))}

        {/* Axis Labels */}
        {/* STR (Top) */}
        <g transform={`translate(${RADAR_CX}, 24)`}>
          <text textAnchor="middle" className="font-display fill-sky-300 text-[13px] font-bold tracking-wider">
            STR
          </text>
          <text
            y="14"
            textAnchor="middle"
            className="fill-slate-100 text-[11px] font-semibold tabular-nums"
          >
            {base.str}
            {strDelta > 0 && <tspan className="fill-violet-300"> (+{strDelta})</tspan>}
          </text>
        </g>

        {/* VIT (Right) */}
        <g transform={`translate(${RADAR_CX + RADAR_RADIUS + 14}, ${RADAR_CY - 2})`}>
          <text textAnchor="start" className="font-display fill-emerald-300 text-[13px] font-bold tracking-wider">
            VIT
          </text>
          <text
            y="14"
            textAnchor="start"
            className="fill-slate-100 text-[11px] font-semibold tabular-nums"
          >
            {base.vit}
            {vitDelta > 0 && <tspan className="fill-violet-300"> (+{vitDelta})</tspan>}
          </text>
        </g>

        {/* END (Bottom) */}
        <g transform={`translate(${RADAR_CX}, ${RADAR_CY + RADAR_RADIUS + 24})`}>
          <text textAnchor="middle" className="font-display fill-amber-300 text-[13px] font-bold tracking-wider">
            END
          </text>
          <text
            y="14"
            textAnchor="middle"
            className="fill-slate-100 text-[11px] font-semibold tabular-nums"
          >
            {base.end}
            {endDelta > 0 && <tspan className="fill-violet-300"> (+{endDelta})</tspan>}
          </text>
        </g>

        {/* AGI (Left) */}
        <g transform={`translate(${RADAR_CX - RADAR_RADIUS - 14}, ${RADAR_CY - 2})`}>
          <text textAnchor="end" className="font-display fill-violet-300 text-[13px] font-bold tracking-wider">
            AGI
          </text>
          <text
            y="14"
            textAnchor="end"
            className="fill-slate-100 text-[11px] font-semibold tabular-nums"
          >
            {base.agi}
            {agiDelta > 0 && <tspan className="fill-violet-300"> (+{agiDelta})</tspan>}
          </text>
        </g>
      </svg>

      {/* Compact legend */}
      <div className="mt-1 flex flex-wrap items-center justify-center gap-4 text-[11px] text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-sky-400" aria-hidden="true" />
          Chỉ số gốc
        </span>
        {hasOverlay && (
          <span className="inline-flex items-center gap-1.5 text-violet-200">
            <span className="h-2 w-2 rounded-full border border-violet-300 bg-violet-400/40" aria-hidden="true" />
            Hiệu lực (có trang bị)
          </span>
        )}
      </div>
    </div>
  );
}
