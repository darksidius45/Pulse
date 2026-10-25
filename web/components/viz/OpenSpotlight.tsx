import { useEffect, useState } from 'react';
import type { OpenResults } from '../../../shared/types.ts';
import { moodColor } from './mood.ts';

const HOLD_MS = 6000;

/**
 * Ответы по одному: крупно, по центру, каждые 6 секунд следующий.
 * Пришёл новый ответ — сразу показываем его, потом листаем дальше по свежести.
 */
export function OpenSpotlight({ data, byMood = false }: { data: OpenResults; byMood?: boolean }) {
  const items = data.items;
  const newest = items[0]?.id;
  const [index, setIndex] = useState(0);

  useEffect(() => setIndex(0), [newest]);

  useEffect(() => {
    if (items.length < 2) return;
    const t = setTimeout(() => setIndex((i) => (i + 1) % items.length), HOLD_MS);
    return () => clearTimeout(t);
  }, [index, items.length, newest]);

  const item = items[Math.min(index, items.length - 1)];
  if (!item) return null;

  // Короткие ответы — крупнее, длинные — мельче, чтобы всё влезало.
  const len = item.text.length;
  const size = len < 30 ? 'text-[clamp(1.6rem,6cqw,7rem)]' : len < 90 ? 'text-[clamp(1.3rem,4.2cqw,5rem)]' : 'text-[clamp(1.1rem,3cqw,3.4rem)]';

  return (
    <div className="h-full flex flex-col">
      <div className="flex-1 min-h-0 grid place-items-center">
        <figure key={item.id} className="spot-in max-w-[78cqw] flex gap-[2.5cqw] items-stretch">
          <span
            className="w-[0.8cqw] min-w-1.5 rounded-full shrink-0"
            style={{ background: byMood ? moodColor(item.sentiment) : 'var(--color-cobalt)', transition: 'background-color 900ms ease' }}
            aria-hidden
          />
          <blockquote className={`font-display font-bold leading-[1.12] tracking-tight text-balance ${size}`}>
            {item.text}
          </blockquote>
        </figure>
      </div>
      {items.length > 1 && (
        <div className="flex items-center gap-[1.5cqw] text-ink-soft font-semibold tabular-nums text-[clamp(0.75rem,1.3cqw,1.3rem)]">
          <span>{Math.min(index, items.length - 1) + 1} из {items.length}</span>
          <span className="flex-1 h-[3px] rounded-full bg-paper-deep overflow-hidden">
            <span key={`${item.id}:${index}`} className="block h-full bg-ink-soft spot-progress" style={{ animationDuration: `${HOLD_MS}ms` }} />
          </span>
        </div>
      )}
    </div>
  );
}
