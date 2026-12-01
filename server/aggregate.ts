import { moodEnabled, type MoodStatus, type Question, type Results, type ResultsPayload } from '../shared/types.ts';
import { summarizeMood } from '../shared/mood.ts';
import type { ResponseRow } from './db.ts';
import { wordKey } from './validate.ts';

/** Откуда брать тональность. Если не передано — анализ настроения для вопроса выключен. */
export interface MoodSource {
  status: MoodStatus;
  lookup(text: string): number | null;
}

/** Превращает сырые ответы в агрегат для визуализации. */
export function aggregate(
  q: Question,
  rows: ResponseRow[],
  mood?: MoodSource,
  scope: 'live' | 'report' = 'live',
): ResultsPayload {
  const source = mood && moodEnabled(q) ? mood : undefined;
  return { questionId: q.id, responders: rows.length, results: build(q, rows, source, scope) };
}

function build(
  q: Question,
  rows: ResponseRow[],
  mood: MoodSource | undefined,
  scope: 'live' | 'report',
): Results {
  switch (q.type) {
    case 'choice': {
      const counts: Record<string, number> = Object.fromEntries(q.options.map((o) => [o.id, 0]));
      for (const r of rows) {
        if (r.value.type !== 'choice') continue;
        for (const id of r.value.optionIds) if (id in counts) counts[id]! += 1;
      }
      return { type: 'choice', counts };
    }

    case 'wordcloud': {
      // Считаем по нормализованному ключу, показываем самую частую форму написания.
      const byKey = new Map<string, { count: number; forms: Map<string, number> }>();
      for (const r of rows) {
        if (r.value.type !== 'wordcloud') continue;
        for (const w of r.value.words) {
          const key = wordKey(w);
          if (!key) continue;
          const form = w.trim().toLocaleLowerCase('ru');
          const entry = byKey.get(key) ?? { count: 0, forms: new Map() };
          entry.count += 1;
          entry.forms.set(form, (entry.forms.get(form) ?? 0) + 1);
          byKey.set(key, entry);
        }
      }
      const all = [...byKey.values()]
        .map((e) => {
          const text = [...e.forms.entries()].sort((a, b) => b[1] - a[1])[0]![0];
          return { text, count: e.count, sentiment: mood ? mood.lookup(text) : null };
        })
        .sort((a, b) => b.count - a.count || a.text.localeCompare(b.text));
      return {
        type: 'wordcloud',
                words: scope === 'report' ? all : all.slice(0, 120),
        // Настроение считаем по всем словам, а не только по тем, что влезли в облако.
        mood: mood && summarizeMood(mood.status, all.map((w) => ({ score: w.sentiment, weight: w.count }))),
      };
    }

    case 'open': {
      const answers = rows
        .filter((r) => r.value.type === 'open')
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .map((r) => {
          const text = r.value.type === 'open' ? r.value.text : '';
          return { id: `${r.participantId}:${r.updatedAt}`, text, at: r.updatedAt, sentiment: mood ? mood.lookup(text) : null };
        });
      return {
        type: 'open',
                items: scope === 'report' ? answers : answers.slice(0, 60),
        mood: mood && summarizeMood(mood.status, answers.map((a) => ({ score: a.sentiment, weight: 1 }))),
      };
    }

    case 'scale': {
      const histogram: Record<number, number> = {};
      for (let v = q.min; v <= q.max; v++) histogram[v] = 0;
      let sum = 0;
      let n = 0;
      for (const r of rows) {
        if (r.value.type !== 'scale') continue;
        histogram[r.value.value] = (histogram[r.value.value] ?? 0) + 1;
        sum += r.value.value;
        n += 1;
      }
      return { type: 'scale', histogram, average: n ? sum / n : null };
    }
  }
}
