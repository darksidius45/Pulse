import type { ScaleQuestion, ScaleResults } from '../../../shared/types.ts';
import { scaleColor, useAnimatedNumber, useSize } from './util.ts';

/** Самый крупный диаметр точки, при котором самый высокий столбик помещается по высоте. */
function fitDot(maxCount: number, colWidth: number, height: number): { d: number; perRow: number } {
  for (let d = Math.min(56, Math.floor(colWidth)); d > 4; d--) {
    const perRow = Math.max(1, Math.floor(colWidth / d));
    if (Math.ceil(maxCount / perRow) * d <= height) return { d, perRow };
  }
  return { d: 4, perRow: Math.max(1, Math.floor(colWidth / 4)) };
}

/** Каждый голос — точка над своей оценкой. Видно не только среднее, но и разброс. */
export function ScaleDots({ question, data }: { question: ScaleQuestion; data: ScaleResults }) {
  const [ref, { width, height }] = useSize<HTMLDivElement>();
  const values = Array.from({ length: question.max - question.min + 1 }, (_, i) => question.min + i);
  const maxCount = Math.max(1, ...values.map((v) => data.histogram[v] ?? 0));
  const colWidth = width / values.length;
  const { d, perRow } = fitDot(maxCount, colWidth * 0.86, height * 0.94);
  const avg = useAnimatedNumber(data.average ?? question.min);
  const avgPos = ((avg - question.min) + 0.5) / values.length;

  return (
    <div className="h-full flex flex-col">
      <div ref={ref} className="relative flex-1 min-h-0 flex">
        {values.map((v) => {
          const count = data.histogram[v] ?? 0;
          const color = scaleColor((v - question.min) / (question.max - question.min));
          return (
            <div key={v} className="flex-1 flex flex-col-reverse items-center">
              <div className="flex flex-wrap-reverse justify-center content-start" style={{ width: perRow * d }}>
                {Array.from({ length: count }, (_, k) => (
                  <span key={k} className="grid place-items-center" style={{ width: d, height: d }}>
                    <span className="pop-in block rounded-full" style={{ width: d * 0.8, height: d * 0.8, background: color }} />
                  </span>
                ))}
              </div>
            </div>
          );
        })}
        {data.average !== null && (
          <span
            className="absolute inset-y-0 w-[3px] -ml-[1.5px] bg-ink rounded-full pointer-events-none"
            style={{ left: `${avgPos * 100}%` }}
            aria-hidden
          />
        )}
      </div>
      <div className="flex border-t-2 border-ink pt-[1cqh] font-display font-bold text-[clamp(0.9rem,1.8cqw,1.8rem)]">
        {values.map((v) => <span key={v} className="flex-1 text-center">{v}</span>)}
      </div>
      <div className="flex justify-between mt-[1cqh] font-semibold text-ink-soft text-[clamp(0.8rem,1.3cqw,1.3rem)] tabular-nums">
        <span>{question.minLabel}</span>
        {data.average !== null && <span>Среднее {data.average.toFixed(1).replace('.', ',')}</span>}
        <span>{question.maxLabel}</span>
      </div>
    </div>
  );
}
