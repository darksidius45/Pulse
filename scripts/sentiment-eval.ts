/**
 * Проверка качества тональности на фразах, которых нет в обучающей выборке.
 *   npx tsx scripts/sentiment-eval.ts [модель]
 */
import { env, pipeline } from '@huggingface/transformers';
import { SEED } from '../server/sentiment/seed.ts';
import { train } from '../server/sentiment/classifier.ts';

const MODEL = process.argv[2] ?? 'Xenova/multilingual-e5-small';
const PREFIX = MODEL.includes('e5') ? 'query: ' : '';
env.cacheDir = 'data/models';

const TEST: [string, number][] = [
  ['восхитительно', 1], ['кайфую', 1], ['очень вдохновляет', 1], ['лучший день', 1], ['было круто, спасибо!', 1],
  ['полезный разбор кейсов', 1], ['весёлый', 1], ['энергия бьёт ключом', 1], ['счастлив', 1], ['превосходно', 1],
  ['хочу продолжения', 1], ['спикер огонь', 1], ['всё супер понятно', 1], ['радостно', 1], ['amazing talk', 1],
  ['тоска зелёная', -1], ['засыпаю', -1], ['ужасный звук', -1], ['слишком затянуто', -1], ['не понял ничего', -1],
  ['разочарован докладом', -1], ['устал как собака', -1], ['бессмысленно', -1], ['скукота', -1], ['раздражён', -1],
  ['потерянное время', -1], ['грустно и холодно', -1], ['нервничаю', -1], ['не понравилась подача', -1], ['terrible', -1],
  ['среда', 0], ['ноутбук', 0], ['вопросы из зала', 0], ['бюджет на квартал', 0], ['пицца', 0],
  ['нормас', 0], ['посмотрим', 0], ['стратегия', 0], ['обычный день', 0], ['аналитика', 0],
];

const extractor = await pipeline('feature-extraction', MODEL, { dtype: 'q8' });
const embed = async (texts: string[]) =>
  (await extractor(texts.map((t) => PREFIX + t), { pooling: 'mean', normalize: true })).tolist() as number[][];

let t = performance.now();
const xs = await embed(SEED.map((s) => s.text));
console.log(`${MODEL}: ${SEED.length} примеров за ${Math.round(performance.now() - t)} мс`);
t = performance.now();
const clf = train(xs, SEED.map((s) => s.label));
console.log(`обучение ${Math.round(performance.now() - t)} мс`);

const tx = await embed(TEST.map(([s]) => s));
let ok = 0;
const errors: string[] = [];
TEST.forEach(([text, label], i) => {
  const s = clf.score(tx[i]!);
  const pred = s > 0.2 ? 1 : s < -0.2 ? -1 : 0;
  if (pred === label) ok++;
  else errors.push(`  ${text}: ждали ${label}, получили ${s.toFixed(2)}`);
});
console.log(`точность на отложенных: ${ok}/${TEST.length}`);
console.log(errors.join('\n'));
