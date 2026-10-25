import { useId, useMemo } from 'react';
import type { MoodSummary } from '../../../shared/types.ts';
import { moodColor, moodDensity, useAnimatedArray } from './mood.ts';
import { useAnimatedNumber } from './util.ts';

const W = 1000;
const H = 300;

/**
 * Кривая настроения зала: плотность распределения оценок от негатива (слева) до позитива (справа).
 * Площадь под кривой залита тем же градиентом, что и слова в облаке, вертикальная черта — среднее.
 */
export function MoodCurve({ mood, axis = false }: { mood: MoodSummary; axis?: boolean }) {
  const id = useId();
  const key = mood.scores.join(',');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const target = useMemo(() => moodDensity(mood.scores), [key]);
  const ys = useAnimatedArray(target);
  const avg = useAnimatedNumber(mood.average ?? 0);
  const empty = !mood.scores.length;

  const line = ys.map((y, i) => `${(i / (ys.length - 1)) * W},${H - y * H * 0.92}`).join(' L');
  const area = `M0,${H} L${line} L${W},${H} Z`;

  return (
    <div className="relative w-full h-full flex flex-col">
      <div className="relative flex-1 min-h-0">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 w-full h-full overflow-visible" aria-hidden>
          <defs>
            <linearGradient id={id} x1="0" x2="1" y1="0" y2="0">
              <stop offset="0" style={{ stopColor: moodColor(-1) }} />
              <stop offset="0.5" style={{ stopColor: moodColor(0) }} />
              <stop offset="1" style={{ stopColor: moodColor(1) }} />
            </linearGradient>
          </defs>
          {/* Базовая линия видна всегда — даже до первых ответов понятно, где будет кривая */}
          <line x1="0" x2={W} y1={H} y2={H} stroke="var(--color-line)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
          {!empty && (
            <>
              <path d={area} fill={`url(#${id})`} opacity="0.9" />
              <path d={`M${line}`} fill="none" stroke="var(--color-ink)" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
            </>
          )}
        </svg>
        {!empty && mood.average !== null && (
          <span
            className="absolute inset-y-0 w-[2px] -ml-px bg-ink rounded-full"
            style={{ left: `${((avg + 1) / 2) * 100}%` }}
            aria-hidden
          >
            <span className="absolute -top-1 left-1/2 -translate-x-1/2 size-[clamp(6px,0.8cqw,12px)] rounded-full bg-ink" />
          </span>
        )}
      </div>
      {axis && (
        <div className="flex justify-between font-semibold text-ink-soft mt-[1cqh] text-[clamp(0.75rem,1.2cqw,1.2rem)]">
          <span>негатив</span>
          <span>нейтрально</span>
          <span>позитив</span>
        </div>
      )}
    </div>
  );
}
