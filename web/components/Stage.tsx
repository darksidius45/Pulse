import { QRCodeSVG } from 'qrcode.react';
import type { Question, ResultsPayload } from '../../shared/types.ts';
import { Results, type StageView } from './viz/Results.tsx';
import { MoodCurve } from './viz/MoodCurve.tsx';
import { moodVerdict } from './viz/mood.ts';
import { AnimatedNumber } from './viz/util.ts';
import { prettyHost } from '../lib/joinUrl.ts';

export interface JoinInfo {
  base: string;
  code: string;
}

export const formatCode = (code: string) => `${code.slice(0, 3)} ${code.slice(3)}`;

const answersWord = (n: number) => {
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return 'ответ';
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return 'ответа';
  return 'ответов';
};

/**
 * Слайд в том виде, в каком его видит зал. Размеры заданы в единицах контейнера (cqw/cqh),
 * поэтому один и тот же компонент работает и на проекторе, и в маленьком превью редактора.
 */
export function Stage({
  question, payload, index, total, join, resultsVisible = true, revealCorrect = false, view = 'results', display,
}: {
  question: Question;
  payload: ResultsPayload | null;
  index: number;
  total: number;
  join?: JoinInfo;
  resultsVisible?: boolean;
  revealCorrect?: boolean;
  view?: StageView;
  display?: string | null;
}) {
  const own = payload?.questionId === question.id ? payload : null;
  const responders = own?.responders ?? 0;
  const mood = own && 'mood' in own.results ? own.results.mood : undefined;
  const showStrip = mood && resultsVisible && view === 'results' && mood.status !== 'off';

  return (
    <div className="relative w-full h-full bg-paper text-ink overflow-hidden" style={{ containerType: 'size' }}>
      <div className="absolute inset-0 flex flex-col px-[4cqw] pt-[3.5cqh] pb-[3cqh]">
        <header className="flex items-start justify-between gap-[3cqw]">
          <div className="min-w-0">
            <p className="font-display font-semibold text-ink-soft text-[clamp(0.7rem,1.3cqw,1.2rem)] tabular-nums">
              {index + 1} / {total}
            </p>
            <h1 className="mt-[1.2cqh] font-display font-bold leading-[1.08] tracking-tight text-balance text-[clamp(1.2rem,3.9cqw,4.6rem)] line-clamp-3">
              {question.title || <span className="text-ink-soft">Текст вопроса</span>}
            </h1>
          </div>
          {join && (
            <div className="shrink-0 flex items-center gap-[1.2cqw] rounded-[1.6cqw] bg-card px-[1.2cqw] py-[1cqw] shadow-[0_0_0_2px_var(--color-line)]">
              <div className="text-right">
                <p className="text-ink-soft font-semibold text-[clamp(0.6rem,1cqw,1rem)] leading-tight">
                  {prettyHost(join.base)}
                </p>
                <p className="font-display font-black tabular-nums tracking-wide text-[clamp(1rem,2.6cqw,3rem)] leading-none mt-[0.5cqh]">
                  {formatCode(join.code)}
                </p>
              </div>
              <QRCodeSVG
                value={`${join.base}/j/${join.code}`}
                bgColor="transparent"
                fgColor="#1c1546"
                className="w-[7.5cqw] h-[7.5cqw] min-w-12 min-h-12"
                aria-label="QR-код для подключения"
              />
            </div>
          )}
        </header>

        <main className="relative flex-1 min-h-0 mt-[3cqh]">
          {resultsVisible ? (
            <Results question={question} payload={payload} revealCorrect={revealCorrect} view={view} display={display} />
          ) : (
            <div className="h-full grid place-items-center">
              <p className="font-display font-semibold text-ink-soft text-[clamp(1rem,2.4cqw,2.4rem)]">
                Результаты скрыты до конца голосования
              </p>
            </div>
          )}
        </main>

        <footer className="flex items-end justify-between gap-[3cqw] mt-[2cqh] font-semibold text-ink-soft text-[clamp(0.7rem,1.3cqw,1.3rem)] tabular-nums">
          <span className="flex items-center gap-2">
            <span className="inline-block size-[0.6em] rounded-full bg-coral live-dot" aria-hidden />
            <AnimatedNumber value={responders} /> {answersWord(responders)}
          </span>
          {/* Компактная кривая настроения: полный экран настроения открывается клавишей M */}
          {showStrip && (
            <span className="flex items-end gap-[1.2cqw]">
              <span className="text-right leading-tight">{moodVerdict(mood).title}</span>
              <span className="block w-[16cqw] h-[4.5cqh] min-w-20 min-h-6">
                <MoodCurve mood={mood} />
              </span>
            </span>
          )}
        </footer>
      </div>
    </div>
  );
}

/** Крупный QR на весь экран — для начала сессии, когда все подключаются. */
export function JoinScreen({ join, title, participants }: { join: JoinInfo; title: string; participants: number }) {
  return (
    <div className="w-full h-full bg-ink text-paper grid place-items-center" style={{ containerType: 'size' }}>
      <div className="grid grid-cols-[auto_1fr] items-center gap-[6cqw] px-[6cqw] max-w-[170cqh] w-full">
        <div className="rounded-[2.5cqw] bg-paper p-[2.5cqh]">
          <QRCodeSVG value={`${join.base}/j/${join.code}`} bgColor="transparent" fgColor="#1c1546" className="w-[min(52cqh,36cqw)] h-[min(52cqh,36cqw)]" />
        </div>
        <div>
          <p className="font-display font-semibold text-[clamp(1rem,2.2cqw,2rem)] opacity-70">{title}</p>
          <p className="mt-[4cqh] text-[clamp(1rem,1.8cqw,1.8rem)] font-semibold">Отсканируйте код или зайдите на</p>
          <p className="font-display font-bold text-[clamp(1.2rem,2.8cqw,3rem)] text-saffron whitespace-nowrap">{prettyHost(join.base)}</p>
          <p className="mt-[3cqh] text-[clamp(1rem,1.8cqw,1.8rem)] font-semibold">и введите код</p>
          <p className="font-display font-black tabular-nums text-[clamp(2.5rem,8cqw,9rem)] leading-none tracking-wide whitespace-nowrap">
            {formatCode(join.code)}
          </p>
          <p className="mt-[4cqh] text-[clamp(0.9rem,1.6cqw,1.6rem)] opacity-70 tabular-nums">
            Подключились: <AnimatedNumber value={participants} />
          </p>
        </div>
      </div>
    </div>
  );
}
