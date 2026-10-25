import type { ChoiceQuestion, ChoiceResults } from '../../../shared/types.ts';
import { AnimatedNumber, PALETTE } from './util.ts';

/**
 * Горизонтальные столбцы: длинные подписи вариантов читаются лучше, чем под вертикальными.
 * Ширина столбца — доля от лидера, подпись справа — доля от всех ответивших.
 */
export function ChoiceBars({
  question, data, responders, revealCorrect, compact = false,
}: {
  question: Pick<ChoiceQuestion, 'options' | 'correctOptionId'>;
  data: ChoiceResults;
  responders: number;
  revealCorrect: boolean;
  compact?: boolean;
}) {
  const max = Math.max(1, ...Object.values(data.counts));
  const hasCorrect = revealCorrect && !!question.correctOptionId;

  return (
    <ol className={`w-full flex flex-col justify-center h-full ${compact ? 'gap-2' : 'gap-[clamp(0.6rem,2cqh,1.4rem)]'}`}>
      {question.options.map((o, i) => {
        const count = data.counts[o.id] ?? 0;
        const share = responders ? count / responders : 0;
        const isCorrect = hasCorrect && o.id === question.correctOptionId;
        const muted = hasCorrect && !isCorrect;
        const color = PALETTE[i % PALETTE.length];
        return (
          <li
            key={o.id}
            className="grid items-center gap-x-4 transition-opacity duration-500"
            style={{ gridTemplateColumns: compact ? '7rem 1fr 3rem' : 'minmax(8rem, 28%) 1fr 6.5rem', opacity: muted ? 0.35 : 1 }}
          >
            <span className={`font-bold leading-tight text-balance ${compact ? 'text-sm' : 'text-[clamp(1rem,2.2cqw,1.9rem)]'}`}>
              {isCorrect && <span className="mr-2 text-teal" aria-label="Правильный ответ">✓</span>}
              {o.label || <span className="text-ink-soft">Вариант {i + 1}</span>}
            </span>
            <span className={`relative rounded-full bg-paper-deep overflow-hidden ${compact ? 'h-3' : 'h-[clamp(1.6rem,5cqh,3.6rem)]'}`}>
              <span
                className="absolute inset-y-0 left-0 rounded-full"
                style={{
                  width: `${(count / max) * 100}%`,
                  minWidth: count ? (compact ? '0.75rem' : '1.6rem') : 0,
                  background: color,
                  transition: 'width 700ms cubic-bezier(0.2, 0.8, 0.2, 1)',
                }}
              />
            </span>
            <span className={`font-display font-bold tabular-nums text-right ${compact ? 'text-sm' : 'text-[clamp(1.1rem,2.6cqw,2.4rem)]'}`}>
              <AnimatedNumber value={share * 100} format={(n) => `${Math.round(n)}%`} />
            </span>
          </li>
        );
      })}
    </ol>
  );
}
