import { useEffect, useRef, useState } from 'react';

export const PALETTE = ['var(--data-1)', 'var(--data-2)', 'var(--data-3)', 'var(--data-4)', 'var(--data-5)', 'var(--data-6)'];

/** Стабильный хэш строки — чтобы у слова всегда был один и тот же цвет и наклон. */
export function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Детерминированный ГПСЧ: одинаковые данные дают одинаковую раскладку. */
export function seeded(seed: number): () => number {
  let a = seed || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Плавно догоняет целевое значение — для счётчиков и процентов. */
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

/** С перелётом и возвратом — для стрелок и указателей, чтобы движение ощущалось физическим. */
export const easeOutBack = (t: number) => 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2);

export function useAnimatedNumber(target: number, duration = 600, ease: (t: number) => number = easeOutCubic): number {
  const [value, setValue] = useState(target);
  const from = useRef(target);

  useEffect(() => {
    const start = performance.now();
    const initial = from.current;
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = ease(t);
      const v = initial + (target - initial) * eased;
      from.current = v;
      setValue(v);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration]);

  return value;
}

/** Размер элемента; обновляется при ресайзе. */
export function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const { width, height } = entry.contentRect;
      setSize((s) => (Math.abs(s.width - width) < 1 && Math.abs(s.height - height) < 1 ? s : { width, height }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

export function AnimatedNumber({ value, format = (n) => String(Math.round(n)) }: { value: number; format?: (n: number) => string }) {
  return format(useAnimatedNumber(value));
}

/** Цвет оценки: коралловый → шафрановый → бирюзовый. Через середину, чтобы не было грязного смешения. */
export function scaleColor(t: number): string {
  if (t <= 0.5) return `color-mix(in oklab, var(--color-saffron) ${Math.round(t * 200)}%, var(--color-coral))`;
  return `color-mix(in oklab, var(--color-teal) ${Math.round((t - 0.5) * 200)}%, var(--color-saffron))`;
}
