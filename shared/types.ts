// Общие типы клиента и сервера. Всё, что летит по сети, описано здесь.

export type QuestionType = 'choice' | 'wordcloud' | 'open' | 'scale';

export interface ChoiceOption {
  id: string;
  label: string;
}

interface QuestionBase {
  id: string;
  type: QuestionType;
  title: string;
}

/** Выбор одного или нескольких вариантов. Если задан correctOptionId — это вопрос викторины. */
export interface ChoiceQuestion extends QuestionBase {
  type: 'choice';
  options: ChoiceOption[];
  multiple: boolean;
  correctOptionId?: string | null;
}

/** Облако слов: участник отправляет до maxEntries коротких ответов. */
export interface WordCloudQuestion extends QuestionBase {
  type: 'wordcloud';
  maxEntries: number;
  /** Определять тональность ответов. В старых опросах поля нет — считаем включённым. */
  mood?: boolean;
}

/** Свободный ответ: на экране появляются карточки с текстами. */
export interface OpenQuestion extends QuestionBase {
  type: 'open';
  mood?: boolean;
}

export const moodEnabled = (q: Question): boolean =>
  (q.type === 'wordcloud' || q.type === 'open') && q.mood !== false;

/** Оценка по шкале min..max. */
export interface ScaleQuestion extends QuestionBase {
  type: 'scale';
  min: number;
  max: number;
  minLabel: string;
  maxLabel: string;
}

export type Question = ChoiceQuestion | WordCloudQuestion | OpenQuestion | ScaleQuestion;

export interface Poll {
  id: string;
  title: string;
  questions: Question[];
  createdAt: number;
  updatedAt: number;
}

export interface PollSummary {
  id: string;
  title: string;
  questionCount: number;
  updatedAt: number;
}

/** Значение ответа в зависимости от типа вопроса. */
export type AnswerValue =
  | { type: 'choice'; optionIds: string[] }
  | { type: 'wordcloud'; words: string[] }
  | { type: 'open'; text: string }
  | { type: 'scale'; value: number };

// ---------- Агрегаты, которые видит экран ведущего ----------

export interface ChoiceResults {
  type: 'choice';
  counts: Record<string, number>;
}

/** Тональность: −1 (негатив) … 0 (нейтрально) … 1 (позитив); null — модель ещё не посчитала. */
export type Sentiment = number | null;

/** Ниже этого порога по модулю ответ считается нейтральным. */
export const NEUTRAL_BAND = 0.2;

export type MoodStatus = 'loading' | 'ready' | 'error' | 'off';

/** Настроение зала по ответам на вопрос. */
export interface MoodSummary {
  status: MoodStatus;
  /** Тональность каждого ответа (слово в облаке считается столько раз, сколько его прислали). Не больше 600. */
  scores: number[];
  average: number | null;
  positive: number;
  neutral: number;
  negative: number;
  /** Ответы, которые ещё ждут модель. */
  pending: number;
}

export interface WordCloudResults {
  type: 'wordcloud';
  words: { text: string; count: number; sentiment: Sentiment }[];
  mood?: MoodSummary;
}

export interface OpenResults {
  type: 'open';
  items: { id: string; text: string; at: number; sentiment: Sentiment }[];
  mood?: MoodSummary;
}

export interface ScaleResults {
  type: 'scale';
  histogram: Record<number, number>;
  average: number | null;
}

export type Results = ChoiceResults | WordCloudResults | OpenResults | ScaleResults;

export interface ResultsPayload {
  questionId: string;
  responders: number;
  results: Results;
}

// ---------- Сессия ----------

export type SessionStatus = 'live' | 'ended';

export interface SessionInfo {
  id: string;
  code: string;
  pollId: string;
  title: string;
  status: SessionStatus;
  currentIndex: number;
  votingOpen: boolean;
  resultsVisible: boolean;
}

/** То, что видит участник: вопрос без правильного ответа. */
export type PublicQuestion =
  | Omit<ChoiceQuestion, 'correctOptionId'>
  | WordCloudQuestion
  | OpenQuestion
  | ScaleQuestion;

export interface AudienceState {
  sessionId: string;
  title: string;
  status: SessionStatus;
  index: number;
  total: number;
  votingOpen: boolean;
  question: PublicQuestion | null;
  /** Что этот участник уже ответил на текущий вопрос. */
  myAnswer: AnswerValue | null;
}

export interface HostState {
  session: SessionInfo;
  questions: Question[];
  participants: number;
  results: ResultsPayload | null;
}

// ---------- Socket.IO события ----------

export type Ack<T = undefined> = (res: { ok: true; data?: T } | { ok: false; error: string }) => void;

export interface ServerToClientEvents {
  'audience:state': (state: AudienceState) => void;
  'host:state': (state: HostState) => void;
  'results': (payload: ResultsPayload) => void;
  'participants': (count: number) => void;
}

export interface ClientToServerEvents {
  'audience:join': (p: { code: string; participantId: string }, ack: Ack<AudienceState>) => void;
  'audience:answer': (p: { questionId: string; value: AnswerValue }, ack: Ack<AnswerValue>) => void;
  'host:join': (p: { sessionId: string; hostToken: string }, ack: Ack<HostState>) => void;
  'host:goto': (p: { index: number }, ack?: Ack) => void;
  'host:voting': (p: { open: boolean }, ack?: Ack) => void;
  'host:results': (p: { visible: boolean }, ack?: Ack) => void;
  'host:reset': (p: { questionId: string }, ack?: Ack) => void;
  'host:end': (ack?: Ack) => void;
}

export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  choice: 'Выбор варианта',
  wordcloud: 'Облако слов',
  open: 'Свободный ответ',
  scale: 'Шкала',
};

export const LIMITS = {
  titleLength: 200,
  optionLength: 80,
  maxOptions: 10,
  wordLength: 30,
  openLength: 280,
  maxWordEntries: 5,
};
