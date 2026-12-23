import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

/** scrypt нарочно медленный и требует памяти: украденную базу не подобрать перебором */
const derive = (password: string, salt: Buffer) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(password.normalize('NFC'), salt, 32, { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }, (e, key) =>
      e ? reject(e) : resolve(key)
    )
  );

/** В базу попадает «соль:хеш», сам пароль нигде не хранится */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${(await derive(password, salt)).toString('hex')}`;
}

export async function checkPassword(password: string, stored: string): Promise<boolean> {
  const [salt, hash] = stored.split(':').map((part) => Buffer.from(part, 'hex'));
  return timingSafeEqual(await derive(password, salt), hash);
}

/** Ключ устройства: 256 случайных бит. Угадать нельзя, поэтому для хранения хватает быстрого хеша. */
export const newToken = () => randomBytes(32).toString('base64url');
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
