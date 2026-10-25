import type { Poll, PollSummary } from '../../shared/types.ts';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.error ?? `Ошибка сервера (${res.status})`);
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

export const api = {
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
