import { useEffect, useMemo, useState } from 'react';
import cloud from 'd3-cloud';
import type { WordCloudResults } from '../../../shared/types.ts';
import { PALETTE, hash, seeded, useSize } from './util.ts';
import { moodColor } from './mood.ts';

interface Placed {
  text: string;
  count: number;
  size: number;
  x: number;
  y: number;
  rotate: number;
}

const FONT = 'Unbounded';
const WEIGHT = 700;

/**
 * Облако слов. Размер слова растёт как корень из числа ответов —
 * так редкие слова остаются читаемыми, а лидер явно выделяется.
 * Примерно каждое пятое слово (по хэшу, кроме лидера) ставится вертикально.
 * С byMood цвет слова показывает его тональность, иначе цвет постоянный по хэшу.
 */
export function WordCloud({ data, byMood = false }: { data: WordCloudResults; byMood?: boolean }) {
  const [ref, { width, height }] = useSize<HTMLDivElement>();
  const [placed, setPlaced] = useState<Placed[]>([]);
  const [fontsReady, setFontsReady] = useState(false);

  useEffect(() => {
    document.fonts.load(`${WEIGHT} 32px ${FONT}`).finally(() => setFontsReady(true));
  }, []);

  // Раскладка зависит только от слов и частот; тональность приходит позже и лишь перекрашивает.
  const key = useMemo(() => data.words.map((w) => `${w.text}:${w.count}`).join('|'), [data.words]);
  const sentiments = useMemo(() => new Map(data.words.map((w) => [w.text, w.sentiment])), [data.words]);

  useEffect(() => {
    if (!fontsReady || width < 50 || height < 50 || !data.words.length) {
      if (!data.words.length) setPlaced([]);
      return;
    }

    const maxCount = data.words[0]?.count ?? 1;
    const minCount = data.words[data.words.length - 1]?.count ?? 1;
    const base = Math.min(width / 5, height / 3);
    let cancelled = false;
    let layout: ReturnType<typeof cloud<Placed>> | null = null;

    // Если не всё поместилось — уменьшаем масштаб и пробуем снова.
    const run = (scale: number, attempt: number) => {
      const maxFont = base * scale;
      const minFont = Math.max(16, maxFont * 0.2);
      const words: Placed[] = data.words.map((w, i) => {
        const t = maxCount === minCount ? 1 : Math.sqrt((w.count - minCount) / (maxCount - minCount));
        const size = data.words.length === 1 ? maxFont * 0.8 : minFont + (maxFont - minFont) * t;
        return { text: w.text, count: w.count, size, x: 0, y: 0, rotate: i > 0 && hash(w.text) % 5 === 0 && w.text.length < 12 ? -90 : 0 };
      });

      layout = cloud<Placed>()
        .size([width, height])
        .words(words)
        .padding(Math.max(3, maxFont * 0.06))
        .font(FONT)
        .fontWeight(WEIGHT)
        .fontSize((d) => d.size)
        .rotate((d) => d.rotate)
        .spiral('archimedean')
        .random(seeded(7))
        .on('end', (out) => {
          if (cancelled) return;
          if (out.length < words.length && attempt < 5) run(scale * 0.82, attempt + 1);
          else setPlaced(out as Placed[]);
        });
      layout.start();
    };

    run(1, 0);
    return () => {
      cancelled = true;
      layout?.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, width, height, fontsReady]);

  return (
    <div ref={ref} className="relative w-full h-full overflow-hidden" aria-label="Облако слов">
      <ul className="sr-only">
        {data.words.map((w) => <li key={w.text}>{w.text}: {w.count}</li>)}
      </ul>
      <svg width={width} height={height} className="absolute inset-0" aria-hidden>
        <g transform={`translate(${width / 2}, ${height / 2})`}>
          {placed.map((w) => (
            <text
              key={w.text}
              textAnchor="middle"
              className="word-in"
              style={{
                fontFamily: FONT,
                fontWeight: WEIGHT,
                fontSize: w.size,
                fill: byMood ? moodColor(sentiments.get(w.text) ?? null) : PALETTE[hash(w.text) % PALETTE.length],
                transform: `translate(${w.x}px, ${w.y}px) rotate(${w.rotate}deg)`,
                transition: 'transform 700ms cubic-bezier(0.2, 0.8, 0.2, 1), font-size 700ms cubic-bezier(0.2, 0.8, 0.2, 1), fill 900ms ease',
              }}
            >
              <title>{`${w.text}: ${w.count}`}</title>
              {w.text}
            </text>
          ))}
        </g>
      </svg>
    </div>
  );
}
