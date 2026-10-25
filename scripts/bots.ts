/**
 * «Массовка» для проверки экрана без живого зала.
 * Подключает N ботов к сессии; на каждый новый вопрос они отвечают с небольшой задержкой.
 *
 *   npm run bots -- 123456 40
 *   API=http://192.168.1.10:3001 npm run bots -- 123456
 */
import { io, type Socket } from 'socket.io-client';
import { REACTIONS, type AnswerValue, type AudienceState, type ClientToServerEvents, type ServerToClientEvents } from '../shared/types.ts';

const [code, countArg] = process.argv.slice(2);
const API = process.env.API ?? `http://localhost:${process.env.API_PORT ?? 3001}`;
const COUNT = Number(countArg ?? 25);

if (!code) {
  console.error('Укажите код сессии: npm run bots -- 123456 [кол-во]');
  process.exit(1);
}

const WORDS = ['бодро', 'кофе', 'энергия', 'сонно', 'отлично', 'интересно', 'драйв', 'вдохновение', 'команда', 'устал', 'спокойно', 'любопытно', 'радость', 'кофе', 'бодро', 'бодро', 'супер'];
const TEXTS = [
  'Больше практики и живых примеров',
  'Отличный темп, всё понятно',
  'Хочу запись и слайды',
  'Мало времени на вопросы',
  'Классная подача!',
  'Было бы здорово продолжить в следующий раз',
  'Понравился разбор кейсов',
];

const pick = <T,>(arr: T[]) => arr[Math.floor(Math.random() * arr.length)]!;
// Смещаем выбор к первым вариантам — так графики выглядят как настоящие.
const skewed = (n: number) => Math.min(n - 1, Math.floor(Math.pow(Math.random(), 1.6) * n));

function answerFor(state: AudienceState): AnswerValue | null {
  const q = state.question;
  if (!q) return null;
  switch (q.type) {
    case 'choice': return { type: 'choice', optionIds: [q.options[skewed(q.options.length)]!.id] };
    case 'wordcloud': return { type: 'wordcloud', words: Array.from({ length: 1 + Math.floor(Math.random() * q.maxEntries) }, () => pick(WORDS)) };
    case 'open': return { type: 'open', text: pick(TEXTS) };
    case 'scale': return { type: 'scale', value: q.max - skewed(q.max - q.min + 1) };
  }
}

for (let i = 0; i < COUNT; i++) {
  const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io(API, { transports: ['websocket'] });
  const pid = `bot-${process.pid}-${i}`;
  let answered = '';

  const maybeAnswer = (state: AudienceState) => {
    if (!state.question || !state.votingOpen || state.myAnswer || answered === state.question.id) return;
    answered = state.question.id;
    const value = answerFor(state);
    if (!value) return;
    setTimeout(() => socket.emit('audience:answer', { questionId: state.question!.id, value }, () => {}), 300 + Math.random() * 6000);
  };

  socket.on('connect', () => {
    socket.emit('audience:join', { code, participantId: pid }, (res) => {
      if (!res.ok) {
        console.error(`бот ${i}: ${res.error}`);
        process.exit(1);
      }
      maybeAnswer(res.data!);
    });
  });
  socket.on('audience:state', maybeAnswer);

  // Иногда бот реагирует: чаще огнём и аплодисментами, иногда сериями, как живой зал.
  const react = () => {
    if (socket.connected && Math.random() < 0.5) {
      const emoji = Math.random() < 0.6 ? pick(['🔥', '👏'] as const) : pick([...REACTIONS]);
      socket.emit('audience:react', { emoji });
    }
    setTimeout(react, 1500 + Math.random() * 8000);
  };
  setTimeout(react, Math.random() * 5000);
}

console.log(`${COUNT} ботов подключаются к ${code} через ${API}. Ctrl+C — выйти.`);
