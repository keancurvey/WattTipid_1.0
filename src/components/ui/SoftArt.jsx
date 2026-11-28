import { useId } from 'react';

// Soft 3D illustrations drawn as inline SVG: rounded forms, brand-tone gradients, a soft highlight and a ground shadow.
// Decorative only (aria-hidden); they never carry meaning or status.
const stop = (offset, token, opacity) => (
  <stop offset={offset} style={{ stopColor: `var(--${token})`, stopOpacity: opacity }} />
);

const SHAPES = {
  bolt: ({ blue, shine }) => (
    <>
      <path d="M68 12 36 62h22l-8 36 36-52H64Z" fill={blue} stroke={blue} strokeWidth="8" strokeLinejoin="round" />
      <path d="M64 24 46 52" stroke={shine} strokeWidth="6" strokeLinecap="round" fill="none" />
    </>
  ),
  meter: ({ blue, mint, shine }) => (
    <>
      <rect x="24" y="14" width="72" height="88" rx="22" fill={blue} />
      <circle cx="60" cy="48" r="26" style={{ fill: 'var(--surface)' }} />
      <path d="M60 48 74 34" style={{ stroke: 'var(--primary-600)' }} strokeWidth="6" strokeLinecap="round" fill="none" />
      <circle cx="60" cy="48" r="5" style={{ fill: 'var(--primary-600)' }} />
      <rect x="38" y="84" width="16" height="9" rx="4.5" fill={mint} />
      <rect x="66" y="84" width="16" height="9" rx="4.5" fill={mint} />
      <ellipse cx="42" cy="24" rx="14" ry="6" fill={shine} />
    </>
  ),
  plug: ({ blue, mint, shine }) => (
    <>
      <rect x="42" y="12" width="12" height="36" rx="6" fill={mint} />
      <rect x="66" y="12" width="12" height="36" rx="6" fill={mint} />
      <rect x="28" y="40" width="64" height="48" rx="16" fill={blue} />
      <path d="M60 88v14" stroke={blue} strokeWidth="10" strokeLinecap="round" fill="none" />
      <ellipse cx="46" cy="52" rx="13" ry="5" fill={shine} />
    </>
  ),
  leaf: ({ mint, shine }) => (
    <>
      <path d="M22 94C18 52 50 20 100 16c2 48-24 80-78 78Z" fill={mint} stroke={mint} strokeWidth="6" strokeLinejoin="round" />
      <path d="M26 90c22-26 40-44 64-64" style={{ stroke: 'var(--surface)' }} strokeOpacity="0.85" strokeWidth="4" strokeLinecap="round" fill="none" />
      <ellipse cx="48" cy="42" rx="14" ry="6" transform="rotate(-40 48 42)" fill={shine} />
    </>
  ),
  coin: ({ mint, shine }) => (
    <>
      <circle cx="60" cy="58" r="42" fill={mint} />
      <circle cx="60" cy="58" r="32" fill="none" style={{ stroke: 'var(--surface)' }} strokeOpacity="0.7" strokeWidth="4" />
      <path d="M50 40v36M50 42h11a10 10 0 0 1 0 20H50M42 50h34M42 57h34" style={{ stroke: 'var(--surface)' }} strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <ellipse cx="40" cy="30" rx="14" ry="6" transform="rotate(-35 40 30)" fill={shine} />
    </>
  ),
  bell: ({ blue, mint, shine }) => (
    <>
      <circle cx="60" cy="12" r="6" fill={blue} />
      <path d="M60 18C42 18 34 32 34 50v16l-12 14h76L86 66V50C86 32 78 18 60 18Z" fill={blue} stroke={blue} strokeWidth="6" strokeLinejoin="round" />
      <circle cx="60" cy="92" r="9" fill={mint} />
      <ellipse cx="48" cy="38" rx="9" ry="14" transform="rotate(12 48 38)" fill={shine} />
    </>
  ),
  chart: ({ blue, mint, shine }) => (
    <>
      <rect x="14" y="22" width="92" height="80" rx="24" style={{ fill: 'var(--primary-100)' }} />
      <rect x="30" y="58" width="16" height="30" rx="8" fill={mint} />
      <rect x="52" y="42" width="16" height="46" rx="8" fill={blue} />
      <rect x="74" y="30" width="16" height="58" rx="8" fill={blue} />
      <ellipse cx="38" cy="32" rx="14" ry="5" fill={shine} />
    </>
  ),
  shield: ({ blue, shine }) => (
    <>
      <path d="M60 12 94 26v28c0 22-15 38-34 48C41 92 26 76 26 54V26Z" fill={blue} stroke={blue} strokeWidth="6" strokeLinejoin="round" />
      <path d="m44 56 12 12 22-24" style={{ stroke: 'var(--surface)' }} strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <ellipse cx="44" cy="30" rx="12" ry="5" fill={shine} />
    </>
  ),
};

export const ART_NAMES = Object.keys(SHAPES);

export default function SoftArt({ name = 'bolt', className = '' }) {
  const uid = useId().replace(/:/g, '');
  const Shape = SHAPES[name] ?? SHAPES.bolt;
  const ids = { blue: `url(#${uid}-blue)`, mint: `url(#${uid}-mint)`, shine: `url(#${uid}-shine)` };
  return (
    <svg className={['soft-art', className].filter(Boolean).join(' ')} viewBox="0 0 120 120" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`${uid}-blue`} x1="0" y1="0" x2="1" y2="1">
          {stop(0, 'sky-400')}
          {stop(0.55, 'primary-500')}
          {stop(1, 'primary-600')}
        </linearGradient>
        <linearGradient id={`${uid}-mint`} x1="0" y1="0" x2="1" y2="1">
          {stop(0, 'mint-300')}
          {stop(1, 'teal-400')}
        </linearGradient>
        <radialGradient id={`${uid}-shadow`}>
          {stop(0, 'primary-600', 0.28)}
          {stop(1, 'primary-600', 0)}
        </radialGradient>
        <radialGradient id={`${uid}-shine`}>
          {stop(0, 'surface', 0.8)}
          {stop(1, 'surface', 0)}
        </radialGradient>
      </defs>
      <ellipse cx="60" cy="110" rx="34" ry="6" fill={`url(#${uid}-shadow)`} />
      <Shape {...ids} />
    </svg>
  );
}
