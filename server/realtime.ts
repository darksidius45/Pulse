import type { Server as HttpServer } from 'node:http';
import { Server, type Socket } from 'socket.io';
import { REACTIONS } from '../shared/types.ts';
import type {
  Ack, AudienceState, Reaction, ClientToServerEvents, HostState, PublicQuestion, Question, ResultsPayload,
  ServerToClientEvents, SessionInfo,
} from '../shared/types.ts';
import { aggregate } from './aggregate.ts';
import { responses, sessions, type SessionRecord } from './db.ts';
import { sentiment } from './sentiment/index.ts';
import { validateAnswer } from './validate.ts';

interface SocketData {
  role?: 'host' | 'audience';
  sessionId?: string;
  participantId?: string;
}

type IO = Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;
type PulseSocket = Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;

const audienceRoom = (id: string) => `aud:${id}`;
const hostRoom = (id: string) => `host:${id}`;

/** Сколько вкладок каждого участника подключено к сессии. */
const presence = new Map<string, Map<string, number>>();
/** Отложенная рассылка результатов: не чаще одного раза в RESULTS_THROTTLE_MS. */
const pendingResults = new Map<string, NodeJS.Timeout>();
const RESULTS_THROTTLE_MS = 150;

/** Реакции копим и отправляем экрану пачкой раз в REACTION_FLUSH_MS. */
const pendingReactions = new Map<string, Reaction[]>();
const REACTION_FLUSH_MS = 100;
/** Не чаще одной реакции в REACTION_COOLDOWN_MS с одного устройства — иначе зал «зальёт» экран. */
const REACTION_COOLDOWN_MS = 200;
const MAX_REACTIONS_PER_FLUSH = 40;

function publicQuestion(q: Question | undefined): PublicQuestion | null {
  if (!q) return null;
  if (q.type === 'choice') {
    const { correctOptionId: _hidden, ...rest } = q;
    return rest;
  }
  return q;
}

function sessionInfo(s: SessionRecord): SessionInfo {
  const { questions: _q, hostToken: _t, ...info } = s;
  return info;
}

function currentResults(s: SessionRecord): ResultsPayload | null {
  const q = s.questions[s.currentIndex];
  if (!q) return null;
  // Тексты без оценки отправляем модели; когда посчитает, сессия получит обновлённые результаты.
  const missing: string[] = [];
  const payload = aggregate(q, responses.forQuestion(s.id, q.id), {
    status: sentiment.status,
    lookup: (text) => {
      const score = sentiment.lookup(text);
      if (score === null) missing.push(text);
      return score;
    },
  });
  if (missing.length) sentiment.request(missing, s.id);
  return payload;
}

function audienceState(s: SessionRecord, participantId: string | undefined): AudienceState {
  const q = s.questions[s.currentIndex];
  return {
    sessionId: s.id,
    title: s.title,
    status: s.status,
    index: s.currentIndex,
    total: s.questions.length,
    votingOpen: s.votingOpen,
    question: publicQuestion(q),
    myAnswer: q && participantId ? responses.get(s.id, q.id, participantId) : null,
  };
}

function participantCount(sessionId: string): number {
  return presence.get(sessionId)?.size ?? 0;
}

function hostState(s: SessionRecord): HostState {
  return {
    session: sessionInfo(s),
    questions: s.questions,
    participants: participantCount(s.id),
    results: currentResults(s),
  };
}

export function attachRealtime(server: HttpServer): IO {
  const io: IO = new Server(server, {
    cors: { origin: true },
    pingInterval: 10_000,
  });

  /** Каждому участнику — своё состояние (в нём его собственный ответ). */
  async function broadcastAudience(s: SessionRecord) {
    const sockets = await io.in(audienceRoom(s.id)).fetchSockets();
    for (const sock of sockets) sock.emit('audience:state', audienceState(s, sock.data.participantId));
  }

  function broadcastHost(s: SessionRecord) {
    io.to(hostRoom(s.id)).emit('host:state', hostState(s));
  }

  function scheduleResults(sessionId: string) {
    if (pendingResults.has(sessionId)) return;
    pendingResults.set(sessionId, setTimeout(() => {
      pendingResults.delete(sessionId);
      const s = sessions.get(sessionId);
      const payload = s && currentResults(s);
      if (payload) io.to(hostRoom(sessionId)).emit('results', payload);
    }, RESULTS_THROTTLE_MS));
  }

  sentiment.onUpdate((ids) => ids.forEach(scheduleResults));

  function queueReaction(sessionId: string, emoji: Reaction) {
    const batch = pendingReactions.get(sessionId);
    if (batch) {
      if (batch.length < MAX_REACTIONS_PER_FLUSH) batch.push(emoji);
      return;
    }
    pendingReactions.set(sessionId, [emoji]);
    setTimeout(() => {
      const out = pendingReactions.get(sessionId);
      pendingReactions.delete(sessionId);
      if (out?.length) io.to(hostRoom(sessionId)).emit('reactions', out);
    }, REACTION_FLUSH_MS);
  }

  function trackPresence(sessionId: string, participantId: string, delta: 1 | -1) {
    const map = presence.get(sessionId) ?? new Map<string, number>();
    const next = (map.get(participantId) ?? 0) + delta;
    if (next > 0) map.set(participantId, next);
    else map.delete(participantId);
    if (map.size) presence.set(sessionId, map);
    else presence.delete(sessionId);
    io.to(hostRoom(sessionId)).emit('participants', map.size);
  }

  /** Достаёт сессию ведущего; если сокет не авторизован как ведущий — null. */
  function hostSession(socket: PulseSocket): SessionRecord | null {
    if (socket.data.role !== 'host' || !socket.data.sessionId) return null;
    return sessions.get(socket.data.sessionId);
  }

  async function applyHostChange(socket: PulseSocket, patch: Parameters<typeof sessions.patch>[1], ack?: Ack) {
    const s = hostSession(socket);
    if (!s) return ack?.({ ok: false, error: 'Нет доступа' });
    const next = sessions.patch(s.id, patch)!;
    broadcastHost(next);
    await broadcastAudience(next);
    ack?.({ ok: true });
  }

  io.on('connection', (socket: PulseSocket) => {
    let lastReaction = 0;

    socket.on('audience:react', ({ emoji } = {} as { emoji: Reaction }) => {
      const { role, sessionId } = socket.data;
      if (role !== 'audience' || !sessionId || !REACTIONS.includes(emoji)) return;
      const now = Date.now();
      if (now - lastReaction < REACTION_COOLDOWN_MS) return;
      lastReaction = now;
      queueReaction(sessionId, emoji);
    });

    socket.on('audience:join', ({ code, participantId, sessionId }, ack) => {
      const digits = typeof code === 'string' ? code.replace(/\D/g, '') : '';
      // При повторном входе код уже мог достаться другой сессии.
      const s = typeof sessionId === 'string' ? sessions.get(sessionId) : sessions.findLiveByCode(digits);
      if (!s || s.code !== digits) return ack({ ok: false, error: 'Сессия с таким кодом не найдена или уже закончилась' });
      if (typeof participantId !== 'string' || participantId.length < 8 || participantId.length > 64) {
        return ack({ ok: false, error: 'Некорректный идентификатор участника' });
      }
      if (socket.data.sessionId && socket.data.participantId) {
        trackPresence(socket.data.sessionId, socket.data.participantId, -1);
        socket.leave(audienceRoom(socket.data.sessionId));
      }
      if (s.status === 'ended') {
        socket.data = {};
        return ack({ ok: true, data: audienceState(s, participantId) });
      }
      socket.data = { role: 'audience', sessionId: s.id, participantId };
      socket.join(audienceRoom(s.id));
      trackPresence(s.id, participantId, 1);
      ack({ ok: true, data: audienceState(s, participantId) });
    });

    socket.on('audience:answer', ({ questionId, value }, ack) => {
      const { sessionId, participantId, role } = socket.data;
      if (role !== 'audience' || !sessionId || !participantId) return ack({ ok: false, error: 'Сначала подключитесь к сессии' });
      const s = sessions.get(sessionId);
      if (!s || s.status !== 'live') return ack({ ok: false, error: 'Сессия завершена' });
      const q = s.questions[s.currentIndex];
      if (!q || q.id !== questionId) return ack({ ok: false, error: 'Этот вопрос уже не активен' });
      if (!s.votingOpen) return ack({ ok: false, error: 'Голосование закрыто' });

      const res = validateAnswer(q, value, responses.get(s.id, q.id, participantId));
      if (!res.ok) return ack(res);
      responses.upsert(s.id, q.id, participantId, res.value);
      ack({ ok: true, data: res.value });
      scheduleResults(s.id);
    });

    socket.on('host:join', ({ sessionId, hostToken }, ack) => {
      const s = typeof sessionId === 'string' ? sessions.get(sessionId) : null;
      if (!s || s.hostToken !== hostToken) return ack({ ok: false, error: 'Нет доступа к этой сессии' });
      socket.data = { role: 'host', sessionId: s.id };
      socket.join(hostRoom(s.id));
      ack({ ok: true, data: hostState(s) });
    });

    socket.on('host:goto', ({ index }, ack) => {
      const s = hostSession(socket);
      if (!s || typeof index !== 'number') return ack?.({ ok: false, error: 'Нет доступа' });
      const clamped = Math.max(0, Math.min(s.questions.length - 1, Math.round(index)));
      void applyHostChange(socket, { currentIndex: clamped, votingOpen: true }, ack);
    });

    socket.on('host:voting', ({ open }, ack) => void applyHostChange(socket, { votingOpen: !!open }, ack));
    socket.on('host:results', ({ visible }, ack) => void applyHostChange(socket, { resultsVisible: !!visible }, ack));
    socket.on('host:end', (ack) => void applyHostChange(socket, { status: 'ended', votingOpen: false }, ack));

    socket.on('host:reset', ({ questionId }, ack) => {
      const s = hostSession(socket);
      if (!s) return ack?.({ ok: false, error: 'Нет доступа' });
      responses.clear(s.id, questionId);
      broadcastHost(s);
      void broadcastAudience(s);
      ack?.({ ok: true });
    });

    socket.on('disconnect', () => {
      const { role, sessionId, participantId } = socket.data;
      if (role === 'audience' && sessionId && participantId) trackPresence(sessionId, participantId, -1);
    });
  });

  return io;
}
