import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import express from 'express';
import type { Question, ScaleQuestion, WordCloudQuestion, OpenQuestion } from '../shared/types.ts';
import type { SessionReport } from '../shared/session-report.ts';

test('Отчёт завершённой сессии', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'pulse-report-'));
  process.env.PULSE_DB = join(dir, 'test.sqlite');
  const { polls, responses, sessions } = await import('./db.ts');
  const { aggregate } = await import('./aggregate.ts');
  const { registerSessionReport } = await import('./session-report-route.ts');

  const app = express();
  registerSessionReport(app);
  const server = app.listen(0, '127.0.0.1');
  t.after(async () => {
    await new Promise<void>((resolve, reject) => server.close((err) => err ? reject(err) : resolve()));
    rmSync(dir, { recursive: true, force: true });
  });
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const base = `http://127.0.0.1:${address.port}/api/sessions`;

  function get(id: string, token: string | null = 'token-a', query = '') {
    return fetch(`${base}/${id}/report${query}`, {
      headers: token === null ? {} : { Authorization: `Bearer ${token}` },
    });
  }
  async function json(id: string): Promise<SessionReport> {
    const res = await get(id);
    assert.equal(res.status, 200);
    return res.json() as Promise<SessionReport>;
  }

  const scale: ScaleQuestion = { id: 'scale', type: 'scale', title: 'Оценка', min: 1, max: 5, minLabel: '', maxLabel: '' };
  const words: WordCloudQuestion = { id: 'words', type: 'wordcloud', title: 'Ассоциации', maxEntries: 3 };
  const open: OpenQuestion = { id: 'open', type: 'open', title: 'Что улучшить?' };
  const questions: Question[] = [
    scale,
    { id: 'choice', type: 'choice', title: 'Темы', multiple: true,
      options: [{ id: 'p', label: 'Практика' }, { id: 't', label: 'Теория' }] },
    words, open,
  ];
  const poll = polls.create({ id: 'poll', title: 'Занятие', questions, createdAt: 1, updatedAt: 1 });
  function create(id: string, token: string, code: string) {
    return sessions.create({ id, code, pollId: poll.id, title: poll.title, questions, hostToken: token });
  }
  create('first', 'token-a', '100001');
  create('other', 'token-b', '100002');
  responses.upsert('other', 'scale', 'outside-browser', { type: 'scale', value: 1 });
  responses.upsert('first', 'scale', 'device-alice', { type: 'scale', value: 3 });
  responses.upsert('first', 'scale', 'device-alice', { type: 'scale', value: 5 });
  responses.upsert('first', 'scale', 'device-boris', { type: 'scale', value: 3 });
  responses.upsert('first', 'choice', 'device-alice', { type: 'choice', optionIds: ['p', 't'] });
  responses.upsert('first', 'words', 'device-alice', { type: 'wordcloud', words: ['Ёлка'] });
  responses.upsert('first', 'words', 'device-boris', { type: 'wordcloud', words: ['елка'] });
  responses.upsert('first', 'open', 'device-boris', { type: 'open', text: '=2+2; "пример"\nстрока' });
  sessions.patch('first', { status: 'ended', votingOpen: false });
  polls.update(poll.id, 'Новый шаблон', []);

  await t.test('Оба формата проверяют ведущего и статус', async () => {
    for (const suffix of ['', '?format=csv']) {
      assert.equal((await get('first', null, suffix)).status, 401);
      assert.equal((await get('first', 'token-b', suffix)).status, 403);
      assert.equal((await get('missing', 'token-a', suffix)).status, 404);
      assert.equal((await get('other', 'token-b', suffix)).status, 409);
    }
    assert.equal((await get('first', 'token-a', '?format=pdf')).status, 400);
  });

  await t.test('Снимок вопросов, уникальные участники и последние ответы', async () => {
    const data = await json('first');
    assert.equal(data.title, 'Занятие');
    assert.ok(data.startedAt > 0);
    assert.equal(data.respondentCount, 2);
    assert.equal(data.answerCount, 6);
    assert.deepEqual(data.questions.map((q) => q.responders), [2, 1, 2, 1]);
    const [rating, choice, cloud, free] = data.questions;
    assert.ok(rating?.results.type === 'scale');
    assert.equal(rating.results.average, 4);
    assert.deepEqual(rating.results.histogram, { 1: 0, 2: 0, 3: 1, 4: 0, 5: 1 });
    assert.ok(choice?.results.type === 'choice');
    assert.deepEqual(choice.results.counts, { p: 1, t: 1 });
    assert.ok(cloud?.results.type === 'wordcloud');
    assert.deepEqual(cloud.results.words.map((w) => w.count), [2]);
    assert.deepEqual(free?.results, { type: 'open', texts: ['=2+2; "пример"\nстрока'] });
    assert.ok(!JSON.stringify(data).includes('device-boris'));
    assert.ok(!JSON.stringify(data).includes('token-a'));
  });

  await t.test('CSV содержит подписи, кириллицу и по одной строке на сохранённый ответ', async () => {
    const res = await get('first', 'token-a', '?format=csv');
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') ?? '', /text\/csv.*utf-8/i);
    assert.match(res.headers.get('content-disposition') ?? '', /attachment/);
    assert.match(res.headers.get('cache-control') ?? '', /no-store/);
    const text = Buffer.from(await res.arrayBuffer()).toString('utf8');
    assert.ok(text.startsWith('\uFEFF'));
    assert.ok(text.includes('"Практика | Теория"'));
    assert.ok(text.includes(`"'=2+2; ""пример""\nстрока"`));
    assert.ok(!text.includes('device-'));
    assert.equal(text.trimEnd().split('\r\n').length, 7);
  });

  await t.test('Сессия без ответов возвращает нули и CSV с заголовком', async () => {
    create('empty', 'token-a', '100003');
    sessions.patch('empty', { status: 'ended' });
    const data = await json('empty');
    assert.equal(data.respondentCount, 0);
    assert.equal(data.answerCount, 0);
    assert.ok(data.questions.every((q) => q.responders === 0));
    const result = data.questions[0]?.results;
    assert.ok(result?.type === 'scale');
    assert.equal(result.average, null);
    const csv = await get('empty', 'token-a', '?format=csv');
    assert.equal((await csv.text()).trimEnd().split('\r\n').length, 1);
  });

  await t.test('Полный отчёт и CSV включают ответы сверх лимитов проектора', async () => {
    create('many', 'token-a', '100004');
    for (let i = 1; i <= 121; i++) {
      responses.upsert('many', words.id, `person-${i}`, { type: 'wordcloud', words: [`слово ${i}`] });
      if (i <= 61) responses.upsert('many', open.id, `person-${i}`, { type: 'open', text: `текст ${i}` });
    }
    sessions.patch('many', { status: 'ended' });
    const liveWords = aggregate(words, responses.forQuestion('many', words.id)).results;
    const liveOpen = aggregate(open, responses.forQuestion('many', open.id)).results;
    assert.ok(liveWords.type === 'wordcloud' && liveWords.words.length === 120);
    assert.ok(liveOpen.type === 'open' && liveOpen.items.length === 60);
    const data = await json('many');
    const allWords = data.questions[2]?.results;
    const allTexts = data.questions[3]?.results;
    assert.ok(allWords?.type === 'wordcloud' && allWords.words.length === 121);
    assert.ok(allTexts?.type === 'open' && allTexts.texts.length === 61);
    const csv = await get('many', 'token-a', '?format=csv');
    assert.equal((await csv.text()).trimEnd().split('\r\n').length, 183);
  });
});