import { readFile } from 'node:fs/promises';
import pg from 'pg';

// bigint приходит строкой, потому что бывает больше точных чисел JS. Наши номера и время до этого не дорастут.
pg.types.setTypeParser(pg.types.builtins.INT8, Number);

export type Pool = pg.Pool;
export type Db = Pick<pg.PoolClient, 'query'>;

export function connect(connectionString: string): Pool {
  const pool = new pg.Pool({ connectionString, max: 5, connectionTimeoutMillis: 15_000, idleTimeoutMillis: 10_000 });
  // Neon засыпает и рвёт свободные соединения. Без обработчика это уронило бы весь сервер.
  pool.on('error', (e) => console.error('Соединение с базой закрылось:', e.message));
  return pool;
}

export async function migrate(pool: Pool) {
  await pool.query(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'));
}

/** Либо выполнится всё, что внутри, либо ничего */
export async function transaction<T>(pool: Pool, run: (db: Db) => Promise<T>): Promise<T> {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    const result = await run(db);
    await db.query('COMMIT');
    db.release();
    return result;
  } catch (e) {
    // Если и откат не прошёл, соединение сломано: выбрасываем его
    await db.query('ROLLBACK').then(() => db.release(), (error: Error) => db.release(error));
    throw e;
  }
}
