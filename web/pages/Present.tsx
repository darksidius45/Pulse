import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { DISPLAYS, displayOf, moodEnabled, type HostState, type ResultsPayload } from '../../shared/types.ts';
import { ACK_TIMEOUT_MS, createSocket, type PulseSocket } from '../lib/socket.ts';
import { hostTokens } from '../lib/storage.ts';
import { useJoinBase } from '../lib/joinUrl.ts';
import { JoinScreen, Stage } from '../components/Stage.tsx';
import type { StageView } from '../components/viz/Results.tsx';
import { ReactionLayer, useReactionParticles } from '../components/Reactions.tsx';

/** Скрываем панель управления, когда мышь не двигается — на проекторе она не нужна. */
function useIdle(ms: number) {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const wake = () => {
      setIdle(false);
      clearTimeout(t);
      t = setTimeout(() => setIdle(true), ms);
    };
    wake();
    window.addEventListener('mousemove', wake);
    window.addEventListener('keydown', wake);
    return () => {
      clearTimeout(t);
      window.removeEventListener('mousemove', wake);
      window.removeEventListener('keydown', wake);
    };
  }, [ms]);
  return idle;
}

export default function Present() {
  const { sessionId = '' } = useParams();
  const joinBase = useJoinBase();
  const socketRef = useRef<PulseSocket | null>(null);
  const [state, setState] = useState<HostState | null>(null);
  const [results, setResults] = useState<ResultsPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const [showJoin, setShowJoin] = useState(true);
  const [revealCorrect, setRevealCorrect] = useState(false);
  const [view, setView] = useState<StageView>('results');
  // Вид, выбранный клавишей V прямо в эфире; сбрасывается при переходе к другому вопросу.
  const [display, setDisplay] = useState<string | null>(null);
  const [hint, setHint] = useState<{ text: string; key: number } | null>(null);
  const [showReactions, setShowReactions] = useState(true);
  const reactions = useReactionParticles();
  const idle = useIdle(2500);

  const flash = useCallback((text: string) => setHint({ text, key: Date.now() }), []);
  const firstReactionsRender = useRef(true);
  useEffect(() => {
    if (firstReactionsRender.current) { firstReactionsRender.current = false; return; }
    flash(showReactions ? 'Реакции видны' : 'Реакции скрыты');
  }, [showReactions, flash]);
  useEffect(() => {
    if (!hint) return;
    const t = setTimeout(() => setHint(null), 1400);
    return () => clearTimeout(t);
  }, [hint]);

  useEffect(() => {
    const token = hostTokens.get(sessionId);
    if (!token) {
      setError('Эту сессию запустили в другом браузере. Управлять ей можно только оттуда.');
      return;
    }
    const socket = createSocket();
    socketRef.current = socket;

    let lastIndex: number | undefined;
    const applyState = (next: HostState) => {
      const index = next.session.currentIndex;
      if (index !== lastIndex) {
        if (index > 0 || lastIndex !== undefined) setShowJoin(false);
        setRevealCorrect(false);
        setView('results');
        setDisplay(null);
        lastIndex = index;
      }
      setState(next);
      setResults(next.results);
    };

    // После переподключения сервер не помнит комнаты — входим заново.
    socket.on('connect', () => {
      socket.timeout(ACK_TIMEOUT_MS).emit('host:join', { sessionId, hostToken: token }, (err, res) => {
        if (err) {
          if (socket.connected) socket.io.engine.close();
          return;
        }
        if (!res.ok) return setError(res.error);
        applyState(res.data!);
        setError(null);
        setConnected(true);
      });
    });
    socket.on('disconnect', () => setConnected(false));
    socket.on('host:state', applyState);
    socket.on('results', setResults);
    socket.on('participants', (n) => setState((s) => (s ? { ...s, participants: n } : s)));
    socket.on('reactions', reactions.burst);
    socket.connect();

    return () => {
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    };
  }, [sessionId, reactions.burst]);

  const send = connected && socketRef.current?.connected ? socketRef.current : null;
  const session = state?.session;
  const index = session?.currentIndex ?? 0;
  const total = state?.questions.length ?? 0;

  const goto = useCallback((i: number) => {
    if (!send?.connected || i < 0 || i >= total) return;
    setRevealCorrect(false);
    setView('results');
    setDisplay(null);
    setShowJoin(false);
    send.emit('host:goto', { index: i });
  }, [send, total]);

  /** Следующий вид вывода для текущего вопроса — по кругу. */
  const cycleDisplay = useCallback(() => {
    const q = state?.questions[index];
    if (!q) return;
    const list = DISPLAYS[q.type];
    const current = list.findIndex((d) => d.id === displayOf(q, display));
    const next = list[(current + 1) % list.length]!;
    setDisplay(next.id);
    setView('results');
    setShowJoin(false);
    flash(next.label);
  }, [state, index, display, flash]);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen().catch(() => {});
  };

  const endSession = () => {
    if (confirm('Завершить сессию? Участники больше не смогут отвечать.')) send?.emit('host:end');
  };

  useEffect(() => {
    if (!session) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      switch (e.key) {
        case 'ArrowRight': case 'PageDown': case ' ':
          e.preventDefault();
          if (showJoin) setShowJoin(false); else goto(index + 1);
          break;
        case 'ArrowLeft': case 'PageUp':
          e.preventDefault(); goto(index - 1); break;
        case 'q': case 'й': setShowJoin((v) => !v); break;
        case 'h': case 'р': send?.emit('host:results', { visible: !session.resultsVisible }); break;
        case 'l': case 'д': send?.emit('host:voting', { open: !session.votingOpen }); break;
        case 'c': case 'с': setRevealCorrect((v) => !v); break;
        case 'm': case 'ь':
          if (moodEnabled(state!.questions[index]!)) setView((v) => (v === 'mood' ? 'results' : 'mood'));
          break;
        case 'v': case 'м': cycleDisplay(); break;
        case 'r': case 'к': setShowReactions((v) => !v); break;
        case 'f': case 'а': toggleFullscreen(); break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [session, state, index, showJoin, goto, send, cycleDisplay, flash]);

  if (error) {
    return (
      <div className="min-h-screen grid place-items-center px-4 text-center">
        <div>
          <p role="alert" className="font-display font-semibold text-xl max-w-lg">{error}</p>
          <Link to="/" className="btn btn-ghost mt-6">На главную</Link>
        </div>
      </div>
    );
  }

  if (!state || !session) {
    return <div className="min-h-screen grid place-items-center text-ink-soft">Подключаемся к сессии…</div>;
  }

  if (session.status === 'ended') {
    return (
      <div className="min-h-screen grid place-items-center px-4 text-center">
        <div>
          <p className="font-display font-bold text-3xl">Сессия завершена</p>
          <p className="text-ink-soft mt-2">«{session.title}» — ответы сохранены.</p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link to={`/results/${session.id}`} className="btn btn-primary">Посмотреть итоги</Link>
            <Link to="/" className="btn btn-ghost">К опросам</Link>
          </div>
        </div>
      </div>
    );
  }

  const question = state.questions[index]!;
  const join = { base: joinBase, code: session.code };
  const isQuiz = question.type === 'choice' && !!question.correctOptionId;

  return (
    <div className="fixed inset-0 bg-paper" style={{ cursor: idle ? 'none' : 'auto' }}>
      {showJoin ? (
        <JoinScreen join={join} title={session.title} participants={state.participants} />
      ) : (
        <Stage
          question={question}
          payload={results}
          index={index}
          total={total}
          join={join}
          resultsVisible={session.resultsVisible}
          revealCorrect={revealCorrect}
          view={view}
          display={display}
        />
      )}

      {showReactions && <ReactionLayer particles={reactions.particles} onDone={reactions.remove} />}

      {hint && (
        <div key={hint.key} role="status" className="hint-flash absolute top-[42%] left-1/2 rounded-full bg-ink text-paper px-6 py-3 font-display font-semibold text-lg pointer-events-none">
          {hint.text}
        </div>
      )}

      {!connected && (
        <div role="status" className="absolute top-4 left-1/2 -translate-x-1/2 rounded-full bg-coral text-white px-4 py-2 font-semibold text-sm">
          Нет связи с сервером, переподключаемся…
        </div>
      )}

      {/* Панель ведущего */}
      <div
        className={`absolute bottom-4 left-1/2 -translate-x-1/2 transition-all duration-300 ${idle ? 'opacity-0 translate-y-4 pointer-events-none' : 'opacity-100'}`}
      >
        <div className="flex items-center gap-1 rounded-full bg-ink text-paper p-1.5 shadow-[0_12px_40px_-12px_rgba(28,21,70,0.6)]">
          <Ctl label="Предыдущий вопрос (←)" onClick={() => goto(index - 1)} disabled={!send || (index === 0 && !showJoin)}>
            <path d="M15 5l-7 7 7 7" />
          </Ctl>
          <span className="px-2 font-display font-semibold text-sm tabular-nums min-w-14 text-center">
            {showJoin ? 'QR' : `${index + 1} / ${total}`}
          </span>
          <Ctl label="Следующий вопрос (→)" onClick={() => (showJoin ? setShowJoin(false) : goto(index + 1))} disabled={!showJoin && (!send || index >= total - 1)}>
            <path d="M9 5l7 7-7 7" />
          </Ctl>
          <Sep />
          <Ctl label="Экран с QR-кодом (Q)" active={showJoin} onClick={() => setShowJoin((v) => !v)}>
            <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM14 18h2" />
          </Ctl>
          <Ctl
            label={session.votingOpen ? 'Закрыть голосование (L)' : 'Открыть голосование (L)'}
            disabled={!send}
            active={!session.votingOpen}
            onClick={() => send?.emit('host:voting', { open: !session.votingOpen })}
          >
            {session.votingOpen
              ? <path d="M7 11V8a5 5 0 0 1 9.6-2M5 11h14v9H5z" />
              : <path d="M7 11V8a5 5 0 0 1 10 0v3M5 11h14v9H5z" />}
          </Ctl>
          <Ctl
            label={session.resultsVisible ? 'Скрыть результаты (H)' : 'Показать результаты (H)'}
            disabled={!send}
            active={!session.resultsVisible}
            onClick={() => send?.emit('host:results', { visible: !session.resultsVisible })}
          >
            {session.resultsVisible
              ? <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" />
              : <path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4M6.6 6.6A17 17 0 0 0 2 12s3.6 7 10 7a9.8 9.8 0 0 0 5.4-1.6" />}
          </Ctl>
          <Ctl label={`Сменить вид: ${DISPLAYS[question.type].find((d) => d.id === displayOf(question, display))?.label} (V)`} onClick={cycleDisplay}>
            <path d="M4 5h7v6H4zM13 5h7v3h-7zM13 10h7v9h-7zM4 13h7v6H4z" />
          </Ctl>
          <Ctl
            label={showReactions ? 'Скрыть реакции (R)' : 'Показать реакции (R)'}
            active={!showReactions}
            onClick={() => setShowReactions((v) => !v)}
          >
            <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />
          </Ctl>
          {moodEnabled(question) && (
            <Ctl label="Настроение зала (M)" active={view === 'mood'} onClick={() => { setShowJoin(false); setView((v) => (v === 'mood' ? 'results' : 'mood')); }}>
              <path d="M2 18c3 0 4-9 7-9s3.5 6 6 6 3-8 7-8" />
            </Ctl>
          )}
          {isQuiz && (
            <Ctl label="Подсветить правильный ответ (C)" active={revealCorrect} onClick={() => setRevealCorrect((v) => !v)}>
              <path d="M5 12l5 5L20 7" />
            </Ctl>
          )}
          <Ctl
            label="Очистить ответы на этот вопрос"
            disabled={!send}
            onClick={() => confirm('Удалить все ответы на этот вопрос?') && send?.emit('host:reset', { questionId: question.id })}
          >
            <path d="M4 12a8 8 0 1 0 2.3-5.7M4 4v4h4" />
          </Ctl>
          <Ctl label="Во весь экран (F)" onClick={toggleFullscreen}>
            <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
          </Ctl>
          <Sep />
          <span className="px-2 text-sm font-semibold tabular-nums whitespace-nowrap" title="Подключено участников">
            <span className="opacity-60">в зале</span> {state.participants}
          </span>
          <button disabled={!send} onClick={endSession} className="rounded-full px-3 py-2 text-sm font-bold hover:bg-coral transition-colors">
            Завершить
          </button>
        </div>
        {!session.votingOpen && !showJoin && (
          <p className="text-center mt-2 text-sm font-semibold text-ink-soft">Голосование закрыто</p>
        )}
      </div>
    </div>
  );
}

function Ctl({ label, onClick, disabled, active, children }: {
  label: string; onClick: () => void; disabled?: boolean; active?: boolean; children: ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      aria-pressed={active}
      className={`size-10 rounded-full grid place-items-center transition-colors disabled:opacity-30 ${active ? 'bg-saffron text-ink' : 'hover:bg-white/15'}`}
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {children}
      </svg>
    </button>
  );
}

const Sep = () => <span className="w-px h-6 bg-white/20 mx-1" aria-hidden />;
