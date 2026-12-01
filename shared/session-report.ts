import type { Question, Results } from './types.ts';

export interface QuestionReport {
  question: Question;
  responders: number;
  results: Exclude<Results, { type: 'open' }> | { type: 'open'; texts: string[] };
}

export interface SessionReport {
  sessionId: string;
  title: string;
  startedAt: number;
  respondentCount: number;
  answerCount: number;
  questions: QuestionReport[];
}