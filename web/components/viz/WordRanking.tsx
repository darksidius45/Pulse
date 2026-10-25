import type { WordCloudResults } from '../../../shared/types.ts';
import { moodColor } from './mood.ts';
import { AnimatedNumber, PALETTE, hash } from './util.ts';

const TOP = 8;

/**
 * Рейтинг: первые восемь слов с полосами. Строки стоят по местам абсолютно,
 * поэтому, когда слово обгоняет соседа, оно плавно переезжает на новое место.
 */
export function WordRanking({ data, byMood = false }: { data: WordCloudResults; byMood?: boolean }) {
  const top = data.words.slice(0, TOP);
  const max = top[0]?.count ?? 1;
  const rowH = 100 / TOP;

  return (
    <ol className="relative h-full" aria-label="Рейтинг слов">
      {top.map((w, rank) => {
        const color = byMood ? moodColor(w.sentiment) : PALETTE[hash(w.text) % PALETTE.length];
        return (
          <li
            key={w.text}
            className="absolute inset-x-0 grid grid-cols-[4cqw_minmax(10cqw,26cqw)_1fr_7cqw] items-center gap-[1.5cqw] word-in"
            style={{
              top: `${rank * rowH}%`,
              height: `${rowH}%`,
              transition: 'top 700ms cubic-bezier(0.2, 0.8, 0.2, 1)',
            }}
          >
            <span className="font-display font-bold text-ink-soft tabular-nums text-[clamp(0.9rem,2cqw,2rem)]">{rank + 1}</span>
            <span className="font-display font-bold truncate text-[clamp(1rem,2.4cqw,2.6rem)]">{w.text}</span>
            <span className="h-[55%] rounded-full bg-paper-deep overflow-hidden">
              <span
                className="block h-full rounded-full"
                style={{
                  width: `${(w.count / max) * 100}%`,
                  background: color,
                  transition: 'width 700ms cubic-bezier(0.2, 0.8, 0.2, 1), background-color 900ms ease',
                }}
              />
            </span>
            <span className="font-display font-bold tabular-nums text-right text-[clamp(1rem,2.4cqw,2.6rem)]">
              <AnimatedNumber value={w.count} />
            </span>
          </li>
        );
      })}
    </ol>
  );
}
