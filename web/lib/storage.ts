import { nanoid } from 'nanoid';

// Безопасная обёртка над localStorage: в приватном режиме он может бросать исключения.

function read(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}

function write(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* ничего не делаем */ }
}

let fallbackParticipantId: string | undefined;

/** Анонимный идентификатор участника: один на браузер, переживает перезагрузку. */
export function participantId(): string {
  const saved = read('pulse:pid');
  if (saved) return saved;
  fallbackParticipantId ??= nanoid();
  write('pulse:pid', fallbackParticipantId);
  return fallbackParticipantId;
}

export const hostTokens = {
  get: (sessionId: string) => read(`pulse:host:${sessionId}`),
  set: (sessionId: string, token: string) => write(`pulse:host:${sessionId}`, token),
};
