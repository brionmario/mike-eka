export const Head = ({ c }: { c: string }) => <span className={`hd hd-${c}`} />;

export const Icon = ({ size, box, path, cls }: { size: number; box: number; path: string; cls?: string }) => (
  <svg aria-hidden="true" className={cls} width={size} height={size} viewBox={`0 0 ${box} ${box}`}><path d={path} /></svg>
);

export const CROSS = 'M6 6L18 18M18 6L6 18';
