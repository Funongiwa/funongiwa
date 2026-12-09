import type { SVGProps } from 'react';

export interface LogoProps extends SVGProps<SVGSVGElement> {
  size?: number;
}

/**
 * Official FunOnGiwa three-tile symbol (Section 12.5).
 * Minimum size 16px; never stretch, recolour, or add glow.
 */
export function Logo({ size = 28, className = '', ...props }: LogoProps) {
  const safeSize = Math.max(16, size);
  const width = Math.round((safeSize * 112) / 120);
  return (
    <svg
      viewBox="0 0 112 120"
      width={width}
      height={safeSize}
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="FunOnGiwa"
      className={className}
      {...props}
    >
      {/* Tall right tile: Sun #FFD54A with Ink #0E1424 outline and face */}
      <path
        d="M66 114V28a20 20 0 0 1 40 0v86H66Z"
        fill="#FFD54A"
        stroke="#0E1424"
        strokeWidth="4.5"
        strokeLinejoin="round"
      />
      {/* Middle tile: Tile Coral #FF6A55 */}
      <path
        d="M36 114V56a20 20 0 0 1 40 0v58H36Z"
        fill="#FF6A55"
        stroke="#0E1424"
        strokeWidth="4.5"
        strokeLinejoin="round"
      />
      {/* Short left tile: Celadon #7ED6BE */}
      <path
        d="M6 114V82a20 20 0 0 1 40 0v32H6Z"
        fill="#7ED6BE"
        stroke="#0E1424"
        strokeWidth="4.5"
        strokeLinejoin="round"
      />
      {/* Joyful smiley face on Sun arch */}
      <circle cx="79" cy="29" r="3" fill="#0E1424" />
      <circle cx="93" cy="29" r="3" fill="#0E1424" />
      <path
        d="M78 39q8 8.5 16 0"
        fill="none"
        stroke="#0E1424"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function Wordmark({ className = '' }: { className?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-2 font-display text-[21px] leading-none tracking-[-0.03em] text-text ${className}`}
    >
      <Logo size={26} />
      <span>
        <span className="font-bold">Fun</span>
        <span className="font-medium opacity-80">On</span>
        <span className="font-bold">Giwa</span>
      </span>
    </span>
  );
}
