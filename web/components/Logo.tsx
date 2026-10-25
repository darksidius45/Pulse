import { Link } from 'react-router-dom';

/** Логотип: слово и «пульс» из трёх столбиков разной высоты — как живой график. */
export function Logo({ size = 'md' }: { size?: 'md' | 'lg' }) {
  const h = size === 'lg' ? 'h-9' : 'h-6';
  return (
    <Link to="/" className="inline-flex items-end gap-2 text-ink" aria-label="Pulse — на главную">
      <span className={`flex items-end gap-[3px] ${h}`} aria-hidden>
        <span className="w-[5px] h-[45%] rounded-full bg-coral" />
        <span className="w-[5px] h-full rounded-full bg-cobalt" />
        <span className="w-[5px] h-[70%] rounded-full bg-teal" />
      </span>
      <span className={`font-display font-bold tracking-tight leading-none ${size === 'lg' ? 'text-3xl' : 'text-xl'}`}>
        pulse
      </span>
    </Link>
  );
}
