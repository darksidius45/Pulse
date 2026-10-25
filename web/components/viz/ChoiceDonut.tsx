import type { ChoiceQuestion, ChoiceResults } from '../../../shared/types.ts';
import { useAnimatedArray } from './mood.ts';
import { AnimatedNumber, PALETTE } from './util.ts';

const R = 1;
const INNER = 0.64;
const GAP = 0.025; // радиан между секторами

function arc(a0: number, a1: number): string {
  // Углы от 12 часов по часовой стрелке.
  const p = (r: number, a: number) => `${(r * Math.sin(a)).toFixed(4)},${(-r * Math.cos(a)).toFixed(4)}`;
  const large = a1 - a0 > Math.PI ? 1 : 0;
  return `M${p(R, a0)} A${R},${R} 0 ${large} 1 ${p(R, a1)} L${p(INNER, a1)} A${INNER},${INNER} 0 ${large} 0 ${p(INNER, a0)} Z`;
}

/** Кольцо: доли вариантов по кругу, в центре — сколько человек ответило. */
export function ChoiceDonut({
  question, data, responders, revealCorrect,
}: {
  question: Pick<ChoiceQuestion, 'options' | 'correctOptionId'>;
  data: ChoiceResults;
  responders: number;
  revealCorrect: boolean;
}) {
  const counts = question.options.map((o) => data.counts[o.id] ?? 0);
  const sum = counts.reduce((a, b) => a + b, 0);
  const shares = useAnimatedArray(counts.map((c) => (sum ? c / sum : 0)));
  const hasCorrect = revealCorrect && !!question.correctOptionId;

  let angle = 0;
  const segments = shares.map((share, i) => {
    const a0 = angle;
    angle += share * Math.PI * 2;
    const gap = share > 0.02 && share < 0.999 ? GAP / 2 : 0;
    return { i, a0: a0 + gap, a1: angle - gap, share };
  });

  return (
    <div className="h-full grid grid-cols-[auto_minmax(0,1fr)] items-center gap-[5cqw]">
      <div className="relative h-[min(100%,48cqw)] aspect-square">
        <svg viewBox="-1.05 -1.05 2.1 2.1" className="w-full h-full" aria-hidden>
          <circle r={(R + INNER) / 2} fill="none" stroke="var(--color-paper-deep)" strokeWidth={R - INNER} />
          {segments.map(({ i, a0, a1, share }) =>
            share > 0.001 && a1 > a0 ? (
              <path
                key={question.options[i]!.id}
                d={arc(a0, Math.min(a1, a0 + Math.PI * 2 - 0.0001))}
                fill={PALETTE[i % PALETTE.length]}
                style={{
                  opacity: hasCorrect && question.options[i]!.id !== question.correctOptionId ? 0.3 : 1,
                  transition: 'opacity 500ms',
                }}
              />
            ) : null,
          )}
        </svg>
        <div className="absolute inset-0 grid place-items-center text-center">
          <div>
            <div className="font-display font-black tabular-nums leading-none text-[clamp(1.6rem,7cqw,7rem)]">
              <AnimatedNumber value={responders} />
            </div>
            <div className="font-semibold text-ink-soft text-[clamp(0.7rem,1.4cqw,1.4rem)] mt-[0.5cqh]">ответили</div>
          </div>
        </div>
      </div>

      <ul className="flex flex-col gap-[2cqh] min-w-0">
        {question.options.map((o, i) => {
          const isCorrect = hasCorrect && o.id === question.correctOptionId;
          return (
            <li
              key={o.id}
              className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-[1.2cqw] transition-opacity duration-500"
              style={{ opacity: hasCorrect && !isCorrect ? 0.35 : 1 }}
            >
              <span className="size-[clamp(10px,1.6cqw,24px)] rounded-full" style={{ background: PALETTE[i % PALETTE.length] }} />
              <span className="font-bold leading-tight text-[clamp(0.9rem,2cqw,2rem)] truncate">
                {isCorrect && <span className="mr-2 text-teal">✓</span>}
                {o.label || `Вариант ${i + 1}`}
              </span>
              <span className="font-display font-bold tabular-nums text-[clamp(0.9rem,2.2cqw,2.2rem)]">
                <AnimatedNumber value={(shares[i] ?? 0) * 100} format={(n) => `${Math.round(n)}%`} />
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
