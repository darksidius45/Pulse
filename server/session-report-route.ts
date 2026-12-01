import type { Express } from 'express';
import { sessions } from './db.ts';
import { buildSessionReport } from './session-report.ts';
import { buildSessionCsv } from './session-report-csv.ts';

export function registerSessionReport(app: Express): void {
  app.get('/api/sessions/:id/report', (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const token = /^Bearer ([^\s]+)$/i.exec(req.get('Authorization') ?? '')?.[1];
    if (!token) {
      res.set('WWW-Authenticate', 'Bearer').status(401).json({ error: 'Нужен токен ведущего' });
      return;
    }
    const session = sessions.get(req.params.id);
    if (!session) {
      res.status(404).json({ error: 'Сессия не найдена' });
      return;
    }
    if (session.hostToken !== token) {
      res.status(403).json({ error: 'Отчёт доступен только ведущему этой сессии' });
      return;
    }
    if (session.status !== 'ended') {
      res.status(409).json({ error: 'Сначала завершите сессию' });
      return;
    }
    const format = req.query.format ?? 'json';
    if (format === 'csv') {
      res.attachment(`pulse-${session.id}.csv`).type('text/csv').send(buildSessionCsv(session));
    } else if (format === 'json') {
      res.json(buildSessionReport(session));
    } else {
      res.status(400).json({ error: 'Поддерживаются форматы json и csv' });
    }
  });
}