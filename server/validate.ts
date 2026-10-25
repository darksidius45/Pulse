import { nanoid } from 'nanoid';
import { DISPLAYS, LIMITS, type AnswerValue, type Question, type QuestionType } from '../shared/types.ts';

const str = (v: unknown, max: number, fallback = ''): string =>
  typeof v === 'string' ? v.trim().slice(0, max) : fallback;

const int = (v: unknown, min: number, max: number, fallback: number): number => {
  const n = typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : fallback;
  return Math.min(max, Math.max(min, n));
};

/** Приводит вопросы из редактора к допустимому виду. Неизвестные типы отбрасываются. */
export function sanitizeQuestions(input: unknown): Question[] {
  if (!Array.isArray(input)) return [];
  const out: Question[] = [];
  for (const raw of input.slice(0, 100)) {
    if (!raw || typeof raw !== 'object') continue;
    const q = raw as Record<string, unknown>;
    const id = str(q.id, 32) || nanoid(10);
    const title = str(q.title, LIMITS.titleLength);
    const display = (type: QuestionType) => {
      const options = DISPLAYS[type] as readonly { id: string }[];
      return options.some((d) => d.id === q.display) ? (q.display as string) : options[0]!.id;
    };
    switch (q.type) {
      case 'choice': {
        const options = (Array.isArray(q.options) ? q.options : [])
          .slice(0, LIMITS.maxOptions)
          .map((o) => ({
            id: str((o as Record<string, unknown>)?.id, 32) || nanoid(8),
            label: str((o as Record<string, unknown>)?.label, LIMITS.optionLength),
          }));
        const correct = str(q.correctOptionId, 32);
        out.push({
          id, type: 'choice', title, options, display: display('choice'),
          multiple: q.multiple === true,
          correctOptionId: options.some((o) => o.id === correct) ? correct : null,
        });
        break;
      }
      case 'wordcloud':
        out.push({ id, type: 'wordcloud', title, display: display('wordcloud'), maxEntries: int(q.maxEntries, 1, LIMITS.maxWordEntries, 3), mood: q.mood !== false });
        break;
      case 'open':
        out.push({ id, type: 'open', title, display: display('open'), mood: q.mood !== false });
        break;
      case 'scale': {
        const min = int(q.min, 0, 1, 1);
        const max = int(q.max, min + 1, 10, 5);
        out.push({
          id, type: 'scale', title, min, max, display: display('scale'),
          minLabel: str(q.minLabel, 40), maxLabel: str(q.maxLabel, 40),
        });
        break;
      }
    }
  }
  return out;
}

/** Нормализация слова для облака: регистр, ё/е, пробелы и пунктуация по краям. */
export function wordKey(word: string): string {
  return word
    .toLocaleLowerCase('ru')
    .replace(/ё/g, 'е')
    .replace(/\s+/g, ' ')
    .replace(/^[\p{P}\p{S}\s]+|[\p{P}\p{S}\s]+$/gu, '');
}

/**
 * Проверяет ответ против вопроса. Для облака слов новые слова
 * добавляются к предыдущим, пока не исчерпан лимит.
 */
export function validateAnswer(
  q: Question,
  value: AnswerValue,
  previous: AnswerValue | null,
): { ok: true; value: AnswerValue } | { ok: false; error: string } {
  if (!value || value.type !== q.type) return { ok: false, error: 'Ответ не подходит к вопросу' };

  switch (q.type) {
    case 'choice': {
      if (value.type !== 'choice' || !Array.isArray(value.optionIds)) break;
      const valid = new Set(q.options.map((o) => o.id));
      const ids = [...new Set(value.optionIds)].filter((id) => valid.has(id));
      if (!ids.length) return { ok: false, error: 'Выберите вариант' };
      if (!q.multiple && ids.length > 1) return { ok: false, error: 'Можно выбрать только один вариант' };
      return { ok: true, value: { type: 'choice', optionIds: ids } };
    }
    case 'wordcloud': {
      if (value.type !== 'wordcloud' || !Array.isArray(value.words)) break;
      const prev = previous?.type === 'wordcloud' ? previous.words : [];
      const seen = new Set(prev.map(wordKey));
      const fresh: string[] = [];
      for (const w of value.words) {
        if (typeof w !== 'string') continue;
        const clean = w.trim().replace(/\s+/g, ' ').slice(0, LIMITS.wordLength);
        const key = wordKey(clean);
        if (!key || seen.has(key)) continue;
        seen.add(key);
        fresh.push(clean);
      }
      const words = [...prev, ...fresh].slice(0, q.maxEntries);
      if (words.length === prev.length) {
        return { ok: false, error: prev.length >= q.maxEntries ? 'Лимит слов исчерпан' : 'Введите новое слово' };
      }
      return { ok: true, value: { type: 'wordcloud', words } };
    }
    case 'open': {
      if (value.type !== 'open' || typeof value.text !== 'string') break;
      const text = value.text.trim().slice(0, LIMITS.openLength);
      if (!text) return { ok: false, error: 'Напишите ответ' };
      return { ok: true, value: { type: 'open', text } };
    }
    case 'scale': {
      if (value.type !== 'scale' || typeof value.value !== 'number') break;
      const v = Math.round(value.value);
      if (v < q.min || v > q.max) return { ok: false, error: 'Значение вне шкалы' };
      return { ok: true, value: { type: 'scale', value: v } };
    }
  }
  return { ok: false, error: 'Неверный формат ответа' };
}
