import { useEffect, useState } from 'react';
import { api } from './api.ts';

const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * Ссылка для подключения участников. Если ведущий открыл приложение на localhost,
 * подставляем адрес компьютера в локальной сети, иначе телефоны не достучатся.
 */
export function useJoinBase(): string {
  const [base, setBase] = useState(window.location.origin);

  useEffect(() => {
    api.network().then(({ publicUrl, lanAddresses }) => {
      if (publicUrl) return setBase(publicUrl.replace(/\/$/, ''));
      const lan = lanAddresses[0];
      if (LOCAL.has(window.location.hostname) && lan) {
        setBase(`${window.location.protocol}//${lan}${window.location.port ? `:${window.location.port}` : ''}`);
      }
    }).catch(() => {});
  }, []);

  return base;
}

/** Красивый вид адреса без протокола — для подписи под QR-кодом. */
export const prettyHost = (url: string) => url.replace(/^https?:\/\//, '');
