import { createAttempts } from './attempts.ts';
import type { Pool } from './db.ts';
import { HttpError } from './errors.ts';
import { checkPassword, hashPassword, hashToken, newToken } from './passwords.ts';

export interface Session {
  id: string;
  userId: string;
}

const UNIQUE_VIOLATION = '23505';

function text(value: unknown, name: string, min: number, max: number): string {
  if (typeof value !== 'string' || value.length < min || value.length > max) {
    throw new HttpError(400, `${name}: от ${min} до ${max} символов`);
  }
  return value;
}
const readPassword = (value: unknown) => text(value, 'Пароль', 8, 200);
function readLogin(value: unknown): string {
  const login = text(typeof value === 'string' ? value.trim().toLowerCase() : value, 'Логин', 3, 40);
  if (!/^[\p{L}\p{N}._@-]+$/u.test(login)) throw new HttpError(400, 'Логин: только буквы, цифры и знаки . _ - @');
  return login;
}
const readDevice = (value: unknown) => (typeof value === 'string' && value.trim().slice(0, 60)) || 'Устройство';

/** Аккаунты и входы с устройств */
export function createAccounts(pool: Pool, inviteCode: string) {
  /** Кто недавно показывал ключ: раз в минуту будить базу ради проверки незачем */
  const known = new Map<string, { session: Session; until: number }>();
  const logins = createAttempts(10);
  const invites = createAttempts(20);
  // Для чужого логина считаем хеш впустую, чтобы по времени ответа не понять, есть ли такой аккаунт
  const nobody = hashPassword(newToken());

  const forget = (match: (s: Session) => boolean) => {
    for (const [hash, { session, until }] of known) if (match(session) || until < Date.now()) known.delete(hash);
  };

  async function openSession(user: { id: string; login: string }, device: string) {
    const token = newToken();
    await pool.query('INSERT INTO sessions (user_id, token_hash, device) VALUES ($1, $2, $3)', [user.id, hashToken(token), device]);
    return { token, account: user.id, login: user.login };
  }

  async function confirm(userId: string, password: unknown) {
    logins.check(userId);
    const { rows: [user] } = await pool.query('SELECT password_hash FROM users WHERE id = $1', [userId]);
    if (user && typeof password === 'string' && (await checkPassword(password, user.password_hash))) return logins.clear(userId);
    logins.fail(userId);
    throw new HttpError(403, 'Пароль не подошёл');
  }

  return {
    async register(body: Record<string, unknown>) {
      invites.check('all');
      if (body.invite !== inviteCode) {
        invites.fail('all');
        throw new HttpError(403, 'Код приглашения не подошёл');
      }
      const login = readLogin(body.login);
      const hash = await hashPassword(readPassword(body.password));
      try {
        const { rows: [user] } = await pool.query(
          'INSERT INTO users (login, password_hash) VALUES ($1, $2) RETURNING id, login', [login, hash]
        );
        return await openSession(user, readDevice(body.device));
      } catch (e) {
        if ((e as { code?: string }).code === UNIQUE_VIOLATION) throw new HttpError(409, 'Такой логин уже занят');
        throw e;
      }
    },

    async login(body: Record<string, unknown>) {
      const login = readLogin(body.login);
      const password = readPassword(body.password);
      logins.check(login);
      const { rows: [user] } = await pool.query('SELECT id, login, password_hash FROM users WHERE login = $1', [login]);
      if (!(await checkPassword(password, user?.password_hash ?? (await nobody))) || !user) {
        logins.fail(login);
        throw new HttpError(403, 'Логин или пароль не подошёл');
      }
      logins.clear(login);
      return openSession(user, readDevice(body.device));
    },

    async authenticate(header: string | undefined): Promise<Session> {
      const token = header?.match(/^Bearer (.+)$/)?.[1];
      if (!token) throw new HttpError(401, 'Нужно войти');
      const hash = hashToken(token);
      const cached = known.get(hash);
      if (cached && cached.until > Date.now()) return cached.session;
      const { rows: [row] } = await pool.query('SELECT id, user_id FROM sessions WHERE token_hash = $1', [hash]);
      if (!row) throw new HttpError(401, 'Нужно войти заново');
      const session = { id: row.id, userId: row.user_id };
      known.set(hash, { session, until: Date.now() + 60 * 60_000 });
      return session;
    },

    async devices(session: Session) {
      const { rows } = await pool.query(
        `SELECT id, device AS name, extract(epoch FROM seen_at) * 1000 AS seen, id = $2 AS current
         FROM sessions WHERE user_id = $1 ORDER BY seen_at DESC`,
        [session.userId, session.id]
      );
      return rows.map((r) => ({ ...r, seen: Math.round(Number(r.seen)) }));
    },

    async closeSession(session: Session, id: string) {
      await pool.query('DELETE FROM sessions WHERE user_id = $1 AND id::text = $2', [session.userId, id]);
      forget((s) => s.id === id && s.userId === session.userId);
    },

    /** Меняет пароль и выходит на всех остальных устройствах */
    async changePassword(session: Session, body: Record<string, unknown>) {
      const next = readPassword(body.next);
      await confirm(session.userId, body.password);
      await pool.query('UPDATE users SET password_hash = $2 WHERE id = $1', [session.userId, await hashPassword(next)]);
      await pool.query('DELETE FROM sessions WHERE user_id = $1 AND id <> $2', [session.userId, session.id]);
      forget((s) => s.userId === session.userId && s.id !== session.id);
    },

    /** Удаляет аккаунт вместе со всеми записями и входами */
    async remove(session: Session, body: Record<string, unknown>) {
      await confirm(session.userId, body.password);
      await pool.query('DELETE FROM users WHERE id = $1', [session.userId]);
      forget((s) => s.userId === session.userId);
    },
  };
}
