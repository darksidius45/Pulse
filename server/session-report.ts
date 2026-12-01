import type { QuestionReport, SessionReport } from '../shared/session-report.ts';
import { aggregate } from './aggregate.ts';
import { getReportTotals, responses, type SessionRecord } from './db.ts';

export function buildSessionReport(session: SessionRecord): SessionReport {
  const questions = session.questions.map((question): QuestionReport => {
    const rows = responses.forQuestion(session.id, question.id);
    const { responders, results } = aggregate(question, rows, undefined, 'report');
    return {
      question,
      responders,
      results: results.type === 'open'
        ? { type: 'open', texts: results.items.map((item) => item.text) }
        : results,
    };
  });

  return {
    sessionId: session.id,
    title: session.title,
    ...getReportTotals(session.id),
    questions,
  };
}