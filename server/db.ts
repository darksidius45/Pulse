import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { AnswerValue, Poll, PollSummary, Question, SessionInfo } from '../shared/types.ts';

const DB_PATH = process.env.PULSE_DB ?? 'data/pulse.db';
if (DB_PATH !== ':memory:') mkdirSync(dirname(resolve(DB_PATH)), { recursive: true });

const db = new DatabaseSync(DB_PATH);
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS polls (
    id          TEXT PRIMARY KEY,
    title       TEXT NOT NULL,
    questions   TEXT NOT NULL,
    created_at  INTEGER NOT NULL,
    updated_at  INTEGER NOT NULL
  );

  -- Сессия хранит снимок вопросов: правки опроса не ломают идущий эфир.
  CREATE TABLE IF NOT EXISTS sessions (
    id              TEXT PRIMARY KEY,
    code            TEXT NOT NULL,
    poll_id         TEXT NOT NULL,
    title           TEXT NOT NULL,
    questions       TEXT NOT NULL,
    host_token      TEXT NOT NULL,
    status          TEXT NOT NULL DEFAULT 'live',
    current_index   INTEGER NOT NULL DEFAULT 0,
    voting_open     INTEGER NOT NULL DEFAULT 1,
    results_visible INTEGER NOT NULL DEFAULT 1,
    created_at      INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS sessions_code ON sessions(code, status);

  -- Один ответ участника на вопрос; повторная отправка обновляет строку.
  CREATE TABLE IF NOT EXISTS responses (
    session_id     TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    question_id    TEXT NOT NULL,
    participant_id TEXT NOT NULL,
    value          TEXT NOT NULL,
    created_at     INTEGER NOT NULL,
    updated_at     INTEGER NOT NULL,
    PRIMARY KEY (session_id, question_id, participant_id)
  );

  -- Эмбеддинги текстов ответов. Ключ — нормализованный текст, поэтому повторы не пересчитываются.
  CREATE TABLE IF NOT EXISTS embeddings (
    key    TEXT NOT NULL,
    model  TEXT NOT NULL,
    vector BLOB NOT NULL,
    PRIMARY KEY (key, model)
  );
`);

type Row = Record<string, unknown>;

function toPoll(row: Row): Poll {
  return {
    id: row.id as string,
    title: row.title as string,
    questions: JSON.parse(row.questions as string) as Question[],
    createdAt: row.created_at as number,
    updatedAt: row.updated_at as number,
  };
}

export interface SessionRecord extends SessionInfo {
  questions: Question[];
  hostToken: string;
}

function toSession(row: Row): SessionRecord {
  return {
    id: row.id as string,
    code: row.code as string,
    pollId: row.poll_id as string,
    title: row.title as string,
    questions: JSON.parse(row.questions as string) as Question[],
    hostToken: row.host_token as string,
    status: row.status as SessionRecord['status'],
    currentIndex: row.current_index as number,
    votingOpen: row.voting_open === 1,
    resultsVisible: row.results_visible === 1,
  };
}

// ---------- Опросы ----------

export const polls = {
  list(): PollSummary[] {
    const rows = db.prepare('SELECT id, title, questions, updated_at FROM polls ORDER BY updated_at DESC').all();
    return rows.map((r) => ({
      id: r.id as string,
      title: r.title as string,
      questionCount: (JSON.parse(r.questions as string) as unknown[]).length,
      updatedAt: r.updated_at as number,
    }));
  },

  get(id: string): Poll | null {
    const row = db.prepare('SELECT * FROM polls WHERE id = ?').get(id);
    return row ? toPoll(row) : null;
  },

  create(poll: Poll): Poll {
    db.prepare('INSERT INTO polls (id, title, questions, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(
      poll.id, poll.title, JSON.stringify(poll.questions), poll.createdAt, poll.updatedAt,
    );
    return poll;
  },

  update(id: string, title: string, questions: Question[]): Poll | null {
    const now = Date.now();
    const res = db.prepare('UPDATE polls SET title = ?, questions = ?, updated_at = ? WHERE id = ?').run(
      title, JSON.stringify(questions), now, id,
    );
    return res.changes ? polls.get(id) : null;
  },

  remove(id: string): boolean {
    return db.prepare('DELETE FROM polls WHERE id = ?').run(id).changes > 0;
  },
};

// ---------- Сессии ----------

export const sessions = {
  create(s: Omit<SessionRecord, 'status' | 'currentIndex' | 'votingOpen' | 'resultsVisible'>): SessionRecord {
    db.prepare(
      `INSERT INTO sessions (id, code, poll_id, title, questions, host_token, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(s.id, s.code, s.pollId, s.title, JSON.stringify(s.questions), s.hostToken, Date.now());
    return sessions.get(s.id)!;
  },

  get(id: string): SessionRecord | null {
    const row = db.prepare('SELECT * FROM sessions WHERE id = ?').get(id);
    return row ? toSession(row) : null;
  },

  findLiveByCode(code: string): SessionRecord | null {
    const row = db.prepare(`SELECT * FROM sessions WHERE code = ? AND status = 'live' ORDER BY created_at DESC LIMIT 1`).get(code);
    return row ? toSession(row) : null;
  },

  isCodeTaken(code: string): boolean {
    return !!db.prepare(`SELECT 1 FROM sessions WHERE code = ? AND status = 'live'`).get(code);
  },

  patch(id: string, p: Partial<Pick<SessionRecord, 'currentIndex' | 'votingOpen' | 'resultsVisible' | 'status'>>): SessionRecord | null {
    const cols: string[] = [];
    const vals: (string | number)[] = [];
    if (p.currentIndex !== undefined) { cols.push('current_index = ?'); vals.push(p.currentIndex); }
    if (p.votingOpen !== undefined) { cols.push('voting_open = ?'); vals.push(p.votingOpen ? 1 : 0); }
    if (p.resultsVisible !== undefined) { cols.push('results_visible = ?'); vals.push(p.resultsVisible ? 1 : 0); }
    if (p.status !== undefined) { cols.push('status = ?'); vals.push(p.status); }
    if (cols.length) db.prepare(`UPDATE sessions SET ${cols.join(', ')} WHERE id = ?`).run(...vals, id);
    return sessions.get(id);
  },
};

// ---------- Ответы ----------
export function getReportTotals(sessionId: string) {
  const row = db.prepare(`
    SELECT s.created_at AS started_at,
           COUNT(DISTINCT r.participant_id) AS respondent_count,
           COUNT(r.participant_id) AS answer_count
    FROM sessions AS s
    LEFT JOIN responses AS r ON r.session_id = s.id
    WHERE s.id = ?
    GROUP BY s.id, s.created_at
  `).get(sessionId);
  if (!row) throw new Error('Сессия не найдена');
  return {
    startedAt: Number(row.started_at),
    respondentCount: Number(row.respondent_count),
    answerCount: Number(row.answer_count),
  };
}

export interface ResponseRow {
  participantId: string;
  value: AnswerValue;
  createdAt: number;
  updatedAt: number;
}

export const responses = {
  upsert(sessionId: string, questionId: string, participantId: string, value: AnswerValue): void {
    const now = Date.now();
    db.prepare(
      `INSERT INTO responses (session_id, question_id, participant_id, value, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (session_id, question_id, participant_id)
       DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    ).run(sessionId, questionId, participantId, JSON.stringify(value), now, now);
  },

  get(sessionId: string, questionId: string, participantId: string): AnswerValue | null {
    const row = db.prepare(
      'SELECT value FROM responses WHERE session_id = ? AND question_id = ? AND participant_id = ?',
    ).get(sessionId, questionId, participantId);
    return row ? (JSON.parse(row.value as string) as AnswerValue) : null;
  },

  forQuestion(sessionId: string, questionId: string): ResponseRow[] {
    return db.prepare(
      'SELECT participant_id, value, created_at, updated_at FROM responses WHERE session_id = ? AND question_id = ? ORDER BY created_at',
    ).all(sessionId, questionId).map((r) => ({
      participantId: r.participant_id as string,
      value: JSON.parse(r.value as string) as AnswerValue,
      createdAt: r.created_at as number,
      updatedAt: r.updated_at as number,
    }));
  },

  clear(sessionId: string, questionId: string): void {
    db.prepare('DELETE FROM responses WHERE session_id = ? AND question_id = ?').run(sessionId, questionId);
  },
};

// ---------- Эмбеддинги ----------

export const embeddings = {
  put(key: string, model: string, vector: Float32Array): void {
    db.prepare('INSERT OR REPLACE INTO embeddings (key, model, vector) VALUES (?, ?, ?)').run(
      key, model, new Uint8Array(vector.buffer, vector.byteOffset, vector.byteLength),
    );
  },

  all(model: string): { key: string; vector: Float32Array }[] {
    return db.prepare('SELECT key, vector FROM embeddings WHERE model = ?').all(model).map((r) => {
      const bytes = r.vector as Uint8Array;
      // Копируем в выровненный буфер: Float32Array требует смещения, кратного 4.
      return { key: r.key as string, vector: new Float32Array(bytes.slice().buffer) };
    });
  },
};
