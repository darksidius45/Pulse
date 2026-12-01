import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { SessionReport } from '../../shared/session-report.ts';
import { Logo } from '../components/Logo.tsx';
import { QuestionReportCard } from '../components/QuestionReportCard.tsx';
import { api } from '../lib/api.ts';

const dateFormat = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'long', timeStyle: 'short' });

export default function SessionResults() {
  const { sessionId = '' } = useParams();
  return <ReportPage key={sessionId} sessionId={sessionId} />;
}

function ReportPage({ sessionId }: { sessionId: string }) {
  const [report, setReport] = useState<SessionReport | null>(null);
  const [error, setError] = useState('');
  const [exportError, setExportError] = useState('');
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    api.sessionReport(sessionId, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setReport(data); })
      .catch((cause: Error) => { if (!controller.signal.aborted) setError(cause.message); });
    return () => controller.abort();
  }, [sessionId]);

  async function downloadCsv() {
    setDownloading(true);
    setExportError('');
    try {
      const file = await api.sessionReportCsv(sessionId);
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = `pulse-${sessionId}.csv`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) {
      setExportError(cause instanceof Error ? cause.message : 'Не удалось скачать CSV');
    } finally {
      setDownloading(false);
    }
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-8">
      <header className="mb-10 flex items-center justify-between gap-4">
        <Logo />
        <Link to="/" className="btn btn-ghost">К опросам</Link>
      </header>
      {error && <p role="alert" className="rounded-2xl bg-card p-5">{error}</p>}
      {!error && !report && <p role="status">Загружаем итоги…</p>}
      {report && (
        <>
          <p className="text-ink-soft">Итоги сессии · {dateFormat.format(report.startedAt)}</p>
          <h1 className="mt-2 break-words font-display text-3xl font-bold">{report.title}</h1>
          <div className="my-6 flex flex-wrap items-end justify-between gap-6">
            <dl className="flex flex-wrap gap-8">
              <div><dt className="text-ink-soft">Ответили хотя бы раз</dt><dd className="text-3xl font-bold">{report.respondentCount}</dd></div>
              <div><dt className="text-ink-soft">Сохранено ответов</dt><dd className="text-3xl font-bold">{report.answerCount}</dd></div>
            </dl>
            <button type="button" className="btn btn-primary" onClick={downloadCsv} disabled={downloading}>
              {downloading ? 'Готовим файл…' : 'Скачать ответы в CSV'}
            </button>
          </div>
          {exportError && <p role="alert" className="mb-4 text-ink">{exportError}</p>}
          <div className="grid gap-4">
            {report.questions.map((item, index) => (
              <QuestionReportCard key={item.question.id} report={item} number={index + 1} />
            ))}
          </div>
        </>
      )}
    </main>
  );
}