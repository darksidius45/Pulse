import type { ChoiceQuestion, ChoiceResults } from '../../../shared/types.ts';
import { AnimatedNumber, PALETTE } from './util.ts';

/** Вертикальные столбцы — классический вид для коротких вариантов («Да / Нет / Не знаю»). */
export function ChoiceColumns({
  question, data, responders, revealCorrect,
}: {
  question: Pick<ChoiceQuestion, 'options' | 'correctOptionId'>;
  data: ChoiceResults;
  responders: number;
  revealCorrect: boolean;
}) {
  const max = Math.max(1, ...Object.values(data.counts));
  const hasCorrect = revealCorrect && !!question.correctOptionId;

  return (
    <ol className="h-full flex justify-center gap-[2.5cqw]">
      {question.options.map((o, i) => {
        const count = data.counts[o.id] ?? 0;
        const isCorrect = hasCorrect && o.id === question.correctOptionId;
        return (
          <li
            key={o.id}
            className="flex-1 max-w-[20cqw] flex flex-col min-w-0 transition-opacity duration-500"
            style={{ opacity: hasCorrect && !isCorrect ? 0.35 : 1 }}
          >
            <div className="flex-1 min-h-0 flex flex-col justify-end items-stretch">
              <span className="text-center font-display font-bold tabular-nums text-[clamp(1rem,2.6cqw,2.6rem)] mb-[1cqh]">
                <AnimatedNumber value={responders ? (count / responders) * 100 : 0} format={(n) => `${Math.round(n)}%`} />
              </span>
              <span
                className="block rounded-t-[1.2cqw]"
                style={{
                  height: `${(count / max) * 82}%`,
                  minHeight: 6,
                  background: PALETTE[i % PALETTE.length],
                  transition: 'height 700ms cubic-bezier(0.2, 0.8, 0.2, 1)',
                }}
              />
            </div>
            <span className="border-t-2 border-ink pt-[1cqh] h-[11cqh] text-center font-bold leading-tight text-balance line-clamp-3 text-[clamp(0.8rem,1.6cqw,1.6rem)]">
              {isCorrect && <span className="mr-1 text-teal" aria-label="Правильный ответ">✓</span>}
              {o.label || `Вариант ${i + 1}`}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
