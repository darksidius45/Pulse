import { useEffect, useRef, useState } from 'react';
import type { MoodSummary, Sentiment } from '../../../shared/types.ts';

/**
 * Цвет тональности: коралловый (негатив) → приглушённо-фиолетовый (нейтрально) → бирюзовый (позитив).
 * Пока модель не посчитала оценку, слово бледное — и «проявляется», когда оценка приходит.
 */
export function moodColor(s: Sentiment): string {
  if (s === null) return 'color-mix(in oklab, var(--color-ink-soft) 45%, var(--color-paper))';
  const t = Math.round(Math.min(1, Math.abs(s) * 1.3) * 100);
  return `color-mix(in oklab, var(--color-${s < 0 ? 'coral' : 'teal'}) ${t}%, var(--color-ink-soft))`;
}

const DOMAIN = 1;

/**
 * Оценка плотности распределения настроения (KDE с гауссовым ядром).
 * Ширина ядра — по правилу Сильвермана. Оценки лежат в [−1, 1] и часто прижаты к краям,
 * поэтому ядра отражаются от границ — иначе кривая проседала бы у краёв.
 * Возвращает `points` значений на равномерной сетке от −1 до 1, нормированных на максимум.
 */
export function moodDensity(scores: number[], points = 161): number[] {
  const out = new Array<number>(points).fill(0);
  const n = scores.length;
  if (!n) return out;

  const mean = scores.reduce((a, b) => a + b, 0) / n;
  const sd = Math.sqrt(scores.reduce((a, b) => a + (b - mean) ** 2, 0) / n) || 0.3;
  const h = Math.min(0.3, Math.max(0.08, 1.06 * sd * Math.pow(n, -0.2)));

  for (let i = 0; i < points; i++) {
    const x = -DOMAIN + (2 * DOMAIN * i) / (points - 1);
    let y = 0;
    for (const s of scores) {
      for (const c of [s, -2 * DOMAIN - s, 2 * DOMAIN - s]) {
        const u = (x - c) / h;
        y += Math.exp(-0.5 * u * u);
      }
    }
    out[i] = y;
  }
  const max = Math.max(...out);
  return max ? out.map((v) => v / max) : out;
}

export interface MoodVerdict {
  title: string;
  hint: string;
}

const pct = (part: number, total: number) => `${Math.round((part / total) * 100)}%`;

/** Человеческое описание настроения по сводке. */
export function moodVerdict(m: MoodSummary): MoodVerdict {
  if (m.status === 'off') return { title: 'Настроение не считается', hint: 'Анализ отключён на сервере.' };
  if (m.status === 'error') return { title: 'Модель недоступна', hint: 'Не удалось загрузить модель настроения.' };

  const total = m.positive + m.neutral + m.negative;
  if (!total) {
    return m.status === 'loading' || m.pending
      ? { title: 'Считаем настроение…', hint: 'Модель разбирает первые ответы.' }
      : { title: 'Ждём ответы', hint: 'Настроение появится с первыми ответами.' };
  }

  const avg = m.average ?? 0;
  const pos = m.positive / total;
  const neg = m.negative / total;
  const hint = `${pct(m.positive, total)} позитивных, ${pct(m.negative, total)} негативных`;

  if (pos > 0.3 && neg > 0.3) return { title: 'Мнения разделились', hint };
  if (avg > 0.5) return { title: 'Зал в восторге', hint };
  if (avg > 0.2) return { title: 'Тёплое настроение', hint };
  if (avg > -0.2) return { title: pos > neg ? 'Скорее тепло' : 'Ровное настроение', hint };
  if (avg > -0.5) return { title: 'Прохладно', hint };
  return { title: 'Зал недоволен', hint };
}

/** Формат средней оценки: «+0,42». */
export const formatScore = (s: number) => `${s > 0.005 ? '+' : s < -0.005 ? '−' : ''}${Math.abs(s).toFixed(2).replace('.', ',')}`;

/** Плавно перетекает от одного массива к другому — кривая не прыгает, а «дышит». */
export function useAnimatedArray(target: number[], duration = 700): number[] {
  const [value, setValue] = useState(target);
  const current = useRef(target);

  useEffect(() => {
    const from = current.current;
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const e = 1 - Math.pow(1 - t, 3);
      const next = target.map((v, i) => (from[i] ?? 0) + (v - (from[i] ?? 0)) * e);
      current.current = next;
      setValue(next);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration]);

  return value;
}
