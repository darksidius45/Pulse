import { useEffect, useRef, useState } from 'react';
import { forceCollide, forceSimulation, forceX, forceY, type Simulation, type SimulationNodeDatum } from 'd3-force';
import type { WordCloudResults } from '../../../shared/types.ts';
import { moodColor } from './mood.ts';
import { PALETTE, hash, useSize } from './util.ts';

interface Bubble extends SimulationNodeDatum {
  text: string;
  count: number;
  r: number;
  target: number;
}

/** Пузыри должны занимать около половины площади — плотно, но с воздухом. */
const FILL = 0.5;

/**
 * Пузыри: площадь круга пропорциональна числу ответов. Круги живут в физической симуляции —
 * притягиваются к центру и расталкивают друг друга, новые прилетают с краёв и раздуваются.
 */
export function WordBubbles({ data, byMood = false }: { data: WordCloudResults; byMood?: boolean }) {
  const [ref, { width, height }] = useSize<HTMLDivElement>();
  const nodes = useRef(new Map<string, Bubble>());
  const sim = useRef<Simulation<Bubble, undefined> | null>(null);
  const [, setFrame] = useState(0);
  const bounds = useRef({ width, height });
  bounds.current = { width, height };

  // Симуляция живёт всё время, пока виден компонент.
  useEffect(() => {
    const collide = forceCollide<Bubble>((d) => d.r + 3).strength(0.9).iterations(2);
    const s = forceSimulation<Bubble>([])
      .force('x', forceX<Bubble>(0).strength(0.035))
      .force('y', forceY<Bubble>(0).strength(0.06))
      .force('collide', collide)
      .alphaDecay(0.015)
      .on('tick', () => {
        const { width: w, height: h } = bounds.current;
        for (const n of s.nodes()) {
          n.r += (n.target - n.r) * 0.12;
          // Не выпускаем пузыри за край экрана.
          n.x = Math.max(-w / 2 + n.r, Math.min(w / 2 - n.r, n.x ?? 0));
          n.y = Math.max(-h / 2 + n.r, Math.min(h / 2 - n.r, n.y ?? 0));
        }
        // forceCollide запоминает радиусы при инициализации, а пузыри растут — обновляем.
        collide.radius((d) => d.r + 3);
        setFrame((f) => f + 1);
      });
    sim.current = s;
    return () => { s.stop(); };
  }, []);

  useEffect(() => {
    const s = sim.current;
    if (!s || width < 50 || height < 50) return;
    const words = data.words.slice(0, 60);
    const totalCount = words.reduce((a, w) => a + w.count, 0) || 1;
    const k = Math.sqrt((FILL * width * height) / (Math.PI * totalCount));
    const maxR = Math.min(width, height) * 0.32;

    const next = new Map<string, Bubble>();
    for (const w of words) {
      const target = Math.min(maxR, Math.max(18, k * Math.sqrt(w.count)));
      const existing = nodes.current.get(w.text);
      if (existing) {
        existing.count = w.count;
        existing.target = target;
        next.set(w.text, existing);
      } else {
        // Новый пузырь влетает с случайного края.
        const a = (hash(w.text) % 360) * (Math.PI / 180);
        next.set(w.text, {
          text: w.text, count: w.count, r: 4, target,
          x: Math.cos(a) * width * 0.6, y: Math.sin(a) * height * 0.6,
        });
      }
    }
    nodes.current = next;
    s.force('x', forceX<Bubble>(0).strength(0.035 * (height / width) * 1.6));
    s.nodes([...next.values()]).alpha(0.7).restart();
  }, [data.words, width, height]);

  const sentiments = new Map(data.words.map((w) => [w.text, w.sentiment]));

  return (
    <div ref={ref} className="relative w-full h-full overflow-hidden" aria-label="Пузыри слов">
      <ul className="sr-only">
        {data.words.map((w) => <li key={w.text}>{w.text}: {w.count}</li>)}
      </ul>
      <svg width={width} height={height} className="absolute inset-0" aria-hidden>
        <g transform={`translate(${width / 2}, ${height / 2})`}>
          {[...nodes.current.values()].map((n) => {
            const s = sentiments.get(n.text) ?? null;
            const paletteIndex = hash(n.text) % PALETTE.length;
            const fill = byMood ? moodColor(s) : PALETTE[paletteIndex];
            // На светлых заливках (шафран, ещё не оценённое слово) текст тёмный.
            const dark = byMood ? s === null : paletteIndex === 3;
            // Unbounded широкий: буква занимает ~0.8 кегля. Слово должно влезть в 80% диаметра.
            const fs = Math.min(n.r * 0.48, (n.r * 1.6) / Math.max(3, n.text.length * 0.8));
            return (
              <g key={n.text} transform={`translate(${n.x ?? 0}, ${n.y ?? 0})`}>
                <circle r={Math.max(0, n.r)} style={{ fill, transition: 'fill 900ms ease' }} />
                {n.r > 16 && (
                  <text
                    textAnchor="middle"
                    dy={n.r > 44 ? '-0.1em' : '0.35em'}
                    style={{ fontFamily: 'Unbounded', fontWeight: 700, fontSize: fs, fill: dark ? 'var(--color-ink)' : 'white' }}
                  >
                    {n.text}
                  </text>
                )}
                {n.r > 44 && (
                  <text
                    textAnchor="middle"
                    dy="1.25em"
                    style={{ fontFamily: 'Manrope', fontWeight: 700, fontSize: fs * 0.62, fill: dark ? 'var(--color-ink)' : 'white', opacity: 0.8 }}
                  >
                    {n.count}
                  </text>
                )}
              </g>
            );
          })}
        </g>
      </svg>
    </div>
  );
}
