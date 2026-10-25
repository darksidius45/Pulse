/**
 * Скачивает модель эмбеддингов в PULSE_MODELS_DIR и проверяет, что она работает.
 * Запускается при сборке Docker-образа, поэтому модель не лежит в репозитории.
 *
 *   npx tsx scripts/download-model.ts
 */
import { env } from '@huggingface/transformers';
import { MODEL, PREFIX, loadExtractor } from '../server/sentiment/model.ts';

const started = performance.now();
console.log(`Скачиваем ${MODEL} с ${env.remoteHost} в ${env.cacheDir}…`);
const extractor = await loadExtractor();
const out = await extractor([`${PREFIX}проверка`], { pooling: 'mean', normalize: true });
console.log(`Готово за ${Math.round(performance.now() - started)} мс, размер вектора ${out.dims[1]}.`);
