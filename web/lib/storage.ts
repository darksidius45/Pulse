// Безопасная обёртка над localStorage: в приватном режиме он может бросать исключения.

function read(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}

function write(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* ничего не делаем */ }
}

/** Анонимный идентификатор участника: один на браузер, переживает перезагрузку. */
export function participantId(): string {
  let id = read('pulse:pid');
  if (!id) {
    id = crypto.randomUUID();
    write('pulse:pid', id);
  }
  return id;
}

export const hostTokens = {
  get: (sessionId: string) => read(`pulse:host:${sessionId}`),
  set: (sessionId: string, token: string) => write(`pulse:host:${sessionId}`, token),
};
