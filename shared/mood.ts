import { NEUTRAL_BAND, type MoodStatus, type MoodSummary } from './types.ts';

const MAX_SCORES = 600;

/**
 * Сводка настроения по набору оценок. Оценка идёт с весом — сколько раз прислали это слово.
 * Общая для сервера и превью в редакторе.
 */
export function summarizeMood(status: MoodStatus, samples: { score: number | null; weight: number }[]): MoodSummary {
  const summary: MoodSummary = { status, scores: [], average: null, positive: 0, neutral: 0, negative: 0, pending: 0 };
  let sum = 0;
  let n = 0;
  for (const { score, weight } of samples) {
    if (score === null) {
      summary.pending += weight;
      continue;
    }
    if (score > NEUTRAL_BAND) summary.positive += weight;
    else if (score < -NEUTRAL_BAND) summary.negative += weight;
    else summary.neutral += weight;
    sum += score * weight;
    n += weight;
    for (let i = 0; i < weight && summary.scores.length < MAX_SCORES; i++) summary.scores.push(Math.round(score * 1000) / 1000);
  }
  summary.average = n ? sum / n : null;
  return summary;
}
