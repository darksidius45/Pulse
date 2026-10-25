/**
 * Логистическая регрессия на три класса (негатив, нейтрально, позитив) поверх эмбеддингов.
 * Обучается за доли секунды на размеченных примерах из seed.ts, поэтому веса не храним.
 */

const CLASSES = [-1, 0, 1] as const;

export interface Classifier {
  /** Вероятности [негатив, нейтрально, позитив]. */
  probs(x: Float32Array | number[]): [number, number, number];
  /** Тональность в [-1, 1]: P(позитив) − P(негатив). */
  score(x: Float32Array | number[]): number;
}

function softmax(z: number[]): number[] {
  const m = Math.max(...z);
  const e = z.map((v) => Math.exp(v - m));
  const s = e.reduce((a, b) => a + b, 0);
  return e.map((v) => v / s);
}

export function train(
  xs: (Float32Array | number[])[],
  labels: number[],
  { epochs = 300, lr = 0.1, l2 = 1e-2 } = {},
): Classifier {
  const dim = xs[0]!.length;
  const k = CLASSES.length;

  // Эмбеддинги близки друг к другу (косинус ~0.8 даже у далёких фраз),
  // поэтому центрируем и масштабируем каждую координату — иначе обучение еле движется.
  const mean = new Float64Array(dim);
  const std = new Float64Array(dim);
  for (const x of xs) for (let i = 0; i < dim; i++) mean[i]! += x[i]! / xs.length;
  for (const x of xs) for (let i = 0; i < dim; i++) std[i]! += (x[i]! - mean[i]!) ** 2 / xs.length;
  for (let i = 0; i < dim; i++) std[i] = Math.sqrt(std[i]!) || 1;
  const standardize = (x: ArrayLike<number>) => {
    const out = new Float64Array(dim);
    for (let i = 0; i < dim; i++) out[i] = (x[i]! - mean[i]!) / std[i]!;
    return out;
  };
  const zs = xs.map(standardize);
  const W = Array.from({ length: k }, () => new Float64Array(dim));
  const b = new Float64Array(k);
  const ys = labels.map((l) => CLASSES.indexOf(l as (typeof CLASSES)[number]));

  // Классы могут быть несбалансированы — взвешиваем примеры обратно частоте.
  const freq = CLASSES.map((_, c) => ys.filter((y) => y === c).length || 1);
  const weight = ys.map((y) => xs.length / (k * freq[y]!));

  const logits = (x: ArrayLike<number>) =>
    W.map((w, c) => {
      let s = b[c]!;
      for (let i = 0; i < dim; i++) s += w[i]! * x[i]!;
      return s;
    });

  for (let epoch = 0; epoch < epochs; epoch++) {
    const gW = Array.from({ length: k }, () => new Float64Array(dim));
    const gb = new Float64Array(k);
    for (let n = 0; n < xs.length; n++) {
      const x = zs[n]!;
      const p = softmax(logits(x));
      for (let c = 0; c < k; c++) {
        const d = (p[c]! - (ys[n] === c ? 1 : 0)) * weight[n]!;
        gb[c]! += d;
        const g = gW[c]!;
        for (let i = 0; i < dim; i++) g[i]! += d * x[i]!;
      }
    }
    for (let c = 0; c < k; c++) {
      const w = W[c]!, g = gW[c]!;
      for (let i = 0; i < dim; i++) w[i]! -= lr * (g[i]! / xs.length + l2 * w[i]!);
      b[c]! -= (lr * gb[c]!) / xs.length;
    }
  }

  const probs = (x: ArrayLike<number>) => softmax(logits(standardize(x))) as [number, number, number];
  return {
    probs,
    score: (x) => {
      const [neg, , pos] = probs(x);
      return pos - neg;
    },
  };
}
