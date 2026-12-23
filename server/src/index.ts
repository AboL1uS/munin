import { createApp } from './app.ts';
import { connect, migrate } from './db.ts';

const { DATABASE_URL, INVITE_CODE = '', PORT = '3001' } = process.env;
if (!DATABASE_URL) throw new Error('Не задана переменная DATABASE_URL: строка подключения к PostgreSQL');
if (INVITE_CODE.length < 8) throw new Error('Переменная INVITE_CODE должна быть не короче 8 символов');

const pool = connect(DATABASE_URL);
await migrate(pool);

const server = createApp(pool, INVITE_CODE).listen(Number(PORT), () => console.log(`Сервер Munin слушает порт ${PORT}`));

// Render присылает SIGTERM перед перезапуском: доделываем начатые запросы и выходим
process.once('SIGTERM', () => {
  server.close(() => void pool.end());
  server.closeIdleConnections();
});
