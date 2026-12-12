import type { BossArtworkId, ItemArtworkId } from '../domain/phase3Types';

export function BossEmblemSvg({
  artworkId,
  className = 'h-14 w-14',
}: {
  artworkId: BossArtworkId;
  className?: string;
}) {
  switch (artworkId) {
    case 'iron_warden':
      return (
        <svg
          viewBox="0 0 64 64"
          className={className}
          fill="none"
          aria-hidden="true"
        >
          <polygon
            points="32,4 56,16 52,46 32,60 12,46 8,16"
            className="fill-sky-500/15 stroke-sky-400"
            strokeWidth="2"
          />
          <polygon
            points="32,12 46,20 44,42 32,51 20,42 18,20"
            className="fill-slate-900/90 stroke-sky-300/70"
            strokeWidth="1.6"
          />
          <path d="M23 28h18M26 36h12" className="stroke-sky-300" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="26" cy="24" r="2.2" className="fill-sky-300" />
          <circle cx="38" cy="24" r="2.2" className="fill-sky-300" />
          <path d="M32 4v8M32 51v9" className="stroke-sky-400/80" strokeWidth="1.8" />
        </svg>
      );
    case 'sandstorm_sentinel':
      return (
        <svg
          viewBox="0 0 64 64"
          className={className}
          fill="none"
          aria-hidden="true"
        >
          <polygon
            points="32,5 58,32 32,59 6,32"
            className="fill-amber-500/15 stroke-amber-400"
            strokeWidth="2"
          />
          <circle
            cx="32"
            cy="32"
            r="15"
            className="fill-slate-900/90 stroke-amber-300/80"
            strokeWidth="1.8"
          />
          <path
            d="M20 26c4-4 20-4 24 0M18 32c5-3 23-3 28 0M20 38c4 4 20 4 24 0"
            className="stroke-amber-300"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <circle cx="32" cy="32" r="3" className="fill-amber-400" />
        </svg>
      );
    case 'shadow_zephyr':
      return (
        <svg
          viewBox="0 0 64 64"
          className={className}
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M32 6L56 24L47 56H17L8 24L32 6Z"
            className="fill-violet-500/15 stroke-violet-400"
            strokeWidth="2"
          />
          <path
            d="M17 34C23 22 41 22 47 34C41 44 23 44 17 34Z"
            className="fill-slate-900/90 stroke-violet-300"
            strokeWidth="1.8"
          />
          <path
            d="M25 32L32 25L39 32L32 39L25 32Z"
            className="fill-violet-400/80"
          />
          <path
            d="M14 20L24 24M50 20L40 24"
            className="stroke-fuchsia-300"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      );
  }
}

export function ItemArtworkSvg({
  artworkId,
  className = 'h-10 w-10',
}: {
  artworkId: ItemArtworkId;
  className?: string;
}) {
  switch (artworkId) {
    case 'twin_blades':
      return (
        <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
          <rect x="4" y="4" width="40" height="40" rx="10" className="fill-sky-500/10 stroke-sky-400/40" strokeWidth="1.5" />
          <path d="M14 34L33 13L35 15L18 36L14 34Z" className="fill-sky-300/80" />
          <path d="M34 34L15 13L13 15L30 36L34 34Z" className="fill-cyan-200/70" />
        </svg>
      );
    case 'iron_greatsword':
      return (
        <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
          <rect x="4" y="4" width="40" height="40" rx="10" className="fill-violet-500/15 stroke-violet-400/50" strokeWidth="1.5" />
          <path d="M24 9L28 15V31H20V15L24 9Z" className="fill-violet-300/85" />
          <rect x="15" y="30" width="18" height="3.5" rx="1.5" className="fill-sky-300" />
          <rect x="22" y="33.5" width="4" height="6" rx="1" className="fill-slate-300" />
        </svg>
      );
    case 'shadow_mesh':
      return (
        <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
          <rect x="4" y="4" width="40" height="40" rx="10" className="fill-slate-700/35 stroke-slate-400/50" strokeWidth="1.5" />
          <path d="M24 10L36 15V26C36 33 24 38 24 38C24 38 12 33 12 26V15L24 10Z" className="fill-slate-800 stroke-slate-300" strokeWidth="1.8" />
          <path d="M24 14V34M16 22H32" className="stroke-slate-400/80" strokeWidth="1.5" />
        </svg>
      );
    case 'titan_plate':
      return (
        <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
          <rect x="4" y="4" width="40" height="40" rx="10" className="fill-violet-500/15 stroke-violet-400/50" strokeWidth="1.5" />
          <path d="M24 9L37 14V25C37 33 24 39 24 39C24 39 11 33 11 25V14L24 9Z" className="fill-emerald-500/20 stroke-emerald-300" strokeWidth="1.8" />
          <polygon points="24,16 30,24 24,32 18,24" className="fill-emerald-300/80" />
        </svg>
      );
    case 'pulse_ring':
      return (
        <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
          <rect x="4" y="4" width="40" height="40" rx="10" className="fill-sky-500/15 stroke-sky-400/50" strokeWidth="1.5" />
          <circle cx="24" cy="25" r="10" className="stroke-amber-300" strokeWidth="3.2" />
          <polygon points="24,10 28,15 24,18 20,15" className="fill-sky-300" />
        </svg>
      );
    case 'gale_amulet':
      return (
        <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
          <rect x="4" y="4" width="40" height="40" rx="10" className="fill-violet-500/15 stroke-violet-400/50" strokeWidth="1.5" />
          <polygon points="24,10 35,24 24,38 13,24" className="fill-fuchsia-400/25 stroke-fuchsia-300" strokeWidth="1.8" />
          <circle cx="24" cy="24" r="4.5" className="fill-violet-200" />
        </svg>
      );
  }
}

export function RewardChestSvg({
  kind,
  isUnlocked = false,
  className = 'h-12 w-12',
}: {
  kind: 'weekly' | 'monthly';
  isUnlocked?: boolean;
  className?: string;
}) {
  if (kind === 'weekly') {
    return (
      <svg viewBox="0 0 64 64" className={className} fill="none" aria-hidden="true">
        {/* Outer geometric frame */}
        <rect
          x="4"
          y="4"
          width="56"
          height="56"
          rx="14"
          className={
            isUnlocked
              ? 'fill-amber-500/16 stroke-amber-400/75'
              : 'fill-amber-500/10 stroke-amber-400/40'
          }
          strokeWidth="1.6"
        />
        {/* Unlock aura rays */}
        {isUnlocked && (
          <path
            d="M32 9V14M20 12L23 16M44 12L41 16"
            className="stroke-sky-300"
            strokeWidth="2"
            strokeLinecap="round"
          />
        )}
        {/* Lid */}
        <path
          d="M15 26L20 18H44L49 26V31H15V26Z"
          className="fill-slate-900/95 stroke-amber-300"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        {/* Chest body */}
        <path
          d="M16 31H48V46C48 48.2 46.2 50 44 50H20C17.8 50 16 48.2 16 46V31Z"
          className="fill-slate-950/95 stroke-amber-400/90"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        {/* Vertical reinforcement straps */}
        <path
          d="M23 18V50M41 18V50"
          className="stroke-amber-400/45"
          strokeWidth="1.6"
        />
        {/* Arcane sky-blue clasp diamond */}
        <polygon
          points="32,25 38,31.5 32,38 26,31.5"
          className={
            isUnlocked
              ? 'fill-sky-400/35 stroke-sky-300'
              : 'fill-slate-900 stroke-sky-400/80'
          }
          strokeWidth="1.8"
        />
        <circle
          cx="32"
          cy="31.5"
          r="2.4"
          className={isUnlocked ? 'fill-sky-200' : 'fill-amber-300'}
        />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 64 64" className={className} fill="none" aria-hidden="true">
      {/* Outer epic geometric frame */}
      <rect
        x="4"
        y="4"
        width="56"
        height="56"
        rx="14"
        className={
          isUnlocked
            ? 'fill-violet-500/20 stroke-violet-400/85'
            : 'fill-violet-500/12 stroke-violet-400/45'
        }
        strokeWidth="1.6"
      />
      {/* Crown energy rays when unlocked */}
      {isUnlocked && (
        <path
          d="M32 8V13M19 11L22.5 15M45 11L41.5 15"
          className="stroke-amber-300"
          strokeWidth="2"
          strokeLinecap="round"
        />
      )}
      {/* Crowned beveled lid */}
      <path
        d="M13 26L18 17L26 19L32 14L38 19L46 17L51 26V31H13V26Z"
        className="fill-slate-900/95 stroke-amber-300"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      {/* Chest body */}
      <path
        d="M15 31H49V46C49 48.2 47.2 50 45 50H19C16.8 50 15 48.2 15 46V31Z"
        className="fill-slate-950/95 stroke-violet-400"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      {/* Gold trim & corner chevrons */}
      <path
        d="M15 31H49M22 18V50M42 18V50"
        className="stroke-amber-300/60"
        strokeWidth="1.6"
      />
      {/* Epic hexagonal core lock */}
      <polygon
        points="32,24 38.5,28 38.5,35.5 32,39.5 25.5,35.5 25.5,28"
        className={
          isUnlocked
            ? 'fill-violet-400/35 stroke-amber-300'
            : 'fill-slate-900 stroke-violet-300/85'
        }
        strokeWidth="1.8"
      />
      <polygon
        points="32,28 35,31.75 32,35.5 29,31.75"
        className={isUnlocked ? 'fill-amber-200' : 'fill-violet-300'}
      />
    </svg>
  );
}
