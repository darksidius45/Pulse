import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { PollSummary } from '../../shared/types.ts';
import { api } from '../lib/api.ts';
import { hostTokens } from '../lib/storage.ts';
import { Logo } from '../components/Logo.tsx';

const dateFmt = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

const plural = (n: number, one: string, few: string, many: string) => {
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
};

export default function Home() {
  const navigate = useNavigate();
  const [polls, setPolls] = useState<PollSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    api.listPolls().then(setPolls).catch((e: Error) => setError(e.message));
  }, []);

  async function createPoll() {
    setBusy('new');
    try {
      const poll = await api.createPoll();
      navigate(`/edit/${poll.id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  }

  async function present(pollId: string) {
    setBusy(pollId);
    try {
      const s = await api.startSession(pollId);
      hostTokens.set(s.sessionId, s.hostToken);
      navigate(`/present/${s.sessionId}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  }

  async function remove(p: PollSummary) {
    if (!confirm(`Удалить опрос «${p.title}»?`)) return;
    await api.deletePoll(p.id);
    setPolls((list) => list?.filter((x) => x.id !== p.id) ?? null);
  }

  function join(e: { preventDefault(): void }) {
    e.preventDefault();
    const digits = code.replace(/\D/g, '');
    if (digits.length === 6) navigate(`/j/${digits}`);
  }

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-8 py-8 sm:py-12">
      <header className="flex items-center justify-between gap-4">
        <Logo />
        <form onSubmit={join} className="flex items-center gap-2">
          <label htmlFor="code" className="sr-only">Код сессии</label>
          <input
            id="code"
            inputMode="numeric"
            autoComplete="off"
            placeholder="Код из 6 цифр"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            className="field w-36 sm:w-44 py-2 text-center tracking-widest"
          />
          <button className="btn btn-ghost py-2.5" disabled={code.replace(/\D/g, '').length !== 6}>
            Войти
          </button>
        </form>
      </header>

      <section className="mt-14 sm:mt-20 grid gap-8 sm:grid-cols-[1.4fr_1fr] items-end">
        <h1 className="font-display font-bold text-[clamp(2.2rem,6vw,4.2rem)] leading-[1.02] tracking-tight text-balance">
          Спросите зал&nbsp;— и&nbsp;покажите ответы, пока они&nbsp;приходят
        </h1>
        <div className="flex flex-col gap-4 sm:pb-2">
          <p className="text-ink-soft text-lg leading-relaxed max-w-sm">
            Соберите вопросы, выведите экран на проектор. Зрители сканируют QR-код и отвечают с телефонов.
          </p>
          <div>
            <button className="btn btn-primary text-base px-6 py-3.5" onClick={createPoll} disabled={busy === 'new'}>
              Создать опрос
            </button>
          </div>
        </div>
      </section>

      <section className="mt-16">
        <h2 className="font-display font-semibold text-lg mb-4">Ваши опросы</h2>

        {error && <p role="alert" className="mb-4 rounded-2xl bg-coral/15 text-ink px-4 py-3 font-semibold">{error}</p>}

        {polls === null && !error && <p className="text-ink-soft">Загружаем…</p>}

        {polls?.length === 0 && (
          <div className="rounded-3xl border-2 border-dashed border-line px-6 py-10 text-center">
            <p className="font-semibold">Пока ни одного опроса.</p>
            <p className="text-ink-soft mt-1">Создайте первый — в нём уже будут два вопроса для примера.</p>
          </div>
        )}

        {!!polls?.length && <ul className="divide-y-2 divide-line border-y-2 border-line">
          {polls.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-x-6 gap-y-3 py-4">
              <button
                onClick={() => navigate(`/edit/${p.id}`)}
                className="flex-1 min-w-[12rem] text-left group"
              >
                <span className="block font-bold text-lg group-hover:text-cobalt transition-colors">{p.title}</span>
                <span className="text-sm text-ink-soft">
                  {p.questionCount} {plural(p.questionCount, 'вопрос', 'вопроса', 'вопросов')}, изменён {dateFmt.format(p.updatedAt)}
                </span>
              </button>
              <div className="flex items-center gap-2">
                <button className="btn btn-ghost" onClick={() => navigate(`/edit/${p.id}`)}>Редактировать</button>
                <button
                  className="btn btn-primary"
                  onClick={() => present(p.id)}
                  disabled={busy === p.id || p.questionCount === 0}
                >
                  Показать
                </button>
                <button
                  className="btn px-3 text-ink-soft hover:text-coral"
                  onClick={() => remove(p)}
                  aria-label={`Удалить «${p.title}»`}
                  title="Удалить"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg>
                </button>
              </div>
            </li>
          ))}
        </ul>}
      </section>
    </div>
  );
}
