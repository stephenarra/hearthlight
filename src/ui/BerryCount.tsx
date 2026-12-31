import { useEffect, useState } from 'react';

/** The last count the player saw, kept while the dawn page covers the board. */
let lastSeen = 0;

/** Berries earned are counted in one at a time; berries spent leave at once. */
export function BerryCount({ value }: { value: number }) {
  const [shown, setShown] = useState(() => Math.min(lastSeen, value));
  useEffect(() => {
    const next = shown < value ? shown + 1 : value;
    if (next === shown) { lastSeen = value; return; }
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timer = window.setTimeout(() => setShown(still || shown > value ? value : next), shown > value || still ? 0 : 190);
    return () => window.clearTimeout(timer);
  }, [shown, value]);
  const now = Math.min(shown, value);
  return <span key={now} className="berry-count" data-rising={now < value || undefined} aria-label={String(value)}>{now}</span>;
}
