import { QUESTION_TYPE_LABELS, type AnswerValue, type Question } from '../shared/types.ts';
import { responses, type SessionRecord } from './db.ts';

function answerText(question: Question, value: AnswerValue): string {
  switch (value.type) {
    case 'open': return value.text;
    case 'scale': return String(value.value);
    case 'wordcloud': return value.words.join(' | ');
    case 'choice': {
      if (question.type !== 'choice') throw new Error('Тип ответа не совпал с вопросом');
      return value.optionIds
        .map((id) => question.options.find((option) => option.id === id)?.label ?? id)
        .join(' | ');
    }
  }
}

function csvCell(value: string): string {
  const asText = /^\s*[=+@\-＝＋＠－]/u.test(value) || /^[\t\r\n]/u.test(value);
  const escaped = value.replaceAll('"', '""');
  return `"${asText ? "'" : ''}${escaped}"`;
}

export function buildSessionCsv(session: SessionRecord): string {
  const lines: string[] = [];
  const participantNumbers = new Map<string, number>();
  const addLine = (cells: string[]) => lines.push(cells.map(csvCell).join(';'));
  addLine(['№ вопроса', 'Вопрос', 'Тип', 'Участник', 'Ответ', 'Обновлено (UTC)']);

  for (const [index, question] of session.questions.entries()) {
    for (const row of responses.forQuestion(session.id, question.id)) {
      const number = participantNumbers.get(row.participantId) ?? participantNumbers.size + 1;
      participantNumbers.set(row.participantId, number);
      addLine([
        String(index + 1), question.title, QUESTION_TYPE_LABELS[question.type],
        String(number), answerText(question, row.value), new Date(row.updatedAt).toISOString(),
      ]);
    }
  }

  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}