import type { ScaleQuestion, ScaleResults } from '../../../shared/types.ts';
import { AnimatedNumber, scaleColor } from './util.ts';

/** Средняя оценка крупно и распределение голосов столбиками. */
export function ScaleChart({ question, data, compact = false }: { question: ScaleQuestion; data: ScaleResults; compact?: boolean }) {
  const values = Array.from({ length: question.max - question.min + 1 }, (_, i) => question.min + i);
  const max = Math.max(1, ...values.map((v) => data.histogram[v] ?? 0));
  const avg = data.average;
  const position = avg === null ? null : (avg - question.min) / (question.max - question.min);

  return (
    <div className={`w-full h-full grid items-end ${compact ? 'grid-cols-[auto_1fr] gap-4' : 'grid-cols-[auto_1fr] gap-[4cqw]'}`}>
      <div className="self-center">
        <div className={`font-display font-black leading-none tabular-nums ${compact ? 'text-4xl' : 'text-[clamp(4rem,14cqw,13rem)]'}`}>
          {avg === null ? '—' : <AnimatedNumber value={avg} format={(n) => n.toFixed(1).replace('.', ',')} />}
        </div>
        <div className={`text-ink-soft font-semibold ${compact ? 'text-xs' : 'text-[clamp(0.9rem,1.4cqw,1.3rem)] mt-2'}`}>
          средняя из {question.max}
        </div>
      </div>

      <div className="flex flex-col h-full min-h-0">
        <div className="relative flex-1 flex items-end gap-[1.5%] min-h-0">
          {values.map((v) => {
            const count = data.histogram[v] ?? 0;
            const t = (v - question.min) / (question.max - question.min);
            return (
              <div key={v} className="flex-1 h-full flex flex-col justify-end items-center gap-1">
                <span className={`font-bold tabular-nums ${compact ? 'text-[10px]' : 'text-[clamp(0.8rem,1.4cqw,1.4rem)]'} ${count ? '' : 'text-ink-soft/50'}`}>
                  {count}
                </span>
                <div
                  className="w-full rounded-t-[10px]"
                  style={{
                    height: `${(count / max) * 82}%`,
                    minHeight: 4,
                    // низкие оценки тёплые, высокие — спокойные
                    background: scaleColor(t),
                    transition: 'height 700ms cubic-bezier(0.2, 0.8, 0.2, 1)',
                  }}
                />
              </div>
            );
          })}
          {position !== null && (
            <div
              className="absolute inset-y-0 w-[3px] bg-ink rounded-full pointer-events-none"
              style={{
                left: `calc(${((position * (values.length - 1) + 0.5) / values.length) * 100}%)`,
                transition: 'left 700ms cubic-bezier(0.2, 0.8, 0.2, 1)',
              }}
              aria-hidden
            />
          )}
        </div>
        <div className={`flex gap-[1.5%] border-t-2 border-ink pt-1 ${compact ? 'text-[10px]' : 'text-[clamp(0.9rem,1.6cqw,1.6rem)]'} font-display font-bold`}>
          {values.map((v) => <span key={v} className="flex-1 text-center">{v}</span>)}
        </div>
        {(question.minLabel || question.maxLabel) && !compact && (
          <div className="flex justify-between text-ink-soft font-semibold mt-2 text-[clamp(0.85rem,1.3cqw,1.2rem)]">
            <span>{question.minLabel}</span>
            <span>{question.maxLabel}</span>
          </div>
        )}
      </div>
    </div>
  );
}
