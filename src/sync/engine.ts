import { addDaysToKey, isDateKey, parseKey } from '../utils/dates';
import { isObj } from '../utils/parse';
import { SyncError } from './api';
import { assemble, canonical, flatten, partOf, Records, SyncData } from './records';

/** Всё, что устройство помнит о синхронизации между запусками */
export interface SyncState {
  server: string;
  login: string;
  account: string;
  /** Ключ этого устройства. null: вышли, но записи помним, чтобы продолжить с того же места. */
  token: string | null;
  /** Постоянный номер устройства: по нему считаются свои минуты фокуса */
  device: string;
  /** До какого изменения на сервере мы дочитали */
  cursor: number;
  /** Время последней известной правки. Новая правка всегда позже, даже если часы отстают. */
  clock: number;
  /** На сколько часы сервера отличаются от наших, мс */
  offset: number;
  syncedAt: number | null;
  /** Данные на момент последней сверки, по ним видно, что поменялось с тех пор */
  records: Records;
  /** Ключи записей, которые ещё не ушли на сервер */
  pending: string[];
}

export interface Change {
  key: string;
  value: unknown;
  time: number;
}
interface Answer {
  records: Change[];
  cursor: number;
  more: boolean;
  now: number;
}

export interface Ports {
  read: () => SyncData;
  /** Заменяет данные в приложении. false, если они не поместились в хранилище. */
  write: (data: Partial<SyncData>) => boolean;
  /** Запоминает состояние. Вызывается только после того, как сами данные записаны. */
  save: (state: SyncState) => boolean;
  /** POST /sync */
  send: (state: SyncState, body: { cursor: number; changes: Change[] }) => Promise<unknown>;
  /** Копия данных перед большими изменениями с другого устройства */
  backup: () => Promise<unknown>;
}

const BATCH = 500;
const BATCH_CHARS = 2_000_000;
/** Если с сервера пришло столько замен и удалений сразу, сначала сохраняем копию */
const BIG_CHANGE = 30;

/** Сервер такую запись не примет, и вся синхронизация встанет: пропускаем её */
const fits = (key: string, json: string) => key.length <= 1000 && !key.includes('\0') && json.length <= BATCH_CHARS;

function readAnswer(raw: unknown): Answer | 'resync' {
  if (isObj(raw) && raw.resync === true) return 'resync';
  if (!isObj(raw) || !Array.isArray(raw.records) || typeof raw.cursor !== 'number' || typeof raw.now !== 'number') {
    throw new SyncError('refused', 'Сервер ответил непонятно. Возможно, на нём другая версия.');
  }
  const records = raw.records.filter(
    (r): r is Change => isObj(r) && typeof r.key === 'string' && typeof r.time === 'number' && r.value !== undefined
  );
  return { records, cursor: raw.cursor, more: raw.more === true, now: raw.now };
}

/** Читает с сервера всё, что изменилось после state.cursor, и отправляет changes */
async function exchange(ports: Ports, state: SyncState, changes: Change[]) {
  const incoming: Change[] = [];
  let { cursor, offset } = state;
  let rest = changes;
  for (let more = true; more; ) {
    let size = 0;
    const fit = rest.slice(0, BATCH).findIndex((c, i) => (size += JSON.stringify(c.value).length) > BATCH_CHARS && i > 0);
    const batch = rest.slice(0, fit < 0 ? BATCH : fit);
    rest = rest.slice(batch.length);
    const answer = readAnswer(await ports.send(state, { cursor, changes: batch }));
    if (answer === 'resync') return answer;
    incoming.push(...answer.records);
    cursor = answer.cursor;
    offset = answer.now - Date.now();
    more = answer.more || rest.length > 0;
  }
  return { incoming, cursor, offset };
}

export function createEngine(ports: Ports, initial: SyncState) {
  let state = initial;
  /** Как выглядели данные при последней сверке */
  let last = flatten(assemble(state.records, ports.read()), state.records, state.device);

  const tick = () => {
    state.clock = Math.max(Date.now() + state.offset, state.clock + 1);
    return state.clock;
  };

  /** Находит, что человек поменял с прошлой сверки, и ставит в очередь на отправку */
  function collect(): boolean {
    const next = flatten(ports.read(), state.records, state.device);
    const changes: Change[] = [];
    let time = 0;
    const stamp = () => (time ||= tick());
    for (const [key, json] of next) {
      if (last.get(key) === json) continue;
      if (!fits(key, json)) {
        console.error('Запись слишком большая, она останется только здесь:', key.slice(0, 100));
        continue;
      }
      changes.push({ key, value: JSON.parse(json), time: last.has(key) ? stamp() : firstTime(key, stamp()) });
    }
    for (const key of last.keys()) if (!next.has(key)) changes.push({ key, value: null, time: stamp() });
    last = next;
    if (!changes.length) return false;
    const records = { ...state.records };
    const pending = new Set(state.pending);
    for (const { key, value, time: at } of changes) {
      records[key] = { value, time: at };
      pending.add(key);
    }
    state = { ...state, records, pending: [...pending] };
    ports.save(state);
    return true;
  }

  /** Принимает ответ сервера и обновляет приложение */
  function accept(sent: Change[], { incoming, cursor, offset }: { incoming: Change[]; cursor: number; offset: number }) {
    const records = { ...state.records };
    const pending = new Set(state.pending);
    // Если запись успели поменять, пока шёл запрос, она остаётся в очереди
    for (const { key, time } of sent) if (records[key]?.time === time) pending.delete(key);
    const changed = new Set<keyof SyncData>();
    let { clock } = state;
    for (const { key, value, time } of incoming) {
      clock = Math.max(clock, time);
      const mine = records[key];
      if (pending.has(key) && mine.time > time) continue;
      pending.delete(key);
      if (canonical(mine?.value ?? null) !== canonical(value)) changed.add(partOf(key));
      records[key] = { value, time };
    }
    // Удаление дошло до сервера: помнить о нём здесь больше незачем
    for (const key of Object.keys(records)) if (records[key].value === null && !pending.has(key)) delete records[key];
    replace({ ...state, records, pending: [...pending], cursor, offset, clock, syncedAt: Date.now() }, changed);
  }

  /** Ставит новое состояние и записывает в приложение те части данных, которые в нём изменились */
  function replace(next: SyncState, parts: Set<keyof SyncData>) {
    state = next;
    const current = ports.read();
    const fresh = assemble(state.records, current);
    const patch = Object.fromEntries([...parts].map((part) => [part, fresh[part]])) as Partial<SyncData>;
    // Сначала данные, потом записи: если программу закроют между ними, ничего не потеряется
    const written = !parts.size || ports.write(patch);
    last = flatten({ ...current, ...patch }, state.records, state.device);
    if (!written || !ports.save(state)) throw new SyncError('refused', 'На этом устройстве закончилось место для данных');
  }

  const queue = (): Change[] => state.pending.map((key) => ({ key, ...state.records[key] }));

  return {
    get state() {
      return state;
    },
    setToken(token: string | null) {
      state = { ...state, token };
      ports.save(state);
    },
    collect,

    /** Данные в хранилище испортились: берём их из последней сверки */
    recover() {
      const { records } = state;
      if (Object.values(records).some((r) => r.value !== null)) replace(state, new Set(['tracks', 'schedule', 'profile', 'focus']));
    },

    async sync(): Promise<void> {
      collect();
      let sent = queue();
      let answer = await exchange(ports, state, sent);
      if (answer === 'resync') {
        // Базу на сервере восстановили из старой копии: сверяем всё с начала
        state = { ...state, cursor: 0, pending: Object.keys(state.records) };
        sent = queue();
        answer = await exchange(ports, state, sent);
        if (answer === 'resync') throw new SyncError('refused', 'Сервер ответил непонятно');
      }
      const replaced = answer.incoming.filter(({ key, value }) => {
        const mine = state.records[key]?.value ?? null;
        return mine !== null && canonical(mine) !== canonical(value);
      });
      if (replaced.length >= BIG_CHANGE) await ports.backup();
      // Пока шёл запрос, человек мог что-то поменять
      collect();
      accept(sent, answer);
      // Из-за новых данных могли закрыться прошедшие дни: это уйдёт в следующий раз
      collect();
    },
  };
}
export type Engine = ReturnType<typeof createEngine>;

/** План прошедшего дня каждое устройство записывает само. Временем правки считаем конец этого дня, чтобы победил первый. */
function firstTime(key: string, now: number): number {
  const date = key.startsWith('history/') ? key.slice('history/'.length) : '';
  return isDateKey(date) ? Math.min(now, parseKey(addDaysToKey(date, 1)).getTime()) : now;
}

export interface Summary {
  tracks: number;
  blocks: number;
}
const summary = ({ tracks, schedule }: SyncData): Summary => ({ tracks: tracks.length, blocks: schedule.blocks.length });
const isEmpty = ({ tracks, schedule }: SyncData) =>
  !tracks.length && !schedule.blocks.length && !Object.values(schedule.done).some((ids) => ids.length);

export type JoinChoice = 'merge' | 'cloud';

/**
 * Первое подключение устройства к аккаунту. Если данные есть и там и здесь, решает человек.
 * null: передумал, ничего не изменилось. Копию данных перед заменой делает choose.
 */
export async function join(
  ports: Ports,
  session: Pick<SyncState, 'server' | 'login' | 'account' | 'token' | 'device'>,
  choose: (here: Summary, cloud: Summary) => Promise<JoinChoice | null>
): Promise<Engine | null> {
  const blank: SyncState = { ...session, cursor: 0, clock: 0, offset: 0, syncedAt: null, records: {}, pending: [] };
  const answer = await exchange(ports, blank, []);
  if (answer === 'resync') throw new SyncError('refused', 'Сервер ответил непонятно');
  const { incoming, cursor, offset } = answer;
  const cloud: Records = Object.fromEntries(incoming.map(({ key, value, time }) => [key, { value, time }]));
  const cloudIsEmpty = isEmpty(assemble(cloud, ports.read()));

  let choice: JoinChoice | null = cloudIsEmpty ? 'merge' : 'cloud';
  if (!cloudIsEmpty && !isEmpty(ports.read())) {
    choice = await choose(summary(ports.read()), summary(assemble(cloud, ports.read())));
    if (!choice) return null;
  }

  const state: SyncState = {
    ...blank, cursor, offset, syncedAt: Date.now(),
    clock: incoming.reduce((max, r) => Math.max(max, r.time), 0),
    records: Object.fromEntries(Object.entries(cloud).filter(([, r]) => r.value !== null)),
  };
  if (choice === 'merge') addOwn(state, cloud, ports.read(), cloudIsEmpty);
  const engine = createEngine(ports, state);
  engine.recover();
  return engine;
}

/**
 * Добавляет к облаку то, что есть на устройстве. Совпавшие записи остаются как в облаке,
 * а удалённые там не возвращаются. Если облако пустое, всё берётся с устройства.
 */
function addOwn(state: SyncState, cloud: Records, here: SyncData, cloudIsEmpty: boolean) {
  const time = Math.max(Date.now() + state.offset, state.clock + 1);
  state.clock = time;
  const add = (key: string, value: unknown) => {
    state.records[key] = { value, time };
    state.pending.push(key);
  };
  // Свои ветки и шаги ставим после тех, что уже есть в облаке
  const lastOrder = Math.max(0, ...Object.values(cloud).map(({ value }) => (isObj(value) && typeof value.order === 'number' ? value.order : 0)));
  for (const [key, json] of flatten(here, {}, state.device)) {
    if (partOf(key) === 'focus' || !fits(key, json) || (key in cloud && !cloudIsEmpty)) continue;
    const value: unknown = JSON.parse(json);
    if (isObj(value) && typeof value.order === 'number') value.order += lastOrder;
    add(key, value);
  }
  // Данные могли перенести файлом, тогда минуты здесь и там одни и те же. Не складываем, а берём большее.
  const there = assemble(cloud, here).focus;
  for (const [date, minutes] of Object.entries(here.focus)) {
    const extra = minutes - (there[date] ?? 0);
    const key = `focus/${date}/${state.device}`;
    const own = cloud[key]?.value;
    if (extra > 0) add(key, extra + (typeof own === 'number' ? own : 0));
  }
}
