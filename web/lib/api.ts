import type { SessionReport } from '../../shared/session-report.ts';
import { hostTokens } from './storage.ts';
import type { Poll, PollSummary } from '../../shared/types.ts';

async function requestResponse(url: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(url, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.error ?? `Ошибка сервера (${res.status})`);
  }
  return res;
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await requestResponse(url, init);
  return res.status === 204 ? (undefined as T) : res.json();
}

function reportResponse(sessionId: string, format: 'json' | 'csv', signal?: AbortSignal) {
  const token = hostTokens.get(sessionId);
  if (!token) throw new Error('Откройте отчёт в том профиле браузера, где вы запустили сессию.');
  return requestResponse(`/api/sessions/${encodeURIComponent(sessionId)}/report?format=${format}`, {
    headers: { Authorization: `Bearer ${token}` },
    signal,
  });
}

export const api = {
  sessionReport: async (id: string, signal?: AbortSignal): Promise<SessionReport> =>
    (await reportResponse(id, 'json', signal)).json(),
  sessionReportCsv: async (id: string): Promise<Blob> =>
    (await reportResponse(id, 'csv')).blob(),
  listPolls: () => request<PollSummary[]>('/api/polls'),
  createPoll: (title?: string) => request<Poll>('/api/polls', { method: 'POST', body: JSON.stringify({ title }) }),
  getPoll: (id: string) => request<Poll>(`/api/polls/${id}`),
  savePoll: (p: Pick<Poll, 'id' | 'title' | 'questions'>) =>
    request<Poll>(`/api/polls/${p.id}`, { method: 'PUT', body: JSON.stringify(p) }),
  deletePoll: (id: string) => request<void>(`/api/polls/${id}`, { method: 'DELETE' }),
  startSession: (pollId: string) =>
    request<{ sessionId: string; code: string; hostToken: string }>(`/api/polls/${pollId}/sessions`, { method: 'POST' }),
  network: () => request<{ publicUrl: string | null; lanAddresses: string[] }>('/api/network'),
};
