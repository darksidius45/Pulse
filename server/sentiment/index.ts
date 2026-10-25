import { resolve } from 'node:path';
import { env, pipeline, type FeatureExtractionPipeline } from '@huggingface/transformers';
import type { MoodStatus } from '../../shared/types.ts';
import { embeddings } from '../db.ts';
import { train, type Classifier } from './classifier.ts';
import { SEED } from './seed.ts';

/**
 * Тональность ответов на локальной модели эмбеддингов.
 *
 * Ответ превращается в вектор (multilingual-e5-small, ~120 МБ, работает на CPU),
 * а поверх вектора небольшая логистическая регрессия, обученная на размеченных
 * фразах из seed.ts, даёт оценку от −1 до 1. Векторы кэшируются в SQLite: они же
 * пригодятся для кластеризации и «карты мнений».
 *
 * Модель грузится в фоне; пока она не готова, ответы копятся в очереди,
 * а экран показывает «модель загружается».
 */

const MODEL = process.env.PULSE_SENTIMENT_MODEL ?? 'Xenova/multilingual-e5-small';
// e5 обучали с префиксами "query: " / "passage: " — без них качество заметно ниже.
const PREFIX = MODEL.includes('e5') ? 'query: ' : '';
const BATCH = 32;

env.cacheDir = resolve(process.env.PULSE_MODELS_DIR ?? 'data/models');

/** Ключ кэша: регистр, «ё» и пробелы не влияют на тональность. Эмодзи оставляем — они важны. */
export const sentimentKey = (text: string) =>
  text.trim().toLocaleLowerCase('ru').replace(/ё/g, 'е').replace(/\s+/g, ' ').slice(0, 300);

type Listener = (sessionIds: Set<string>) => void;

class SentimentService {
  status: MoodStatus = process.env.PULSE_SENTIMENT === 'off' ? 'off' : 'loading';
  private extractor: FeatureExtractionPipeline | null = null;
  private classifier: Classifier | null = null;
  private scores = new Map<string, number>();
  /** Что ждёт модель и каким сессиям сообщить, когда посчитаем. */
  private queue = new Map<string, Set<string>>();
  private busy = false;
  private listeners: Listener[] = [];

  onUpdate(fn: Listener) {
    this.listeners.push(fn);
  }

  /** Оценка из кэша или null, если ещё не считали. */
  lookup(text: string): number | null {
    return this.scores.get(sentimentKey(text)) ?? null;
  }

  /** Поставить тексты в очередь; когда посчитаем — сообщим сессии. */
  request(texts: string[], sessionId: string) {
    if (this.status === 'off' || this.status === 'error') return;
    for (const t of texts) {
      const key = sentimentKey(t);
      if (!key || this.scores.has(key)) continue;
      const sessions = this.queue.get(key) ?? new Set();
      sessions.add(sessionId);
      this.queue.set(key, sessions);
    }
    void this.drain();
  }

  async init() {
    if (this.status === 'off') return;
    const started = performance.now();
    try {
      this.extractor = await pipeline('feature-extraction', MODEL, { dtype: 'q8' });
      const seedVectors = await this.embed(SEED.map((s) => s.text));
      this.classifier = train(seedVectors, SEED.map((s) => s.label));

      // Векторы из прошлых запусков пересчитываем текущим классификатором — разметку можно менять.
      for (const { key, vector } of embeddings.all(MODEL)) this.scores.set(key, this.classifier.score(vector));

      this.status = 'ready';
      console.log(`Тональность: ${MODEL} готова за ${Math.round(performance.now() - started)} мс`);
      this.notify(new Set([...this.queue.values()].flatMap((s) => [...s])));
      void this.drain();
    } catch (err) {
      this.status = 'error';
      console.error('Тональность: модель не загрузилась, анализ настроения выключен.', err);
      this.notify(new Set([...this.queue.values()].flatMap((s) => [...s])));
      this.queue.clear();
    }
  }

  private async embed(texts: string[]): Promise<Float32Array[]> {
    const out = await this.extractor!(texts.map((t) => PREFIX + t), { pooling: 'mean', normalize: true });
    const [n, dim] = out.dims as [number, number];
    const data = out.data as Float32Array;
    return Array.from({ length: n }, (_, i) => data.slice(i * dim, (i + 1) * dim));
  }

  private async drain() {
    if (this.busy || this.status !== 'ready') return;
    this.busy = true;
    try {
      while (this.queue.size) {
        const keys = [...this.queue.keys()].slice(0, BATCH);
        const vectors = await this.embed(keys);
        const touched = new Set<string>();
        keys.forEach((key, i) => {
          embeddings.put(key, MODEL, vectors[i]!);
          this.scores.set(key, this.classifier!.score(vectors[i]!));
          for (const s of this.queue.get(key) ?? []) touched.add(s);
          this.queue.delete(key);
        });
        this.notify(touched);
      }
    } catch (err) {
      console.error('Тональность: ошибка при обработке ответов', err);
    } finally {
      this.busy = false;
    }
  }

  private notify(sessionIds: Set<string>) {
    if (sessionIds.size) for (const fn of this.listeners) fn(sessionIds);
  }
}

export const sentiment = new SentimentService();
