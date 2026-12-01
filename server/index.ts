import express from 'express';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { customAlphabet, nanoid } from 'nanoid';
import type { Poll, Question } from '../shared/types.ts';
import { polls, sessions } from './db.ts';
import { attachRealtime } from './realtime.ts';
import { sentiment } from './sentiment/index.ts';
import { sanitizeQuestions } from './validate.ts';
import { registerSessionReport } from './session-report-route.ts';

const isProd = process.env.NODE_ENV === 'production';
// В разработке PORT часто занят окружением под фронтенд, поэтому API слушает API_PORT.
const PORT = Number((isProd ? process.env.PORT : undefined) ?? process.env.API_PORT ?? 3001);
const sessionCode = customAlphabet('0123456789', 6);

const app = express();
registerSessionReport(app);
app.use(express.json({ limit: '1mb' }));

function starterQuestions(): Question[] {
  return [
    { id: nanoid(10), type: 'wordcloud', title: 'Одним словом: какое у вас настроение?', maxEntries: 3, mood: true },
    {
      id: nanoid(10), type: 'choice', title: 'Что обсудим первым?', multiple: false, correctOptionId: null,
      options: [
        { id: nanoid(8), label: 'Итоги' },
        { id: nanoid(8), label: 'Планы' },
        { id: nanoid(8), label: 'Вопросы из зала' },
      ],
    },
  ];
}

// ---------- Опросы ----------

app.get('/api/polls', (_req, res) => {
  res.json(polls.list());
});

app.post('/api/polls', (req, res) => {
  const now = Date.now();
  const title = typeof req.body?.title === 'string' && req.body.title.trim() ? req.body.title.trim().slice(0, 120) : 'Новый опрос';
  const poll: Poll = { id: nanoid(12), title, questions: starterQuestions(), createdAt: now, updatedAt: now };
  res.status(201).json(polls.create(poll));
});

app.get('/api/polls/:id', (req, res) => {
  const poll = polls.get(req.params.id);
  if (!poll) return void res.status(404).json({ error: 'Опрос не найден' });
  res.json(poll);
});

app.put('/api/polls/:id', (req, res) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 120) || 'Без названия' : 'Без названия';
  const poll = polls.update(req.params.id, title, sanitizeQuestions(req.body?.questions));
  if (!poll) return void res.status(404).json({ error: 'Опрос не найден' });
  res.json(poll);
});

app.delete('/api/polls/:id', (req, res) => {
  polls.remove(req.params.id);
  res.status(204).end();
});

// ---------- Сессии ----------

app.post('/api/polls/:id/sessions', (req, res) => {
  const poll = polls.get(req.params.id);
  if (!poll) return void res.status(404).json({ error: 'Опрос не найден' });
  const questions = poll.questions.filter((q) => q.title.trim());
  if (!questions.length) return void res.status(400).json({ error: 'Добавьте хотя бы один вопрос с текстом' });

  let code = sessionCode();
  while (sessions.isCodeTaken(code)) code = sessionCode();

  const s = sessions.create({
    id: nanoid(12), code, pollId: poll.id, title: poll.title, questions, hostToken: nanoid(24),
  });
  res.status(201).json({ sessionId: s.id, code: s.code, hostToken: s.hostToken });
});

/** Для проверки контейнера: сервер жив и в каком состоянии модель настроения. */
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, sentiment: sentiment.status });
});

/** Адреса в локальной сети — чтобы QR-код открывался с телефонов, даже если ведущий открыл localhost. */
app.get('/api/network', (_req, res) => {
  // Сначала обычные сетевые карты (Wi-Fi, Ethernet), потом VPN и виртуальные интерфейсы.
  const rank = (name: string) => (/^(en|eth|wl)/.test(name) ? 0 : 1);
  const lan = Object.entries(networkInterfaces())
    .sort(([a], [b]) => rank(a) - rank(b))
    .flatMap(([, list]) => list ?? [])
    .filter((i) => i.family === 'IPv4' && !i.internal)
    .map((i) => i.address);
  // В Docker видны только внутренние адреса контейнера — телефонам они не помогут.
  const detect = process.env.PULSE_LAN_DETECT !== '0';
  res.json({ publicUrl: process.env.PUBLIC_URL || null, lanAddresses: detect ? lan : [] });
});

// ---------- Статика в продакшене ----------

const dist = resolve('dist');
if (isProd && existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^(?!\/api|\/socket\.io).*/, (_req, res) => res.sendFile(resolve(dist, 'index.html')));
}

const server = createServer(app);
attachRealtime(server);

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Pulse server: http://localhost:${PORT}${isProd ? '' : '  (фронтенд: npm run dev:web → :5173)'}`);
  // Модель грузится в фоне: сервер отвечает сразу, тональность подтянется, когда она будет готова.
  void sentiment.init();
});
