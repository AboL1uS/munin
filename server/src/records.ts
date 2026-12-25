import type { Session } from './accounts.ts';
import { type Db, type Pool, transaction } from './db.ts';
import { HttpError } from './errors.ts';

export interface Change {
  key: string;
  /** null = запись удалена */
  value: unknown;
  /** Когда поменяли на устройстве, мс */
  time: number;
}

const PAGE = 2000;
const MAX_CHANGES = 1000;

const isCount = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;

function readChanges(raw: unknown): Change[] {
  if (!Array.isArray(raw) || raw.length > MAX_CHANGES) throw new HttpError(400, `changes: список до ${MAX_CHANGES} записей`);
  const keys = new Set<string>();
  return raw.map((c) => {
    const { key, value, time } = c ?? {};
    if (typeof key !== 'string' || !key || key.length > 1000 || key.includes('\0') || keys.has(key) || value === undefined || !isCount(time)) {
      throw new HttpError(400, `Запись ${JSON.stringify(key)?.slice(0, 100)} не подходит`);
    }
    keys.add(key);
    return { key, value, time };
  });
}

/** Записывает то, что новее имеющегося. Возвращает ключи принятых записей. */
async function save(db: Db, userId: string, seq: number, changes: Change[]): Promise<string[]> {
  const now = Date.now();
  const { rows } = await db.query(
    `INSERT INTO records (user_id, key, value, time, seq)
     SELECT $1, c.key, c.value::json, c.time, $2 + c.n
     FROM unnest($3::text[], $4::text[], $5::bigint[]) WITH ORDINALITY AS c (key, value, time, n)
     ON CONFLICT (user_id, key) DO UPDATE SET value = excluded.value, time = excluded.time, seq = excluded.seq
       WHERE records.time < excluded.time
     RETURNING key`,
    [
      userId, seq,
      changes.map((c) => c.key),
      changes.map((c) => (c.value === null ? null : JSON.stringify(c.value))),
      // Часы устройства могут спешить: правка «из будущего» не должна побеждать все следующие
      changes.map((c) => Math.min(c.time, now)),
    ]
  );
  await db.query('UPDATE users SET seq = $2 WHERE id = $1', [userId, seq + changes.length]);
  return rows.map((r) => r.key);
}

export function createRecords(pool: Pool) {
  /** Номер последнего изменения у каждого человека: если нового нет, базу не трогаем */
  const latest = new Map<string, number>();

  return {
    forget: (userId: string) => void latest.delete(userId),

    /** Принимает правки устройства и отдаёт всё, что изменилось после cursor */
    async sync({ id: sessionId, userId }: Session, body: Record<string, unknown>) {
      const { cursor } = body;
      if (!isCount(cursor)) throw new HttpError(400, 'cursor: нужно число');
      const changes = readChanges(body.changes);
      if (!changes.length && latest.get(userId) === cursor) return { records: [], cursor, more: false, now: Date.now() };

      const answer = await transaction(pool, async (db) => {
        // FOR UPDATE: два устройства одного человека пишут по очереди, номера идут без пропусков
        const { rows: [user] } = await db.query(
          `SELECT seq FROM users WHERE id = $1 ${changes.length ? 'FOR UPDATE' : ''}`, [userId]
        );
        if (!user) throw new HttpError(401, 'Нужно войти заново');
        // Устройство видело больше, чем есть здесь: базу восстановили из старой копии
        if (cursor > user.seq) return null;

        const accepted = changes.length ? await save(db, userId, user.seq, changes) : [];
        const rejected = changes.map((c) => c.key).filter((key) => !accepted.includes(key));
        const { rows } = await db.query(
          `SELECT key, value, time, seq FROM records
           WHERE user_id = $1 AND (seq > $2 OR key = ANY($3)) AND key <> ALL($4)
           ORDER BY seq LIMIT ${PAGE + 1}`,
          [userId, cursor, rejected, accepted]
        );
        await db.query(`UPDATE sessions SET seen_at = now() WHERE id = $1 AND seen_at < now() - interval '5 minutes'`, [sessionId]);
        return { rows, seq: user.seq + changes.length };
      });
      if (!answer) return { resync: true, now: Date.now() };

      latest.set(userId, Math.max(answer.seq, latest.get(userId) ?? 0));
      const more = answer.rows.length > PAGE;
      const page = answer.rows.slice(0, PAGE);
      return {
        records: page.map(({ key, value, time }): Change => ({ key, value, time })),
        cursor: more ? Math.max(cursor, page[PAGE - 1].seq) : answer.seq,
        more,
        now: Date.now(),
      };
    },
  };
}
