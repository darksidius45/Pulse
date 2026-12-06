import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { LIMITS, type AnswerValue, type AudienceState, type PublicQuestion } from '../../shared/types.ts';
import { ACK_TIMEOUT_MS, createSocket, type PulseSocket } from '../lib/socket.ts';
import { participantId } from '../lib/storage.ts';
import { Logo } from '../components/Logo.tsx';
import { ReactionBar } from '../components/Reactions.tsx';
import { PALETTE, scaleColor } from '../components/viz/util.ts';

export default function Join() {
  const { code } = useParams();
  return code ? <Live key={code} code={code} /> : <CodeForm />;
}

function Shell({ children, title }: { children: ReactNode; title?: string }) {
  return (
    <div className="min-h-dvh flex flex-col max-w-md mx-auto px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <header className="flex items-center justify-between gap-3 py-4">
        <Logo />
        {title && <span className="text-sm font-semibold text-ink-soft truncate">{title}</span>}
      </header>
      {children}
    </div>
  );
}

function CodeForm({ error }: { error?: string }) {
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const digits = code.replace(/\D/g, '').slice(0, 6);
  return (
    <Shell>
      <form
        className="flex-1 flex flex-col justify-center gap-4 -mt-16"
        onSubmit={(e) => { e.preventDefault(); if (digits.length === 6) navigate(`/j/${digits}`); }}
      >
        <label htmlFor="join-code" className="font-display font-bold text-3xl leading-tight">Введите код с экрана</label>
        <input
          id="join-code"
          autoFocus
          inputMode="numeric"
          autoComplete="one-time-code"
          className="field text-center font-display text-4xl tracking-[0.3em] py-4"
          placeholder="000 000"
          value={digits.length > 3 ? `${digits.slice(0, 3)} ${digits.slice(3)}` : digits}
          onChange={(e) => setCode(e.target.value)}
        />
        {error && <p role="alert" className="font-semibold text-coral">{error}</p>}
        <button className="btn btn-primary py-4 text-lg" disabled={digits.length !== 6}>Подключиться</button>
      </form>
    </Shell>
  );
}

function Live({ code }: { code: string }) {
  const socketRef = useRef<PulseSocket | null>(null);
  const [state, setState] = useState<AudienceState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    const socket = createSocket();
    socketRef.current = socket;
    const pid = participantId();
    let sessionId: string | undefined;
    socket.on('connect', () => {
      socket.timeout(ACK_TIMEOUT_MS).emit('audience:join', { code, participantId: pid, sessionId }, (err, res) => {
        if (err) {
          if (socket.connected) socket.io.engine.close();
          return;
        }
        if (!res.ok) return setError(res.error);
        sessionId = res.data!.sessionId;
        setState(res.data!);
        setError(null);
        setConnected(true);
      });
    });
    socket.on('disconnect', () => setConnected(false));
    socket.on('audience:state', setState);
    socket.connect();
    return () => {
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    };
  }, [code]);

  if (error) return <CodeForm error={error} />;
  if (!state) return <Shell><p className="flex-1 grid place-items-center text-ink-soft">Подключаемся…</p></Shell>;

  if (state.status === 'ended') {
    return (
      <Shell title={state.title}>
        <div className="flex-1 flex flex-col justify-center -mt-16">
          <p className="font-display font-bold text-3xl">Спасибо за ответы!</p>
          <p className="text-ink-soft mt-2 text-lg">Сессия завершена.</p>
        </div>
      </Shell>
    );
  }

  const answer = (value: AnswerValue) =>
    new Promise<string | null>((resolve) => {
      const socket = socketRef.current;
      if (!connected || !socket?.connected) return resolve('Дождитесь переподключения');
      const questionId = state.question?.id;
      if (!questionId) return resolve('Нет активного вопроса');
      socket.timeout(ACK_TIMEOUT_MS).emit('audience:answer', { questionId, value }, (err, res) => {
        if (err) {
          // Сервер мог сохранить ответ до обрыва. При повторном входе придёт сохранённое состояние.
          if (socket.connected) socket.io.engine.close();
          return resolve('Не удалось подтвердить отправку. Проверьте ответ после переподключения.');
        }
        if (!res.ok) return resolve(res.error);
        setState((s) => (s?.question?.id === questionId ? { ...s, myAnswer: res.data! } : s));
        navigator.vibrate?.(12);
        resolve(null);
      });
    });

  return (
    <Shell title={state.title}>
      {!connected && (
        <p role="status" className="rounded-2xl bg-coral text-white px-4 py-2 font-semibold text-sm mb-3">Нет связи, переподключаемся…</p>
      )}
      {state.question ? (
        <>
          {/* Прогресс: вопросы — это последовательность, поэтому точки по порядку */}
          <div className="flex gap-1.5 mb-5" aria-label={`Вопрос ${state.index + 1} из ${state.total}`}>
            {Array.from({ length: state.total }, (_, i) => (
              <span key={i} className={`h-1.5 flex-1 rounded-full ${i < state.index ? 'bg-ink/40' : i === state.index ? 'bg-ink' : 'bg-line'}`} />
            ))}
          </div>
          <h1 className="font-display font-bold text-[1.6rem] leading-tight text-balance">{state.question.title}</h1>
          <div className="mt-6 flex-1 flex flex-col">
            {state.votingOpen ? (
              <AnswerForm key={state.question.id} q={state.question} mine={state.myAnswer} onAnswer={answer} disabled={!connected} />
            ) : (
              <Notice title="Голосование закрыто">Смотрите результаты на экране.</Notice>
            )}
          </div>
        </>
      ) : (
        <Notice title="Ждём начала">Вопрос появится, когда ведущий его откроет.</Notice>
      )}
      {/* Место под панель реакций, чтобы она не закрывала кнопку «Отправить» */}
      <div className="h-24 shrink-0" aria-hidden />
      <ReactionBar disabled={!connected} onReact={(emoji) => socketRef.current?.volatile.emit('audience:react', { emoji })} />
    </Shell>
  );
}

function Notice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-3xl bg-card px-5 py-6 shadow-[0_0_0_2px_var(--color-line)]">
      <p className="font-display font-semibold text-lg">{title}</p>
      <p className="text-ink-soft mt-1">{children}</p>
    </div>
  );
}

function AnswerForm({ q, mine, onAnswer, disabled }: {
  disabled: boolean;
  q: PublicQuestion;
  mine: AnswerValue | null;
  onAnswer: (v: AnswerValue) => Promise<string | null>;
}) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!disabled) setError(null);
  }, [disabled]);

  const submit = async (v: AnswerValue) => {
    setBusy(true);
    setError(null);
    const err = await onAnswer(v);
    setBusy(false);
    setError(err);
    return !err;
  };

  const body = (() => {
    switch (q.type) {
      case 'choice': return <ChoiceForm q={q} mine={mine?.type === 'choice' ? mine : null} busy={busy} submit={submit} />;
      case 'wordcloud': return <WordsForm q={q} mine={mine?.type === 'wordcloud' ? mine : null} busy={busy} submit={submit} />;
      case 'open': return <OpenForm mine={mine?.type === 'open' ? mine : null} busy={busy} submit={submit} />;
      case 'scale': return <ScaleForm q={q} mine={mine?.type === 'scale' ? mine : null} busy={busy} submit={submit} />;
    }
  })();

  return (
    <>
      <fieldset disabled={disabled} className="contents">{body}</fieldset>
      {error && <p role="alert" className="mt-3 font-semibold text-coral">{error}</p>}
    </>
  );
}

type Submit = (v: AnswerValue) => Promise<boolean>;

function Sent({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="pop-in flex items-center gap-2 font-semibold text-teal">
      <span className="size-6 rounded-full bg-teal text-white grid place-items-center text-sm" aria-hidden>✓</span>
      {children}
    </p>
  );
}

function ChoiceForm({ q, mine, busy, submit }: {
  q: Extract<PublicQuestion, { type: 'choice' }>; mine: Extract<AnswerValue, { type: 'choice' }> | null; busy: boolean; submit: Submit;
}) {
  const [picked, setPicked] = useState<string[]>(mine?.optionIds ?? []);
  const changed = picked.join() !== (mine?.optionIds ?? []).join();

  const toggle = (id: string) =>
    setPicked((p) => (q.multiple ? (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]) : [id]));

  return (
    <div className="flex flex-col gap-3">
      {q.multiple && <p className="text-sm font-semibold text-ink-soft -mt-2">Можно выбрать несколько</p>}
      {q.options.map((o, i) => {
        const on = picked.includes(o.id);
        const color = PALETTE[i % PALETTE.length];
        return (
          <button
            key={o.id}
            onClick={() => toggle(o.id)}
            aria-pressed={on}
            className="text-left rounded-2xl px-5 py-4 font-bold text-lg border-[3px] transition-all active:scale-[0.98]"
            style={{
              borderColor: color,
              background: on ? color : 'var(--color-card)',
              color: on ? 'white' : 'var(--color-ink)',
            }}
          >
            {o.label || `Вариант ${i + 1}`}
          </button>
        );
      })}
      <div className="mt-3">
        {mine && !changed ? (
          <Sent>Голос принят. Можно передумать и выбрать другой вариант.</Sent>
        ) : (
          <button className="btn btn-primary w-full py-4 text-lg" disabled={!picked.length || busy} onClick={() => submit({ type: 'choice', optionIds: picked })}>
            {mine ? 'Изменить ответ' : 'Отправить'}
          </button>
        )}
      </div>
    </div>
  );
}

function WordsForm({ q, mine, busy, submit }: {
  q: Extract<PublicQuestion, { type: 'wordcloud' }>; mine: Extract<AnswerValue, { type: 'wordcloud' }> | null; busy: boolean; submit: Submit;
}) {
  const [word, setWord] = useState('');
  const sent = mine?.words ?? [];
  const left = q.maxEntries - sent.length;

  return (
    <div className="flex flex-col gap-4">
      {left > 0 ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await submit({ type: 'wordcloud', words: [word] })) setWord('');
          }}
        >
          <label htmlFor="word" className="text-sm font-semibold text-ink-soft">
            {sent.length ? `Можно добавить ещё ${left}` : q.maxEntries > 1 ? `До ${q.maxEntries} слов, по одному` : 'Одно слово или короткая фраза'}
          </label>
          <input
            id="word"
            autoFocus
            enterKeyHint="send"
            autoComplete="off"
            maxLength={LIMITS.wordLength}
            className="field text-xl py-4"
            placeholder="Ваше слово"
            value={word}
            onChange={(e) => setWord(e.target.value)}
          />
          <button className="btn btn-primary py-4 text-lg" disabled={!word.trim() || busy}>Отправить</button>
        </form>
      ) : (
        <Sent>Все слова отправлены — смотрите на экран.</Sent>
      )}
      {sent.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="Ваши слова">
          {sent.map((w, i) => (
            <li key={w} className="pop-in rounded-full px-4 py-2 font-display font-semibold text-white" style={{ background: PALETTE[i % PALETTE.length] }}>
              {w}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function OpenForm({ mine, busy, submit }: {
  mine: Extract<AnswerValue, { type: 'open' }> | null; busy: boolean; submit: Submit;
}) {
  const [text, setText] = useState(mine?.text ?? '');
  const [editing, setEditing] = useState(!mine);

  if (mine && !editing) {
    return (
      <div className="flex flex-col gap-4">
        <blockquote className="rounded-2xl bg-card px-5 py-4 font-semibold text-lg shadow-[0_0_0_2px_var(--color-line)]">{mine.text}</blockquote>
        <Sent>Ответ на экране.</Sent>
        <button className="btn btn-ghost self-start" onClick={() => setEditing(true)}>Изменить ответ</button>
      </div>
    );
  }

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await submit({ type: 'open', text })) setEditing(false);
      }}
    >
      <label htmlFor="open" className="sr-only">Ваш ответ</label>
      <textarea
        id="open"
        autoFocus
        rows={4}
        maxLength={LIMITS.openLength}
        className="field text-lg resize-none"
        placeholder="Напишите, что думаете"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <div className="flex items-center justify-between text-sm text-ink-soft font-semibold tabular-nums">
        <span>{text.length} / {LIMITS.openLength}</span>
      </div>
      <button className="btn btn-primary py-4 text-lg" disabled={!text.trim() || busy}>{mine ? 'Сохранить' : 'Отправить'}</button>
    </form>
  );
}

function ScaleForm({ q, mine, busy, submit }: {
  q: Extract<PublicQuestion, { type: 'scale' }>; mine: Extract<AnswerValue, { type: 'scale' }> | null; busy: boolean; submit: Submit;
}) {
  const [value, setValue] = useState<number | null>(mine?.value ?? null);
  const values = Array.from({ length: q.max - q.min + 1 }, (_, i) => q.min + i);
  const changed = value !== (mine?.value ?? null);

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.min(values.length, 6)}, minmax(0, 1fr))` }}>
        {values.map((v) => {
          const t = (v - q.min) / (q.max - q.min);
          const color = scaleColor(t);
          const on = value === v;
          return (
            <button
              key={v}
              onClick={() => setValue(v)}
              aria-pressed={on}
              className="aspect-square rounded-2xl font-display font-bold text-2xl border-[3px] transition-all active:scale-95"
              style={{ borderColor: color, background: on ? color : 'var(--color-card)', color: on ? 'white' : 'var(--color-ink)' }}
            >
              {v}
            </button>
          );
        })}
      </div>
      {(q.minLabel || q.maxLabel) && (
        <div className="flex justify-between text-sm font-semibold text-ink-soft">
          <span>{q.min} — {q.minLabel}</span>
          <span>{q.max} — {q.maxLabel}</span>
        </div>
      )}
      {mine && !changed ? (
        <Sent>Оценка принята.</Sent>
      ) : (
        <button className="btn btn-primary py-4 text-lg" disabled={value === null || busy} onClick={() => value !== null && submit({ type: 'scale', value })}>
          {mine ? 'Изменить оценку' : 'Отправить'}
        </button>
      )}
    </div>
  );
}
