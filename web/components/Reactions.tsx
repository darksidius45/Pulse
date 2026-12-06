import { useCallback, useRef, useState, type CSSProperties } from 'react';
import { REACTIONS, type Reaction } from '../../shared/types.ts';

interface Particle {
  id: number;
  emoji: string;
  style: CSSProperties;
}

const MAX_PARTICLES = 120;
/** По умолчанию реакции всплывают в у правого края экрана и не закрывают результаты. */
const RIGHT_BAND: [number, number] = [88, 98];
/** Размер эмодзи в cqw: минимум и разброс. На проекторе — доли большого экрана. */
const SCREEN_SIZE: [number, number] = [2.2, 1.8];

/**
 * Частицы-реакции. Каждая всплывает снизу вверх и покачивается из стороны в сторону;
 * траектория задана CSS-переменными, поэтому анимацию целиком ведёт браузер, без JS на каждом кадре.
 */
export function useReactionParticles(band: [number, number] = RIGHT_BAND, size: [number, number] = SCREEN_SIZE) {
  const [from, to] = band;
  const [minSize, sizeRange] = size;
  const [particles, setParticles] = useState<Particle[]>([]);
  const nextId = useRef(0);

  const burst = useCallback((batch: readonly string[]) => {
    const fresh = batch.map((emoji, i) => {
      const dur = 2.8 + Math.random() * 1.6;
      return {
        id: nextId.current++,
        emoji,
        style: {
          left: `${from + Math.random() * (to - from)}%`,
          '--sway': `${(Math.random() < 0.5 ? -1 : 1) * (1.5 + Math.random() * 3)}cqw`,
          '--size': `${minSize + Math.random() * sizeRange}cqw`,
          animationDuration: `${dur}s`,
          // Пачку растягиваем во времени, чтобы реакции не взлетали строем.
          animationDelay: `${(i / Math.max(1, batch.length)) * 0.6}s`,
        } as CSSProperties,
      };
    });
    setParticles((p) => [...p, ...fresh].slice(-MAX_PARTICLES));
  }, [from, to, minSize, sizeRange]);

  const remove = useCallback((id: number) => setParticles((p) => p.filter((x) => x.id !== id)), []);

  return { particles, burst, remove };
}

export function ReactionLayer({ particles, onDone }: { particles: Particle[]; onDone: (id: number) => void }) {
  return (
    <div className="absolute inset-0 pointer-events-none overflow-hidden" style={{ containerType: 'size' }} aria-hidden>
      {particles.map((p) => (
        <span key={p.id} className="reaction-float" style={p.style} onAnimationEnd={() => onDone(p.id)}>
          {p.emoji}
        </span>
      ))}
    </div>
  );
}

const FULL_WIDTH: [number, number] = [4, 96];
// Слой на телефоне узкий (ширина экрана), поэтому эмодзи крупнее в долях.
const PHONE_SIZE: [number, number] = [7, 3];

/** Панель реакций на телефоне участника. Нажатие сразу показывает всплывающую реакцию у кнопки. */
export function ReactionBar({ onReact, disabled }: { onReact: (r: Reaction) => void; disabled: boolean }) {
  const { particles, burst, remove } = useReactionParticles(FULL_WIDTH, PHONE_SIZE);
  const last = useRef(0);

  const tap = (r: Reaction) => {
    // Тот же интервал, что и на сервере: лишние нажатия не уходят в сеть.
    const now = Date.now();
    if (now - last.current < 200) return;
    last.current = now;
    onReact(r);
    burst([r]);
    navigator.vibrate?.(8);
  };

  return (
    <div className="fixed inset-x-0 bottom-0 z-10 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 bg-gradient-to-t from-paper via-paper/95 to-paper/0">
      <div className="relative max-w-md mx-auto px-4">
        <div className="absolute inset-x-0 bottom-full h-48">
          <ReactionLayer particles={particles} onDone={remove} />
        </div>
        <div className="flex justify-between gap-1 rounded-full bg-card shadow-[0_0_0_2px_var(--color-line)] p-1.5">
          {REACTIONS.map((r) => (
            <button
              key={r}
              onClick={() => tap(r)}
              disabled={disabled}
              aria-label={`Реакция ${r}`}
              className="flex-1 aspect-square max-w-12 rounded-full text-2xl grid place-items-center active:scale-125 transition-transform hover:bg-paper-deep"
            >
              {r}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
