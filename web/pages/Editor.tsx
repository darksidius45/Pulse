import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { DISPLAYS, LIMITS, QUESTION_TYPE_LABELS, displayOf, moodEnabled, type Poll, type Question, type QuestionType } from '../../shared/types.ts';
import { api } from '../lib/api.ts';
import { hostTokens } from '../lib/storage.ts';
import { Logo } from '../components/Logo.tsx';
import { Stage } from '../components/Stage.tsx';
import { sampleResults, type StageView } from '../components/viz/Results.tsx';
import { useSize } from '../components/viz/util.ts';

type SaveState = 'saved' | 'dirty' | 'saving' | 'error';

const uid = (n = 10) => crypto.randomUUID().replace(/-/g, '').slice(0, n);

function blankQuestion(type: QuestionType): Question {
  switch (type) {
    case 'choice':
      return {
        id: uid(), type, title: '', multiple: false, correctOptionId: null,
        options: [{ id: uid(8), label: '' }, { id: uid(8), label: '' }],
      };
    case 'wordcloud':
      return { id: uid(), type, title: '', maxEntries: 3, mood: true };
    case 'open':
      return { id: uid(), type, title: '', mood: true };
    case 'scale':
      return { id: uid(), type, title: '', min: 1, max: 5, minLabel: 'Совсем нет', maxLabel: 'Очень' };
  }
}

/** Смена типа сохраняет id и текст вопроса, остальное — по умолчанию для нового типа. */
function changeType(q: Question, type: QuestionType): Question {
  return { ...blankQuestion(type), id: q.id, title: q.title };
}

const TYPE_ICONS: Record<QuestionType, ReactNode> = {
  choice: <path d="M4 6h10M4 12h16M4 18h7" />,
  wordcloud: <path d="M3 10h6M11 10h10M5 15h10M17 15h3M7 5h8" />,
  open: <path d="M5 5h14v10H9l-4 4z" />,
  scale: <path d="M4 20V14M9 20V10M14 20V6M19 20V12" />,
};

function TypeIcon({ type }: { type: QuestionType }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {TYPE_ICONS[type]}
    </svg>
  );
}

export default function Editor() {
  const { pollId = '' } = useParams();
  const navigate = useNavigate();
  const [poll, setPoll] = useState<Poll | null>(null);
  const [selected, setSelected] = useState(0);
  const [save, setSave] = useState<SaveState>('saved');
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [previewView, setPreviewView] = useState<StageView>('results');
  const saveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latest = useRef<Poll | null>(null);

  useEffect(() => {
    api.getPoll(pollId).then((p) => { setPoll(p); latest.current = p; }).catch((e: Error) => setError(e.message));
  }, [pollId]);

  const flush = useCallback(async () => {
    clearTimeout(saveTimer.current);
    const p = latest.current;
    if (!p) return;
    setSave('saving');
    try {
      await api.savePoll(p);
      setSave((s) => (latest.current === p ? 'saved' : s));
    } catch {
      setSave('error');
    }
  }, []);

  // Автосохранение: через 600 мс после последней правки.
  const update = useCallback((fn: (p: Poll) => Poll) => {
    setPoll((p) => {
      if (!p) return p;
      const next = fn(p);
      latest.current = next;
      return next;
    });
    setSave('dirty');
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(flush, 600);
  }, [flush]);

  // Не теряем правки при закрытии вкладки.
  useEffect(() => {
    const onLeave = (e: BeforeUnloadEvent) => {
      if (save === 'dirty' || save === 'saving') e.preventDefault();
    };
    window.addEventListener('beforeunload', onLeave);
    return () => window.removeEventListener('beforeunload', onLeave);
  }, [save]);

  const questions = poll?.questions ?? [];
  const current = questions[Math.min(selected, questions.length - 1)];
  const preview = useMemo(() => (current ? sampleResults(current) : null), [current]);

  const setQuestion = (q: Question) =>
    update((p) => ({ ...p, questions: p.questions.map((x) => (x.id === q.id ? q : x)) }));

  const addQuestion = (type: QuestionType) => {
    const q = blankQuestion(type);
    const at = Math.min(selected + 1, questions.length);
    update((p) => ({ ...p, questions: [...p.questions.slice(0, at), q, ...p.questions.slice(at)] }));
    setSelected(at);
  };

  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= questions.length) return;
    update((p) => {
      const qs = [...p.questions];
      [qs[i], qs[j]] = [qs[j]!, qs[i]!];
      return { ...p, questions: qs };
    });
    setSelected(j);
  };

  const remove = (i: number) => {
    update((p) => ({ ...p, questions: p.questions.filter((_, k) => k !== i) }));
    setSelected((s) => Math.max(0, Math.min(s, questions.length - 2)));
  };

  async function present() {
    setStarting(true);
    setError(null);
    try {
      await flush();
      const s = await api.startSession(pollId);
      hostTokens.set(s.sessionId, s.hostToken);
      navigate(`/present/${s.sessionId}`);
    } catch (e) {
      setError((e as Error).message);
      setStarting(false);
    }
  }

  if (!poll) {
    return (
      <div className="min-h-screen grid place-items-center px-4 text-center">
        {error ? <p role="alert" className="font-semibold">{error}</p> : <p className="text-ink-soft">Загружаем опрос…</p>}
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col">
      <header className="sticky top-0 z-20 bg-paper/90 backdrop-blur border-b-2 border-line">
        <div className="flex items-center gap-4 px-4 sm:px-6 py-3">
          <Logo />
          <label htmlFor="poll-title" className="sr-only">Название опроса</label>
          <input
            id="poll-title"
            value={poll.title}
            onChange={(e) => update((p) => ({ ...p, title: e.target.value }))}
            className="flex-1 min-w-0 bg-transparent font-display font-semibold text-lg px-2 py-1 rounded-lg hover:bg-card focus:bg-card focus:outline-none"
            maxLength={120}
          />
          <span className="hidden sm:inline text-sm font-semibold text-ink-soft whitespace-nowrap" aria-live="polite">
            {{ saved: 'Сохранено', dirty: 'Есть правки', saving: 'Сохраняем…', error: 'Не сохранилось' }[save]}
          </span>
          <button className="btn btn-primary" onClick={present} disabled={starting || !questions.some((q) => q.title.trim())}>
            Показать залу
          </button>
        </div>
        {error && <p role="alert" className="px-6 pb-3 font-semibold text-coral">{error}</p>}
      </header>

      <div className="flex-1 grid lg:grid-cols-[17rem_1fr_23rem] min-h-0">
        {/* Список вопросов: порядок важен, поэтому номера */}
        <nav aria-label="Вопросы" className="border-b-2 lg:border-b-0 lg:border-r-2 border-line p-3 lg:overflow-y-auto">
          <ol className="flex lg:flex-col gap-2 overflow-x-auto lg:overflow-visible pb-1">
            {questions.map((q, i) => (
              <li key={q.id} className="shrink-0 w-52 lg:w-auto">
                <button
                  onClick={() => setSelected(i)}
                  aria-current={i === selected}
                  className={`w-full text-left rounded-2xl px-3 py-2.5 flex gap-3 items-start transition-colors ${
                    i === selected ? 'bg-ink text-paper' : 'hover:bg-card'
                  }`}
                >
                  <span className="font-display font-bold text-sm tabular-nums pt-0.5 w-5 shrink-0">{i + 1}</span>
                  <span className="min-w-0">
                    <span className={`flex items-center gap-1.5 text-xs font-semibold ${i === selected ? 'text-paper/70' : 'text-ink-soft'}`}>
                      <TypeIcon type={q.type} /> {QUESTION_TYPE_LABELS[q.type]}
                    </span>
                    <span className="block font-semibold text-sm leading-snug line-clamp-2 mt-0.5">
                      {q.title || <span className="opacity-50">Без текста</span>}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ol>

          <AddQuestion onAdd={addQuestion} />
        </nav>

        {/* Превью: ровно тот же слайд, что увидит зал, с примерными ответами */}
        <section aria-label="Превью слайда" className="p-4 sm:p-6 lg:p-8 flex flex-col gap-3 min-w-0 bg-paper-deep/50">
          {current ? (
            <>
              <StagePreview>
                <Stage
                  question={current}
                  payload={preview}
                  index={selected}
                  total={questions.length}
                  join={{ base: window.location.origin, code: '000000' }}
                  revealCorrect
                  view={moodEnabled(current) ? previewView : 'results'}
                />
              </StagePreview>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-ink-soft font-medium">Превью с примерными ответами. В эфире здесь будут настоящие.</p>
                {moodEnabled(current) && (
                  <div role="group" aria-label="Что показать в превью" className="flex rounded-full bg-card p-1 shadow-[0_0_0_2px_var(--color-line)] text-sm font-semibold">
                    {(['results', 'mood'] as const).map((v) => (
                      <button
                        key={v}
                        aria-pressed={previewView === v}
                        onClick={() => setPreviewView(v)}
                        className={`rounded-full px-3 py-1.5 transition-colors ${previewView === v ? 'bg-ink text-paper' : 'hover:text-cobalt'}`}
                      >
                        {v === 'results' ? 'Ответы' : 'Настроение'}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="flex-1 grid place-items-center text-center">
              <div>
                <p className="font-display font-semibold text-xl">Добавьте первый вопрос</p>
                <p className="text-ink-soft mt-1">Выберите тип слева.</p>
              </div>
            </div>
          )}
        </section>

        {/* Настройки выбранного вопроса */}
        <aside aria-label="Настройки вопроса" className="border-t-2 lg:border-t-0 lg:border-l-2 border-line p-4 sm:p-6 lg:overflow-y-auto">
          {current && (
            <QuestionForm
              key={current.id}
              q={current}
              index={selected}
              total={questions.length}
              onChange={setQuestion}
              onType={(t) => setQuestion(changeType(current, t))}
              onMove={(d) => move(selected, d)}
              onRemove={() => remove(selected)}
            />
          )}
        </aside>
      </div>
    </div>
  );
}

/** Держит пропорции 16:9 и вписывает слайд в доступное место. */
function StagePreview({ children }: { children: ReactNode }) {
  const [ref, { width, height }] = useSize<HTMLDivElement>();
  const w = Math.min(width, (height || Infinity) * (16 / 9));
  return (
    <div ref={ref} className="flex-1 min-h-[14rem] grid place-items-center">
      <div
        className="rounded-2xl overflow-hidden shadow-[0_0_0_2px_var(--color-line),0_24px_48px_-24px_rgba(28,21,70,0.35)]"
        style={{ width: w || '100%', aspectRatio: '16 / 9' }}
      >
        {children}
      </div>
    </div>
  );
}

function AddQuestion({ onAdd }: { onAdd: (t: QuestionType) => void }) {
  return (
    <div className="mt-4">
      <p className="text-xs font-bold text-ink-soft px-1 mb-2">Добавить вопрос</p>
      <div className="grid grid-cols-2 lg:grid-cols-1 gap-1.5">
        {(Object.keys(QUESTION_TYPE_LABELS) as QuestionType[]).map((t) => (
          <button
            key={t}
            onClick={() => onAdd(t)}
            className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold border-2 border-dashed border-line hover:border-ink hover:bg-card transition-colors"
          >
            <TypeIcon type={t} /> {QUESTION_TYPE_LABELS[t]}
          </button>
        ))}
      </div>
    </div>
  );
}

function Label({ htmlFor, children }: { htmlFor?: string; children: ReactNode }) {
  return <label htmlFor={htmlFor} className="block text-sm font-bold mb-1.5">{children}</label>;
}

function QuestionForm({
  q, index, total, onChange, onType, onMove, onRemove,
}: {
  q: Question;
  index: number;
  total: number;
  onChange: (q: Question) => void;
  onType: (t: QuestionType) => void;
  onMove: (dir: -1 | 1) => void;
  onRemove: () => void;
}) {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <Label htmlFor="q-type">Тип вопроса</Label>
        <select id="q-type" className="field" value={q.type} onChange={(e) => onType(e.target.value as QuestionType)}>
          {(Object.keys(QUESTION_TYPE_LABELS) as QuestionType[]).map((t) => (
            <option key={t} value={t}>{QUESTION_TYPE_LABELS[t]}</option>
          ))}
        </select>
      </div>

      <div>
        <Label htmlFor="q-title">Вопрос</Label>
        <textarea
          id="q-title"
          autoFocus={!q.title}
          rows={3}
          maxLength={LIMITS.titleLength}
          className="field resize-none font-display font-medium leading-snug"
          placeholder="Например: что вам больше всего понравилось?"
          value={q.title}
          onChange={(e) => onChange({ ...q, title: e.target.value })}
        />
      </div>

      <div>
        <Label>Вид на экране</Label>
        <div role="radiogroup" aria-label="Вид на экране" className="flex flex-wrap gap-1.5">
          {DISPLAYS[q.type].map((d) => {
            const on = displayOf(q) === d.id;
            return (
              <button
                key={d.id}
                role="radio"
                aria-checked={on}
                onClick={() => onChange({ ...q, display: d.id })}
                className={`rounded-full px-3.5 py-2 text-sm font-semibold border-2 transition-colors ${
                  on ? 'bg-ink border-ink text-paper' : 'border-line hover:border-ink'
                }`}
              >
                {d.label}
              </button>
            );
          })}
        </div>
        <p className="text-xs text-ink-soft mt-2">В эфире вид можно переключать клавишей V.</p>
      </div>

      {q.type === 'choice' && (
        <div>
          <Label>Варианты ответа</Label>
          <ul className="flex flex-col gap-2">
            {q.options.map((o, i) => (
              <li key={o.id} className="flex items-center gap-2">
                <input
                  aria-label={`Вариант ${i + 1}`}
                  className="field py-2"
                  placeholder={`Вариант ${i + 1}`}
                  maxLength={LIMITS.optionLength}
                  value={o.label}
                  onChange={(e) => onChange({ ...q, options: q.options.map((x) => (x.id === o.id ? { ...x, label: e.target.value } : x)) })}
                />
                <button
                  title={q.correctOptionId === o.id ? 'Правильный ответ' : 'Отметить как правильный'}
                  aria-pressed={q.correctOptionId === o.id}
                  onClick={() => onChange({ ...q, correctOptionId: q.correctOptionId === o.id ? null : o.id })}
                  className={`size-9 shrink-0 rounded-full grid place-items-center border-2 font-bold transition-colors ${
                    q.correctOptionId === o.id ? 'bg-teal border-teal text-white' : 'border-line text-ink-soft hover:border-teal hover:text-teal'
                  }`}
                >
                  ✓
                </button>
                <button
                  title="Удалить вариант"
                  aria-label={`Удалить вариант ${i + 1}`}
                  disabled={q.options.length <= 2}
                  onClick={() => onChange({
                    ...q,
                    options: q.options.filter((x) => x.id !== o.id),
                    correctOptionId: q.correctOptionId === o.id ? null : q.correctOptionId,
                  })}
                  className="size-9 shrink-0 rounded-full grid place-items-center text-ink-soft hover:text-coral disabled:opacity-30"
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
          <button
            className="btn btn-ghost mt-3 py-2 text-sm"
            disabled={q.options.length >= LIMITS.maxOptions}
            onClick={() => onChange({ ...q, options: [...q.options, { id: uid(8), label: '' }] })}
          >
            Добавить вариант
          </button>
          <p className="text-xs text-ink-soft mt-3 leading-relaxed">
            Отметьте правильный ответ галочкой, и вопрос станет викториной: в эфире вы сможете его подсветить.
          </p>
          <label className="flex items-center gap-2 mt-4 font-semibold text-sm cursor-pointer">
            <input type="checkbox" className="size-4 accent-[var(--color-ink)]" checked={q.multiple} onChange={(e) => onChange({ ...q, multiple: e.target.checked })} />
            Можно выбрать несколько
          </label>
        </div>
      )}

      {q.type === 'wordcloud' && (
        <div>
          <Label htmlFor="q-max">Сколько слов может прислать участник</Label>
          <select id="q-max" className="field" value={q.maxEntries} onChange={(e) => onChange({ ...q, maxEntries: Number(e.target.value) })}>
            {Array.from({ length: LIMITS.maxWordEntries }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
          <p className="text-xs text-ink-soft mt-2 leading-relaxed">
            Одинаковые слова складываются без учёта регистра и буквы «ё». Чем чаще слово, тем оно крупнее.
          </p>
          <MoodToggle q={q} onChange={onChange} />
        </div>
      )}

      {q.type === 'scale' && (
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="q-min">От</Label>
            <select id="q-min" className="field" value={q.min} onChange={(e) => onChange({ ...q, min: Number(e.target.value) })}>
              <option value={0}>0</option>
              <option value={1}>1</option>
            </select>
          </div>
          <div>
            <Label htmlFor="q-maxv">До</Label>
            <select id="q-maxv" className="field" value={q.max} onChange={(e) => onChange({ ...q, max: Number(e.target.value) })}>
              {[3, 4, 5, 7, 10].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>
          <div>
            <Label htmlFor="q-minl">Подпись слева</Label>
            <input id="q-minl" className="field py-2" maxLength={40} value={q.minLabel} onChange={(e) => onChange({ ...q, minLabel: e.target.value })} />
          </div>
          <div>
            <Label htmlFor="q-maxl">Подпись справа</Label>
            <input id="q-maxl" className="field py-2" maxLength={40} value={q.maxLabel} onChange={(e) => onChange({ ...q, maxLabel: e.target.value })} />
          </div>
        </div>
      )}

      {q.type === 'open' && (
        <p className="text-sm text-ink-soft leading-relaxed">
          Каждый участник пишет один ответ до {LIMITS.openLength} символов и может его поправить. Свежие ответы появляются на экране первыми.
        </p>
      )}
      {q.type === 'open' && <MoodToggle q={q} onChange={onChange} />}

      <div className="flex flex-wrap gap-2 pt-4 border-t-2 border-line">
        <button className="btn btn-ghost py-2 text-sm" onClick={() => onMove(-1)} disabled={index === 0}>Выше</button>
        <button className="btn btn-ghost py-2 text-sm" onClick={() => onMove(1)} disabled={index === total - 1}>Ниже</button>
        <button className="btn py-2 text-sm text-coral hover:bg-coral/10 ml-auto" onClick={onRemove}>Удалить вопрос</button>
      </div>
    </div>
  );
}

function MoodToggle({ q, onChange }: { q: Extract<Question, { type: 'wordcloud' | 'open' }>; onChange: (q: Question) => void }) {
  return (
    <div className="mt-5">
      <label className="flex items-center gap-2 font-semibold text-sm cursor-pointer">
        <input
          type="checkbox"
          className="size-4 accent-[var(--color-ink)]"
          checked={q.mood !== false}
          onChange={(e) => onChange({ ...q, mood: e.target.checked })}
        />
        Определять настроение ответов
      </label>
      <p className="text-xs text-ink-soft mt-2 leading-relaxed">
        Локальная модель оценивает каждый ответ. Позитивные окрашиваются бирюзовым, негативные — коралловым,
        внизу слайда появляется кривая настроения зала. В эфире клавиша M открывает экран настроения целиком.
      </p>
    </div>
  );
}
