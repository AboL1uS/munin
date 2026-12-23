// Забыл пароль: npm run password -- логин. Ставит новый случайный пароль.
// Устройства попросят войти заново в течение часа: столько сервер помнит проверенный ключ.
import { connect } from './db.ts';
import { hashPassword, newToken } from './passwords.ts';

const [login] = process.argv.slice(2);
if (!login || !process.env.DATABASE_URL) throw new Error('Нужны логин и переменная DATABASE_URL');

const pool = connect(process.env.DATABASE_URL);
const password = newToken().slice(0, 16);
const { rows: [user] } = await pool.query(
  'UPDATE users SET password_hash = $2 WHERE login = $1 RETURNING id', [login.toLowerCase(), await hashPassword(password)]
);
if (user) await pool.query('DELETE FROM sessions WHERE user_id = $1', [user.id]);
console.log(user ? `Новый пароль для ${login}: ${password}` : `Логина ${login} нет`);
await pool.end();
