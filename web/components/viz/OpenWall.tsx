import type { OpenResults } from '../../../shared/types.ts';
import { PALETTE, hash } from './util.ts';
import { moodColor } from './mood.ts';

/** Стена ответов: свежие сверху, у каждой карточки свой лёгкий наклон. Цвет полосы — по хэшу или по тональности. */
export function OpenWall({ data, compact = false, byMood = false }: { data: OpenResults; compact?: boolean; byMood?: boolean }) {
  return (
    <div className="w-full h-full overflow-hidden [mask-image:linear-gradient(to_bottom,black_80%,transparent)]">
      <ul className={compact ? 'columns-2 gap-2' : 'columns-[18rem] gap-5'}>
        {data.items.map((item) => {
          const h = hash(item.id);
          const tilt = ((h % 7) - 3) * 0.35;
          return (
            <li
              key={item.id}
              className={`pop-in break-inside-avoid bg-card rounded-2xl border-l-[6px] shadow-[0_1px_0_var(--color-line)] ${compact ? 'mb-2 px-2 py-1.5 text-[10px]' : 'mb-5 px-5 py-4 text-[clamp(1rem,1.6cqw,1.5rem)]'} font-semibold leading-snug`}
              style={{
                borderColor: byMood ? moodColor(item.sentiment) : PALETTE[h % PALETTE.length],
                rotate: `${tilt}deg`,
                transition: 'border-color 900ms ease',
              }}
            >
              {item.text}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
