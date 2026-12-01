import type { QuestionReport } from '../../shared/session-report.ts';
import { QUESTION_TYPE_LABELS } from '../../shared/types.ts';

function distribution({ question, results }: QuestionReport) {
  switch (results.type) {
    case 'choice':
      return question.type === 'choice'
        ? question.options.map((option) => ({ label: option.label, count: results.counts[option.id] ?? 0 }))
        : [];
    case 'scale':
      return Object.entries(results.histogram).map(([label, count]) => ({ label, count }));
    case 'wordcloud':
      return results.words.map((word) => ({ label: word.text, count: word.count }));
    case 'open':
      return [];
  }
}

export function QuestionReportCard({ report, number }: { report: QuestionReport; number: number }) {
  const { question, responders, results } = report;
  return (
    <article className="rounded-3xl border-2 border-line bg-card p-5 sm:p-7">
      <p className="text-sm text-ink-soft">
        Вопрос {number} · {QUESTION_TYPE_LABELS[question.type]} · Ответили {responders}
      </p>
      <h2 className="mt-1 break-words font-display text-xl font-bold">{question.title}</h2>
      {responders === 0 ? <p className="mt-4 text-ink-soft">На этот вопрос никто не ответил.</p>
        : results.type === 'open' ? (
          <ul className="mt-4 max-h-80 overflow-auto divide-y divide-line">
            {results.texts.map((text, index) => (
              <li key={index} className="whitespace-pre-wrap break-words py-2">{text}</li>
            ))}
          </ul>
        ) : (
          <>
            {results.type === 'scale' && results.average !== null && (
              <p className="mt-4 font-bold">Средняя оценка · {results.average.toLocaleString('ru-RU', { maximumFractionDigits: 2 })}</p>
            )}
            <div className="mt-4 max-h-80 overflow-auto">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 bg-card text-ink-soft">
                  <tr>
                    <th scope="col" className="py-2">{results.type === 'scale' ? 'Оценка' : results.type === 'wordcloud' ? 'Слово или фраза' : 'Вариант'}</th>
                    <th scope="col" className="py-2 text-right">{results.type === 'wordcloud' ? 'Упоминаний' : 'Ответов'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {distribution(report).map((row, index) => (
                    <tr key={index}>
                      <td className="break-words py-2 pr-4">{row.label}</td>
                      <td className="py-2 text-right font-bold tabular-nums">{row.count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
    </article>
  );
}