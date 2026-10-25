import type { ChoiceQuestion, ChoiceResults } from '../../../shared/types.ts';
import { PALETTE, useSize } from './util.ts';

const MAX_DOTS = 800;

/** Самый крупный размер клетки, при котором n точек помещаются в прямоугольник w×h. */
function fitCell(n: number, w: number, h: number): number {
  for (let s = Math.min(72, Math.floor(Math.min(w, h))); s > 6; s--) {
    const cols = Math.floor(w / s);
    if (cols > 0 && Math.ceil(n / cols) * s <= h) return s;
  }
  return 6;
}

/**
 * Каждый голос — точка. Точки идут подряд по вариантам, как вафельная диаграмма,
 * и при новых голосах соседние точки перекрашиваются: видно, как перетекает доля.
 */
export function ChoiceDots({
  question, data, revealCorrect,
}: {
  question: Pick<ChoiceQuestion, 'options' | 'correctOptionId'>;
  data: ChoiceResults;
  revealCorrect: boolean;
}) {
  const [ref, { width, height }] = useSize<HTMLDivElement>();
  const counts = question.options.map((o) => data.counts[o.id] ?? 0);
  const total = counts.reduce((a, b) => a + b, 0);
  // Если голосов очень много, одна точка обозначает несколько голосов.
  const per = Math.max(1, Math.ceil(total / MAX_DOTS));
  const dots: number[] = [];
  counts.forEach((c, i) => {
    for (let k = 0; k < Math.round(c / per); k++) dots.push(i);
  });
  const cell = fitCell(Math.max(dots.length, 1), width, height);
  const cols = Math.max(1, Math.floor(width / cell));
  const hasCorrect = revealCorrect && !!question.correctOptionId;
  const correctIndex = question.options.findIndex((o) => o.id === question.correctOptionId);

  return (
    <div className="h-full flex flex-col gap-[2.5cqh]">
      <div ref={ref} className="flex-1 min-h-0 grid place-items-center">
        <div className="grid" style={{ gridTemplateColumns: `repeat(${Math.min(cols, Math.max(dots.length, 1))}, ${cell}px)` }}>
          {dots.map((option, k) => (
            <span key={k} className="grid place-items-center" style={{ width: cell, height: cell }}>
              <span
                className="pop-in block rounded-full"
                style={{
                  width: cell * 0.78,
                  height: cell * 0.78,
                  background: PALETTE[option % PALETTE.length],
                  opacity: hasCorrect && option !== correctIndex ? 0.25 : 1,
                  transition: 'background-color 600ms ease, opacity 500ms',
                }}
              />
            </span>
          ))}
        </div>
      </div>
      <ul className="flex flex-wrap justify-center gap-x-[3cqw] gap-y-[1cqh] font-semibold text-[clamp(0.8rem,1.6cqw,1.6rem)]">
        {question.options.map((o, i) => (
          <li key={o.id} className="flex items-center gap-[0.6cqw]">
            <span className="size-[0.8em] rounded-full" style={{ background: PALETTE[i % PALETTE.length] }} />
            {o.label || `Вариант ${i + 1}`}
            <span className="font-display tabular-nums text-ink-soft">{counts[i]}</span>
          </li>
        ))}
        {per > 1 && <li className="text-ink-soft">одна точка — {per} {per % 10 >= 2 && per % 10 <= 4 && (per % 100 < 12 || per % 100 > 14) ? 'голоса' : 'голосов'}</li>}
      </ul>
    </div>
  );
}
