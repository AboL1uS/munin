import express, { type NextFunction, type Request, type Response } from 'express';
import { createAccounts } from './accounts.ts';
import type { Pool } from './db.ts';
import { HttpError } from './errors.ts';
import { createRecords } from './records.ts';

export function createApp(pool: Pool, inviteCode: string) {
  const accounts = createAccounts(pool, inviteCode);
  const records = createRecords(pool);
  const app = express();
  app.disable('x-powered-by');

  app.use((req, res, next) => {
    // Munin открывается с файла и из Android, у них нет своего адреса.
    // Это безопасно: вход идёт по ключу в заголовке, а не по cookie.
    res.set({
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Allow-Methods': 'GET, POST, DELETE',
      'Access-Control-Max-Age': '86400',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    if (req.method === 'OPTIONS') res.sendStatus(204);
    else next();
  });
  app.use(express.json({ limit: '8mb' }));

  // Render проверяет этот адрес, поэтому базу здесь не трогаем: пусть спит
  app.get(['/', '/health'], (_req, res) => void res.json({ app: 'Munin', ok: true }));

  app.post('/register', async (req, res) => void res.json(await accounts.register(req.body ?? {})));
  app.post('/login', async (req, res) => void res.json(await accounts.login(req.body ?? {})));

  const signedIn = (req: Request) => accounts.authenticate(req.headers.authorization);

  app.post('/sync', async (req, res) => void res.json(await records.sync(await signedIn(req), req.body ?? {})));
  app.get('/devices', async (req, res) => void res.json(await accounts.devices(await signedIn(req))));
  app.delete('/devices/:id', async (req, res) => {
    await accounts.closeSession(await signedIn(req), req.params.id);
    res.json({});
  });
  app.post('/logout', async (req, res) => {
    const session = await signedIn(req);
    await accounts.closeSession(session, session.id);
    res.json({});
  });
  app.post('/password', async (req, res) => {
    await accounts.changePassword(await signedIn(req), req.body ?? {});
    res.json({});
  });
  app.post('/account/delete', async (req, res) => {
    const session = await signedIn(req);
    await accounts.remove(session, req.body ?? {});
    records.forget(session.userId);
    res.json({});
  });

  app.use(() => {
    throw new HttpError(404, 'Такого адреса нет');
  });
  app.use((e: Error & { status?: number }, req: Request, res: Response, _next: NextFunction) => {
    if (e instanceof HttpError) return void res.status(e.status).json({ error: e.message });
    // Ошибки разбора тела: не JSON, слишком большой
    if (e.status && e.status < 500) return void res.status(e.status).json({ error: 'Запрос не читается' });
    console.error(req.method, req.path, e);
    res.status(500).json({ error: 'Ошибка на сервере, попробуй позже' });
  });
  return app;
}
