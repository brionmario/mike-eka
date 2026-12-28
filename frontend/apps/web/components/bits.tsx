import { useId } from 'react';

// The mic heads are drawn in the page, not loaded as pictures: a new colour shows
// at once, even if the connection has gone. Each is [head, shade, collar, face, teeth].
const HEADS = {
  pink: ['#FF3D7F', '#D91F62', '#FFF6E3', '#2B1038', '#FFF6E3'],
  lagoon: ['#12B5A5', '#0A8478', '#FFF6E3', '#2B1038', '#FFF6E3'],
  grape: ['#6B2FA0', '#4B1C78', '#FFF6E3', '#FFF6E3', '#FFF6E3'],
  turmeric: ['#FFC22E', '#D9950F', '#FFF6E3', '#2B1038', '#FFF6E3'],
  coconut: ['#FFF6E3', '#E3B96A', '#FF3D7F', '#2B1038', '#FFF6E3'],
};
const MESH = Array.from({ length: 15 }, (_, i) => i * 34 - 360).map((x) => `M${x} -120l240 240M${x} 120l240 -240`).join('');

export type HeadColour = keyof typeof HEADS;

export function Head({ c }: { c: HeadColour }) {
  const [head, shade, collar, face, teeth] = HEADS[c];
  const id = useId();
  return (
    <svg aria-hidden="true" className="hd" viewBox="-126 -122 252 250">
      <clipPath id={`${id}head`}><path d="M0 -112C70 -112 112 -66 112 -6C112 48 84 88 52 100H-52C-84 88 -112 48 -112 -6C-112 -66 -70 -112 0 -112Z" /></clipPath>
      <clipPath id={`${id}mouth`}><path d="M-46 0H46Q50 0 50 5C50 42 28 64 0 64S-50 42 -50 5Q-50 0 -46 0Z" /></clipPath>
      <g clipPath={`url(#${id}head)`}>
        <rect x="-120" y="-120" width="240" height="230" fill={head} />
        <path d={MESH} stroke={shade} strokeWidth="5" opacity=".42" />
        <path d="M112 -60C112 40 60 92 -60 104H120Z" fill={shade} opacity=".45" />
      </g>
      <rect x="-72" y="84" width="144" height="32" rx="16" fill={collar} />
      <path d="M-66 -26Q-46 -54 -26 -26M26 -26Q46 -54 66 -26" fill="none" stroke={face} strokeWidth="13" strokeLinecap="round" />
      <g clipPath={`url(#${id}mouth)`}>
        <rect x="-60" y="-5" width="120" height="80" fill={face} />
        <rect x="-34" y="-8" width="68" height="20" rx="6" fill={teeth} />
        <ellipse cx="4" cy="62" rx="32" ry="22" fill={shade} />
      </g>
    </svg>
  );
}

export const Icon = ({ size, box, path, cls }: { size: number; box: number; path: string; cls?: string }) => (
  <svg aria-hidden="true" className={cls} width={size} height={size} viewBox={`0 0 ${box} ${box}`}><path d={path} /></svg>
);

export const BackButton = ({ children, onClick, cls = '' }: { children: string; onClick: () => void; cls?: string }) => (
  <button type="button" className={`btn back ${cls}`} onClick={onClick}><Icon size={24} box={24} path="M20 12H5M11 5L4 12L11 19" />{children}</button>
);

export const CROSS = 'M6 6L18 18M18 6L6 18';
