import type { ScaleQuestion, ScaleResults } from '../../../shared/types.ts';
import { AnimatedNumber, easeOutBack, scaleColor, useAnimatedNumber } from './util.ts';

const R = 1;
const WIDTH = 0.2;

/** Точка на дуге: t = 0 — левый край (минимум), t = 1 — правый (максимум). */
const polar = (t: number, r: number) => {
  const a = Math.PI * (1 - t);
  return [r * Math.cos(a), -r * Math.sin(a)] as const;
};

function band(t0: number, t1: number): string {
  const [x0, y0] = polar(t0, R);
  const [x1, y1] = polar(t1, R);
  const [x2, y2] = polar(t1, R - WIDTH);
  const [x3, y3] = polar(t0, R - WIDTH);
  return `M${x0},${y0} A${R},${R} 0 0 1 ${x1},${y1} L${x2},${y2} A${R - WIDTH},${R - WIDTH} 0 0 0 ${x3},${y3} Z`;
}

/**
 * Спидометр: дуга от минимума к максимуму, стрелка показывает среднюю оценку.
 * Стрелка доезжает с лёгким перелётом — как настоящая.
 */
export function ScaleGauge({ question, data }: { question: ScaleQuestion; data: ScaleResults }) {
  const steps = question.max - question.min;
  const values = Array.from({ length: steps + 1 }, (_, i) => question.min + i);
  const target = data.average === null ? 0 : (data.average - question.min) / steps;
  const t = useAnimatedNumber(target, 1200, easeOutBack);
  const [nx, ny] = polar(Math.max(-0.02, Math.min(1.02, t)), R - WIDTH - 0.08);

  return (
    <div className="h-full flex flex-col items-center justify-center">
      <div className="relative w-full flex-1 min-h-0 grid place-items-center">
        <svg viewBox="-1.25 -1.2 2.5 1.42" className="h-full max-w-full" aria-hidden>
          {values.slice(0, -1).map((v, i) => (
            <path key={v} d={band(i / steps + 0.004, (i + 1) / steps - 0.004)} fill={scaleColor((i + 0.5) / steps)} />
          ))}
          {values.map((v, i) => {
            const [x, y] = polar(i / steps, R + 0.11);
            return (
              <text key={v} x={x} y={y} textAnchor="middle" dominantBaseline="middle" style={{ fontFamily: 'Unbounded', fontWeight: 700, fontSize: 0.085, fill: 'var(--color-ink)' }}>
                {v}
              </text>
            );
          })}
          {data.average !== null && (
            <>
              <line x1="0" y1="0" x2={nx} y2={ny} stroke="var(--color-ink)" strokeWidth="0.035" strokeLinecap="round" />
              <circle r="0.06" fill="var(--color-ink)" />
            </>
          )}
        </svg>
      </div>
      <div className="text-center -mt-[2cqh]">
        <div className="font-display font-black tabular-nums leading-none text-[clamp(2rem,8cqw,8rem)]">
          {data.average === null ? '—' : <AnimatedNumber value={data.average} format={(n) => n.toFixed(1).replace('.', ',')} />}
        </div>
        <div className="flex justify-center gap-[3cqw] mt-[1cqh] font-semibold text-ink-soft text-[clamp(0.8rem,1.4cqw,1.4rem)]">
          {question.minLabel && <span>{question.min} — {question.minLabel}</span>}
          {question.maxLabel && <span>{question.max} — {question.maxLabel}</span>}
        </div>
      </div>
    </div>
  );
}
