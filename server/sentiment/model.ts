import { resolve } from 'node:path';
import { env, pipeline, type FeatureExtractionPipeline } from '@huggingface/transformers';

/**
 * Где лежит модель эмбеддингов и откуда её качать.
 *
 *   PULSE_SENTIMENT_MODEL  — id модели на Hugging Face (нужны ONNX-веса)
 *   PULSE_MODELS_DIR       — папка с кэшем моделей
 *   PULSE_MODELS_HOST      — зеркало Hugging Face, если основной сайт недоступен (например https://hf-mirror.com/)
 *   PULSE_MODELS_OFFLINE=1 — никуда не ходить, брать только из PULSE_MODELS_DIR (так работает Docker-образ)
 */
export const MODEL = process.env.PULSE_SENTIMENT_MODEL ?? 'Xenova/multilingual-e5-small';
// e5 обучали с префиксами "query: " / "passage: " — без них качество заметно ниже.
export const PREFIX = MODEL.includes('e5') ? 'query: ' : '';

env.cacheDir = resolve(process.env.PULSE_MODELS_DIR ?? 'data/models');
if (process.env.PULSE_MODELS_HOST) env.remoteHost = process.env.PULSE_MODELS_HOST.replace(/\/?$/, '/');
if (process.env.PULSE_MODELS_OFFLINE === '1') env.allowRemoteModels = false;

export function loadExtractor(): Promise<FeatureExtractionPipeline> {
  return pipeline('feature-extraction', MODEL, { dtype: 'q8' });
}
