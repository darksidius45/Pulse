import { displayOf, moodEnabled, type Question, type Results as ResultsData, type ResultsPayload } from '../../../shared/types.ts';
import { summarizeMood } from '../../../shared/mood.ts';
import { ChoiceBars } from './ChoiceBars.tsx';
import { ChoiceColumns } from './ChoiceColumns.tsx';
import { ChoiceDonut } from './ChoiceDonut.tsx';
import { ChoiceDots } from './ChoiceDots.tsx';
import { OpenSpotlight } from './OpenSpotlight.tsx';
import { ScaleDots } from './ScaleDots.tsx';
import { ScaleGauge } from './ScaleGauge.tsx';
import { WordBubbles } from './WordBubbles.tsx';
import { WordRanking } from './WordRanking.tsx';
import { MoodView } from './MoodView.tsx';
import { OpenWall } from './OpenWall.tsx';
import { ScaleChart } from './ScaleChart.tsx';
import { WordCloud } from './WordCloud.tsx';

export type StageView = 'results' | 'mood';

/** Выбирает визуализацию по типу вопроса и виду вывода. */
export function Results({
  question, payload, revealCorrect = false, compact = false, view = 'results', display,
}: {
  question: Question;
  payload: ResultsPayload | null;
  revealCorrect?: boolean;
  compact?: boolean;
  view?: StageView;
  /** Вид, временно выбранный ведущим в эфире; иначе — из настроек вопроса. */
  display?: string | null;
}) {
  const mode = displayOf(question, display);
  const results = payload?.questionId === question.id ? payload.results : emptyResults(question);
  const responders = payload?.questionId === question.id ? payload.responders : 0;
  // Красим по тональности, только когда модель работает: иначе всё было бы бледным.
  const byMood = moodEnabled(question) && 'mood' in results && !!results.mood
    && results.mood.status !== 'off' && results.mood.status !== 'error';

  if (view === 'mood' && (results.type === 'wordcloud' || results.type === 'open') && results.mood) {
    return <MoodView results={results} />;
  }

  if (!responders && !compact && question.type !== 'choice' && question.type !== 'scale') {
    return (
      <div className="h-full grid place-items-center text-center">
        <p className="font-display font-semibold text-[clamp(1.2rem,2.4cqw,2.2rem)] text-ink-soft">
          Ждём первые ответы
        </p>
      </div>
    );
  }

  if (question.type === 'choice' && results.type === 'choice') {
    const props = { question, data: results, responders, revealCorrect };
    if (mode === 'columns') return <ChoiceColumns {...props} />;
    if (mode === 'donut') return <ChoiceDonut {...props} />;
    if (mode === 'dots') return <ChoiceDots {...props} />;
    return <ChoiceBars {...props} compact={compact} />;
  }
  if (question.type === 'wordcloud' && results.type === 'wordcloud') {
    if (mode === 'bubbles') return <WordBubbles data={results} byMood={byMood} />;
    if (mode === 'list') return <WordRanking data={results} byMood={byMood} />;
    return <WordCloud data={results} byMood={byMood} />;
  }
  if (question.type === 'open' && results.type === 'open') {
    if (mode === 'spotlight') return <OpenSpotlight data={results} byMood={byMood} />;
    return <OpenWall data={results} compact={compact} byMood={byMood} />;
  }
  if (question.type === 'scale' && results.type === 'scale') {
    if (mode === 'gauge') return <ScaleGauge question={question} data={results} />;
    if (mode === 'dots') return <ScaleDots question={question} data={results} />;
    return <ScaleChart question={question} data={results} compact={compact} />;
  }
  return null;
}

export function emptyResults(q: Question): ResultsData {
  const mood = moodEnabled(q) ? summarizeMood('ready', []) : undefined;
  switch (q.type) {
    case 'choice': return { type: 'choice', counts: Object.fromEntries(q.options.map((o) => [o.id, 0])) };
    case 'wordcloud': return { type: 'wordcloud', words: [], mood };
    case 'open': return { type: 'open', items: [], mood };
    case 'scale': return { type: 'scale', histogram: {}, average: null };
  }
}

const SAMPLE_WORDS: [string, number, number][] = [
  ['вдохновение', 12, 0.9], ['кофе', 10, 0.1], ['драйв', 9, 0.8], ['команда', 8, 0.4], ['идея', 7, 0.5],
  ['энергия', 6, 0.7], ['устал', 5, -0.7], ['польза', 4, 0.6], ['долго', 3, -0.5], ['практика', 3, 0.2],
  ['люди', 2, 0.1], ['скучно', 2, -0.8], ['юмор', 1, 0.6],
];
const SAMPLE_TEXTS: [string, number][] = [
  ['Больше живых примеров', 0.1],
  ['Отличный темп, спасибо!', 0.9],
  ['Хочу запись выступления', 0.2],
  ['Было затянуто под конец', -0.6],
  ['Слайды огонь', 0.8],
];

/** Правдоподобные данные для превью в редакторе — чтобы было видно, как будет выглядеть экран. */
export function sampleResults(q: Question): ResultsPayload {
  const base = { questionId: q.id };
  const withMood = moodEnabled(q);
  switch (q.type) {
    case 'choice': {
      const weights = [12, 7, 4, 9, 3, 5, 2, 6, 1, 8];
      const counts = Object.fromEntries(q.options.map((o, i) => [o.id, weights[i % weights.length]!]));
      return { ...base, responders: Object.values(counts).reduce((a, b) => a + b, 0), results: { type: 'choice', counts } };
    }
    case 'wordcloud': {
      const words = SAMPLE_WORDS.map(([text, count, s]) => ({ text, count, sentiment: withMood ? s : null }));
      return {
        ...base, responders: 24,
        results: {
          type: 'wordcloud', words,
          mood: withMood ? summarizeMood('ready', words.map((w) => ({ score: w.sentiment, weight: w.count }))) : undefined,
        },
      };
    }
    case 'open': {
      const items = SAMPLE_TEXTS.map(([text, s], i) => ({ id: `s${i}`, text, at: i, sentiment: withMood ? s : null }));
      return {
        ...base, responders: items.length,
        results: {
          type: 'open', items,
          mood: withMood ? summarizeMood('ready', items.map((it) => ({ score: it.sentiment, weight: 1 }))) : undefined,
        },
      };
    }
    case 'scale': {
      const histogram: Record<number, number> = {};
      let sum = 0, n = 0;
      for (let v = q.min; v <= q.max; v++) {
        const t = (v - q.min) / (q.max - q.min);
        const c = Math.round(2 + 10 * Math.exp(-((t - 0.72) ** 2) / 0.08));
        histogram[v] = c;
        sum += v * c;
        n += c;
      }
      return { ...base, responders: n, results: { type: 'scale', histogram, average: sum / n } };
    }
  }
}
