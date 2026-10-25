import { NEUTRAL_BAND, type OpenResults, type WordCloudResults } from '../../../shared/types.ts';
import { MoodCurve } from './MoodCurve.tsx';
import { formatScore, moodColor, moodVerdict } from './mood.ts';
import { AnimatedNumber } from './util.ts';

/**
 * Экран настроения зала: вердикт словами, доли по классам, кривая распределения
 * и примеры — самые тёплые и самые холодные ответы.
 */
export function MoodView({ results }: { results: WordCloudResults | OpenResults }) {
  const mood = results.mood;
  if (!mood) return null;

  const verdict = moodVerdict(mood);
  const total = mood.positive + mood.neutral + mood.negative;
  const rows = [
    { label: 'Позитив', value: mood.positive, color: moodColor(1) },
    { label: 'Нейтрально', value: mood.neutral, color: moodColor(0) },
    { label: 'Негатив', value: mood.negative, color: moodColor(-1) },
  ];

  return (
    <div className="h-full grid grid-cols-[minmax(0,0.85fr)_minmax(0,1.6fr)] gap-[4cqw]">
      <div className="flex flex-col justify-center min-w-0">
        <p
          className="font-display font-bold leading-[1.02] tracking-tight text-balance text-[clamp(1.5rem,4.6cqw,5rem)] transition-colors duration-700"
          style={{ color: mood.average === null ? 'var(--color-ink)' : moodColor(mood.average) }}
        >
          {verdict.title}
        </p>
        <p className="mt-[1.5cqh] font-semibold text-ink-soft text-[clamp(0.85rem,1.5cqw,1.5rem)]">{verdict.hint}</p>

        <ul className="mt-[4cqh] flex flex-col gap-[1.4cqh]">
          {rows.map((r) => (
            <li key={r.label} className="grid grid-cols-[1fr_auto] items-center gap-x-[1cqw] gap-y-[0.6cqh] text-[clamp(0.8rem,1.4cqw,1.4rem)] font-semibold">
              <span>{r.label}</span>
              <span className="font-display tabular-nums"><AnimatedNumber value={r.value} /></span>
              <span className="col-span-2 h-[clamp(6px,1cqh,12px)] rounded-full bg-paper-deep overflow-hidden">
                <span
                  className="block h-full rounded-full"
                  style={{ width: `${total ? (r.value / total) * 100 : 0}%`, background: r.color, transition: 'width 700ms cubic-bezier(0.2, 0.8, 0.2, 1)' }}
                />
              </span>
            </li>
          ))}
        </ul>

        {mood.average !== null && (
          <p className="mt-[3cqh] text-ink-soft font-semibold text-[clamp(0.75rem,1.2cqw,1.2rem)] tabular-nums">
            Средняя тональность <span className="text-ink font-display"><AnimatedNumber value={mood.average} format={formatScore} /></span> по шкале от −1 до +1
          </p>
        )}
        {mood.pending > 0 && (
          <p className="mt-[1cqh] text-ink-soft text-[clamp(0.7rem,1.1cqw,1.1rem)]">Ещё {mood.pending} в обработке</p>
        )}
      </div>

      <div className="flex flex-col min-h-0 min-w-0">
        <div className="flex-1 min-h-0 pt-[2cqh]">
          <MoodCurve mood={mood} axis />
        </div>
        <Highlights results={results} />
      </div>
    </div>
  );
}

/** Самые тёплые и самые холодные ответы — чтобы за кривой были видны живые слова. */
function Highlights({ results }: { results: WordCloudResults | OpenResults }) {
  const all =
    results.type === 'wordcloud'
      ? results.words.map((w) => ({ text: w.text, s: w.sentiment, weight: w.count }))
      : results.items.map((i) => ({ text: i.text, s: i.sentiment, weight: 1 }));
  // Одинаковые ответы склеиваем: повтор — это вес, а не ещё одна карточка.
  const byText = new Map<string, { key: string; text: string; s: number; weight: number }>();
  for (const x of all) {
    if (x.s === null) continue;
    const key = x.text.trim().toLocaleLowerCase('ru');
    const prev = byText.get(key);
    if (prev) prev.weight += x.weight;
    else byText.set(key, { key, text: x.text, s: x.s, weight: x.weight });
  }
  const scored = [...byText.values()];

  // Сначала самые выраженные, при равенстве — самые частые.
  const warm = scored.filter((x) => x.s > NEUTRAL_BAND).sort((a, b) => b.weight - a.weight || b.s - a.s);
  const cold = scored.filter((x) => x.s < -NEUTRAL_BAND).sort((a, b) => b.weight - a.weight || a.s - b.s);
  const limit = results.type === 'wordcloud' ? 6 : 2;

  if (!warm.length && !cold.length) return null;

  return (
    <div className="grid grid-cols-2 gap-[3cqw] mt-[3cqh]">
      {[
        { title: 'Теплее всего', list: warm },
        { title: 'Холоднее всего', list: cold },
      ].map(({ title, list }) => (
        <div key={title} className="min-w-0">
          <p className="font-semibold text-ink-soft text-[clamp(0.75rem,1.2cqw,1.2rem)] mb-[1cqh]">{title}</p>
          {list.length === 0 ? (
            <p className="text-ink-soft/70 text-[clamp(0.75rem,1.2cqw,1.2rem)]">Пока нет</p>
          ) : results.type === 'wordcloud' ? (
            <ul className="flex flex-wrap gap-[0.6cqw]">
              {list.slice(0, limit).map((x) => (
                <li
                  key={x.key}
                  className="pop-in rounded-full px-[1cqw] py-[0.5cqh] font-display font-semibold text-white text-[clamp(0.75rem,1.3cqw,1.4rem)]"
                  style={{ background: moodColor(x.s) }}
                >
                  {x.text}
                </li>
              ))}
            </ul>
          ) : (
            <ul className="flex flex-col gap-[1cqh]">
              {list.slice(0, limit).map((x) => (
                <li
                  key={x.key}
                  className="pop-in bg-card rounded-[1cqw] border-l-[5px] px-[1.2cqw] py-[1cqh] font-semibold leading-snug line-clamp-2 text-[clamp(0.75rem,1.3cqw,1.35rem)]"
                  style={{ borderColor: moodColor(x.s) }}
                >
                  {x.text}
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}
    </div>
  );
}
