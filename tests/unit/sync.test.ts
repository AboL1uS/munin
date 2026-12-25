import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SyncError } from '../../src/sync/api';
import { Change, createEngine, Engine, join, JoinChoice, Ports, SyncState } from '../../src/sync/engine';
import { assemble, canonical, flatten, placeOrders, Records, SyncData } from '../../src/sync/records';
import { DEFAULT_PROFILE } from '../../src/utils/parse';
import { closePastDays, emptySchedule, removeBlock, ScheduleBlock, toggleDone, upsertBlock } from '../../src/utils/schedule';
import { insertAt, moveItem, newTask, newTopic, newTrack, patchTopic, patchTrack, setCompleted } from '../../src/utils/tracks';

const NOW = new Date(2026, 11, 23, 12, 0).getTime();
beforeEach(() => void vi.useFakeTimers({ now: NOW }));
afterEach(() => void vi.useRealTimers());

/** Сервер в памяти: те же правила, что в server/src/records.ts */
class Cloud {
  records = new Map<string, Change & { seq: number }>();
  seq = 0;
  page = 2000;
  sync({ cursor, changes }: { cursor: number; changes: Change[] }) {
    const now = Date.now();
    if (cursor > this.seq) return { resync: true, now };
    const rejected: string[] = [];
    const accepted: string[] = [];
    for (const c of changes) {
      this.seq++;
      const mine = this.records.get(c.key);
      const time = Math.min(c.time, now);
      if (mine && mine.time >= time) rejected.push(c.key);
      else {
        this.records.set(c.key, { ...c, time, seq: this.seq });
        accepted.push(c.key);
      }
    }
    const rows = [...this.records.values()]
      .filter((r) => (r.seq > cursor || rejected.includes(r.key)) && !accepted.includes(r.key))
      .sort((a, b) => a.seq - b.seq);
    const page = rows.slice(0, this.page);
    const more = rows.length > this.page;
    return {
      records: page.map(({ key, value, time }) => ({ key, value, time })), more, now,
      cursor: more ? Math.max(cursor, page[page.length - 1].seq) : this.seq,
    };
  }
  alive = () => [...this.records.values()].filter((r) => r.value !== null).map((r) => r.key).sort();
}

const blank = (): SyncData => ({
  profile: { ...DEFAULT_PROFILE, joinedAt: 1 }, tracks: [], focus: {}, schedule: { ...emptySchedule(), week1Monday: '2026-12-21' },
});
const block = (id: string, patch: Partial<ScheduleBlock> = {}): ScheduleBlock =>
  ({ id, title: id, category: 'self', days: [1, 2, 3, 4, 5, 6, 7], start: '10:00', duration: 30, ...patch });

/** Устройство: данные приложения, движок и связь, которую можно оборвать */
class Device {
  data: SyncData;
  engine!: Engine;
  saved: SyncState | null = null;
  online = true;
  full = false;
  backups = 0;
  requests = 0;
  ports: Ports;
  constructor(private cloud: Cloud, private name: string, data: Partial<SyncData> = {}) {
    this.data = { ...blank(), ...data };
    this.ports = {
      read: () => this.data,
      write: (patch) => {
        if (this.full) return false;
        this.data = { ...this.data, ...patch, ...(patch.schedule ? { schedule: closePastDays(patch.schedule) } : {}) };
        return true;
      },
      save: (state) => !this.full && Boolean((this.saved = structuredClone(state))),
      send: async (_, body) => {
        this.requests++;
        if (!this.online) throw new SyncError('offline', 'Нет связи');
        // Как по сети: туда и обратно только JSON
        return JSON.parse(JSON.stringify(this.cloud.sync(JSON.parse(JSON.stringify(body)))));
      },
      backup: async () => void this.backups++,
    };
  }
  async join(choice: JoinChoice | null = 'merge') {
    const engine = await join(this.ports, { server: 's', login: 'l', account: 'a', token: 't', device: this.name }, async () => choice);
    if (engine) this.engine = engine;
    return engine;
  }
  change(patch: (d: SyncData) => Partial<SyncData>) {
    vi.advanceTimersByTime(10);
    this.data = { ...this.data, ...patch(this.data) };
    this.engine.collect();
  }
  /** Программу закрыли и открыли */
  restart = () => void (this.engine = createEngine(this.ports, structuredClone(this.saved!)));
  sync = () => this.engine.sync();
}

/** Данные без того, что у каждого устройства своё */
const shared = (d: SyncData) => [...flatten(d, {}, 'x')].map(([k, v]) => (/"order"/.test(v) ? [k, v.replace(/"order":[^,}]+/, '')] : [k, v])).sort();
const same = (...devices: Device[]) => {
  for (const d of devices.slice(1)) {
    expect(shared(d.data)).toEqual(shared(devices[0].data));
    expect(d.data.tracks.map((t) => [t.id, t.topics.map((g) => [g.id, g.tasks.map((k) => k.id)])]))
      .toEqual(devices[0].data.tracks.map((t) => [t.id, t.topics.map((g) => [g.id, g.tasks.map((k) => k.id)])]));
  }
};
const track = (title: string, ...steps: string[]) => newTrack(title, 'Java', '', [newTopic('Тема', steps)]);

async function pair(data: Partial<SyncData> = {}) {
  const cloud = new Cloud();
  const pc = new Device(cloud, 'pc', data);
  await pc.join();
  await pc.sync();
  const phone = new Device(cloud, 'phone');
  await phone.join();
  await phone.sync();
  same(pc, phone);
  return { cloud, pc, phone };
}

describe('записи', () => {
  it('данные переживают разбор на записи и сборку обратно', () => {
    const java = setCompleted([track('Java', 'один', 'два')], '', () => false, true)[0];
    const data: SyncData = {
      profile: { name: 'Али', role: 'Студент', avatar: 'data:image/png;base64,AA', joinedAt: 5 },
      tracks: setCompleted([java, track('Пустая')], java.id, (k) => k.title === 'один', true),
      focus: { '2026-12-22': 50 },
      schedule: {
        ...emptySchedule(), week1Monday: '2026-12-21', studyWeek: { monday: '2026-12-21', number: 15 }, notify: false,
        blocks: [block('b/с косой', { notes: 'x', week: 2 }), block('a', { days: [], date: '2026-12-24' })],
        categories: [{ id: 'c-1', label: 'Чтение', color: '#fff' }],
        done: { '2026-12-22': ['b/с косой'] }, skipped: { '2026-12-23': ['a'] }, totals: { '2026-12-01': 3 },
        history: { '2026-12-22': [{ id: 'a', title: 'a', category: 'self', start: '10:00', duration: 30 }] },
      },
    };
    const records: Records = Object.fromEntries([...flatten(data, {}, 'pc')].map(([k, v]) => [k, { value: JSON.parse(v), time: 1 }]));
    const back = assemble(records, data);
    expect(canonical(back)).toBe(canonical(data));
  });

  it('перестановка меняет одну запись, а не весь список', () => {
    const base: Records = Object.fromEntries('abcdef'.split('').map((k, i) => [k, { value: { order: i + 1 }, time: 1 }]));
    const changed = (keys: string) => {
      const orders = placeOrders(keys.split(''), base);
      expect(orders).toEqual([...orders].sort((a, b) => a - b));
      return keys.split('').filter((k, i) => (base[k]?.value as { order: number } | undefined)?.order !== orders[i]).join('');
    };
    expect(changed('abcdef')).toBe('');
    expect(changed('abdef')).toBe('');
    expect(changed('fabcde')).toBe('f');
    expect(changed('acbdef')).toHaveLength(1);
    expect(changed('abcxdef')).toBe('x');
    expect(changed('xyabcdef')).toBe('xy');
    expect(changed('abcdefxy')).toBe('xy');
  });

  it('место между соседями заканчивается: список нумеруется заново', () => {
    const base: Records = { a: { value: { order: 1 }, time: 1 }, b: { value: { order: 1.0000001 }, time: 1 } };
    expect(placeOrders(['a', 'x', 'b'], base)).toEqual([1, 2, 3]);
  });
});

describe('два устройства', () => {
  it('всё, что было на первом, появляется на втором', async () => {
    const { pc, phone } = await pair({ tracks: [track('Java', 'один', 'два')], schedule: { ...blank().schedule, blocks: [block('a')] } });
    expect(phone.data.tracks[0].topics[0].tasks.map((t) => t.title)).toEqual(['один', 'два']);
    expect(phone.data.schedule.blocks).toEqual(pc.data.schedule.blocks);
  });

  it('правки без интернета с двух сторон складываются', async () => {
    const { pc, phone } = await pair({ tracks: [track('Java', 'один', 'два')], schedule: { ...blank().schedule, blocks: [block('a'), block('b')] } });
    const [{ id, topics: [topic] }] = pc.data.tracks;
    phone.online = false;
    pc.change((d) => ({ tracks: patchTopic(d.tracks, id, topic.id, (t) => ({ ...t, title: 'Новое имя', tasks: [...t.tasks, newTask('три')] })) }));
    pc.change((d) => ({ schedule: toggleDone(d.schedule, '2026-12-23', 'a') }));
    pc.change((d) => ({ tracks: patchTopic(d.tracks, id, topic.id, (t) => ({ ...t, tasks: t.tasks.map((k) => (k.title === 'один' ? { ...k, title: 'раз' } : k)) })) }));
    await pc.sync();
    phone.change((d) => ({ tracks: setCompleted(d.tracks, id, (k) => k.title === 'один', true) }));
    phone.change((d) => ({ schedule: toggleDone(d.schedule, '2026-12-23', 'b') }));
    await expect(phone.sync()).rejects.toMatchObject({ kind: 'offline' });
    phone.restart();
    phone.online = true;
    await phone.sync();
    await pc.sync();
    same(pc, phone);
    const [step] = pc.data.tracks[0].topics[0].tasks;
    expect(step).toMatchObject({ title: 'раз', completed: true });
    expect(pc.data.tracks[0].topics[0].title).toBe('Новое имя');
    expect(pc.data.schedule.done['2026-12-23'].sort()).toEqual(['a', 'b']);
  });

  it('одно и то же поменяли на двух: остаётся более поздняя правка, даже если она дошла первой', async () => {
    const { pc, phone } = await pair({ schedule: { ...blank().schedule, blocks: [block('a')] } });
    pc.change((d) => ({ schedule: upsertBlock(d.schedule, block('a', { start: '07:00' })) }));
    phone.change((d) => ({ schedule: upsertBlock(d.schedule, block('a', { start: '08:00' })) }));
    await phone.sync();
    await pc.sync();
    await phone.sync();
    same(pc, phone);
    expect(pc.data.schedule.blocks[0].start).toBe('08:00');
  });

  it('спешащие часы не дают вечного преимущества', async () => {
    const { pc, phone } = await pair({ schedule: { ...blank().schedule, blocks: [block('a')] } });
    // На телефоне часы ушли на сутки вперёд, сервер это заметил и поправил
    phone.engine.state.offset = 0;
    vi.setSystemTime(Date.now() + 86_400_000);
    phone.change((d) => ({ schedule: upsertBlock(d.schedule, block('a', { start: '08:00' })) }));
    vi.setSystemTime(Date.now() - 86_400_000);
    await phone.sync();
    await pc.sync();
    pc.change((d) => ({ schedule: upsertBlock(d.schedule, block('a', { start: '07:00' })) }));
    await pc.sync();
    await phone.sync();
    same(pc, phone);
    expect(phone.data.schedule.blocks[0].start).toBe('07:00');
  });

  it('удаление доходит, «Вернуть» тоже', async () => {
    const { cloud, pc, phone } = await pair({ tracks: [track('Java', 'один'), track('Go', 'два')] });
    const [java] = pc.data.tracks;
    pc.change((d) => ({ tracks: d.tracks.slice(1) }));
    await pc.sync();
    await phone.sync();
    expect(phone.data.tracks.map((t) => t.title)).toEqual(['Go']);
    expect(cloud.alive().filter((k) => k.startsWith('task/'))).toHaveLength(1);
    pc.change((d) => ({ tracks: insertAt(d.tracks, 0, java) }));
    await pc.sync();
    await phone.sync();
    same(pc, phone);
    expect(phone.data.tracks.map((t) => t.title)).toEqual(['Java', 'Go']);
  });

  it('ветку удалили, пока на другом устройстве в ней отмечали шаг: ничего не ломается', async () => {
    const { pc, phone } = await pair({ tracks: [track('Java', 'один')] });
    const [{ id }] = pc.data.tracks;
    pc.change(() => ({ tracks: [] }));
    phone.change((d) => ({ tracks: setCompleted(d.tracks, id, () => true, true) }));
    await pc.sync();
    await phone.sync();
    await pc.sync();
    same(pc, phone);
    expect(pc.data.tracks).toEqual([]);
  });

  it('порядок шагов и веток общий', async () => {
    const { pc, phone } = await pair({ tracks: [track('A', '1', '2', '3', '4'), track('B')] });
    const [a] = pc.data.tracks;
    const [topic] = a.topics;
    pc.change((d) => ({ tracks: moveItem(patchTopic(d.tracks, a.id, topic.id, (t) => ({ ...t, tasks: moveItem(t.tasks, t.tasks[3].id, -1) })), a.id, 1) }));
    phone.change((d) => ({ tracks: patchTopic(d.tracks, a.id, topic.id, (t) => ({ ...t, tasks: insertAt(t.tasks, 1, newTask('полтора')) })) }));
    for (const d of [pc, phone, pc]) await d.sync();
    same(pc, phone);
    expect(pc.data.tracks.map((t) => t.title)).toEqual(['B', 'A']);
    expect(pc.data.tracks[1].topics[0].tasks.map((t) => t.title)).toEqual(['1', 'полтора', '2', '4', '3']);
  });

  it('минуты фокуса складываются', async () => {
    const { pc, phone } = await pair({ focus: { '2026-12-22': 25 } });
    pc.change((d) => ({ focus: { ...d.focus, '2026-12-23': 25 } }));
    phone.change((d) => ({ focus: { ...d.focus, '2026-12-23': 50 } }));
    for (const d of [pc, phone, pc]) await d.sync();
    phone.change((d) => ({ focus: { ...d.focus, '2026-12-23': d.focus['2026-12-23'] + 5 } }));
    for (const d of [phone, pc]) await d.sync();
    expect(pc.data.focus).toEqual({ '2026-12-22': 25, '2026-12-23': 80 });
    expect(phone.data.focus).toEqual(pc.data.focus);
  });

  it('прошедший день записывает тот, кто успел первым, правка руками важнее', async () => {
    const { pc, phone } = await pair({ schedule: { ...blank().schedule, blocks: [block('a')], done: { '2026-12-22': ['a'] } } });
    phone.online = false;
    pc.change((d) => ({ schedule: upsertBlock(d.schedule, block('b')) }));
    vi.setSystemTime(new Date(2026, 11, 24, 0, 0, 1));
    for (const d of [pc, phone]) d.change((x) => ({ schedule: closePastDays(x.schedule) }));
    await pc.sync();
    phone.online = true;
    await phone.sync();
    same(pc, phone);
    expect(phone.data.schedule.history['2026-12-23'].map((b) => b.id)).toEqual(['a', 'b']);
    phone.change((d) => ({ schedule: upsertBlock(d.schedule, block('разовое', { days: [], date: '2026-12-23', start: '11:00' })) }));
    for (const d of [phone, pc]) await d.sync();
    expect(pc.data.schedule.history['2026-12-23'].map((b) => b.id)).toContain('разовое');
  });

  it('личное не уходит: свёрнутые темы и напоминания', async () => {
    const { pc, phone } = await pair({ tracks: [track('Java', 'один')] });
    const [{ id, topics: [topic] }] = pc.data.tracks;
    phone.change((d) => ({ tracks: patchTopic(d.tracks, id, topic.id, (t) => ({ ...t, isCollapsed: true })), schedule: { ...d.schedule, notify: false } }));
    expect(phone.engine.state.pending).toEqual([]);
    pc.change((d) => ({ tracks: patchTrack(d.tracks, id, (t) => ({ ...t, title: 'Kotlin' })), schedule: upsertBlock(d.schedule, block('a')) }));
    for (const d of [pc, phone]) await d.sync();
    expect(phone.data.tracks[0]).toMatchObject({ title: 'Kotlin', topics: [{ isCollapsed: true }] });
    expect(phone.data.schedule.notify).toBe(false);
  });
});

describe('подключение устройства', () => {
  const pcData = () => ({ tracks: [track('Java', 'один')], schedule: { ...blank().schedule, blocks: [block('a')] }, focus: { '2026-12-22': 25 } });

  it('копию переносили файлом: ничего не двоится', async () => {
    const data = pcData();
    const { cloud, pc } = await pair(data);
    const before = cloud.alive().filter((k) => !k.startsWith('focus/'));
    const third = new Device(cloud, 'third', structuredClone(data));
    await third.join('merge');
    for (const d of [third, pc]) await d.sync();
    same(pc, third);
    expect(cloud.alive().filter((k) => !k.startsWith('focus/'))).toEqual(before);
    expect(pc.data.focus).toEqual({ '2026-12-22': 25 });
  });

  it('объединить: добавляется только новое, удалённое не воскресает', async () => {
    const data = { ...pcData(), tracks: [track('Java', 'один'), track('Старая', 'x')] };
    const { cloud, pc } = await pair(data);
    pc.change((d) => ({ tracks: [{ ...d.tracks[0], title: 'Java 21' }] }));
    await pc.sync();
    const laptop = new Device(cloud, 'laptop', { ...structuredClone(data), tracks: [track('Своя', 'y'), ...structuredClone(data.tracks)], focus: { '2026-12-22': 40 } });
    await laptop.join('merge');
    for (const d of [laptop, pc]) await d.sync();
    same(pc, laptop);
    expect(pc.data.tracks.map((t) => t.title)).toEqual(['Java 21', 'Своя']);
    expect(pc.data.focus).toEqual({ '2026-12-22': 40 });
  });

  it('взять из облака: свои данные заменяются; передумал: ничего не меняется', async () => {
    const { cloud, pc } = await pair(pcData());
    const phone = new Device(cloud, 'vivo', { tracks: [track('Пример', 'x')] });
    const before = structuredClone(phone.data);
    expect(await phone.join(null)).toBeNull();
    expect(phone.data).toEqual(before);
    expect(phone.saved).toBeNull();
    await phone.join('cloud');
    await phone.sync();
    same(pc, phone);
    expect(phone.data.tracks.map((t) => t.title)).toEqual(['Java']);
  });

  it('вошёл снова после выхода: отправляется только то, что поменялось', async () => {
    const { pc, phone } = await pair(pcData());
    // Вышли: движок не следит, но данные меняются
    phone.data = { ...phone.data, schedule: removeBlock(phone.data.schedule, 'a') };
    pc.change((d) => ({ tracks: patchTrack(d.tracks, d.tracks[0].id, (t) => ({ ...t, title: 'Java 21' })) }));
    await pc.sync();
    phone.restart();
    for (const d of [phone, pc]) await d.sync();
    same(pc, phone);
    expect(pc.data.schedule.blocks).toEqual([]);
    expect(pc.data.tracks[0].title).toBe('Java 21');
  });
});

describe('сбои', () => {
  const big = () => ({ tracks: [track('Java', ...Array.from({ length: 1200 }, (_, i) => `шаг ${i}`))] });

  it('большие данные идут частями, обрыв посередине ничего не портит', async () => {
    const cloud = new Cloud();
    cloud.page = 100;
    const pc = new Device(cloud, 'pc', big());
    await pc.join();
    const send = pc.ports.send;
    let left = 2;
    pc.ports.send = (...args) => (left-- > 0 ? send(...args) : Promise.reject(new SyncError('offline', 'Обрыв')));
    await expect(pc.sync()).rejects.toMatchObject({ kind: 'offline' });
    pc.ports.send = send;
    pc.restart();
    await pc.sync();
    expect(pc.engine.state.pending).toEqual([]);

    const phone = new Device(cloud, 'phone');
    await phone.join();
    pc.change((d) => ({ tracks: patchTopic(d.tracks, d.tracks[0].id, d.tracks[0].topics[0].id, (t) => ({ ...t, title: 'x', tasks: t.tasks.map((k) => ({ ...k, title: `${k.title}!` })) })) }));
    await pc.sync();
    const load = phone.ports.send;
    left = 3;
    phone.ports.send = (...args) => (left-- > 0 ? load(...args) : Promise.reject(new SyncError('offline', 'Обрыв')));
    await expect(phone.sync()).rejects.toMatchObject({ kind: 'offline' });
    phone.engine.collect();
    expect(phone.engine.state.pending).toEqual([]);
    phone.ports.send = load;
    await phone.sync();
    same(pc, phone);
    // Чужих изменений пришло много: перед ними сделана копия
    expect(phone.backups).toBe(1);
  });

  it('правка во время запроса не теряется', async () => {
    const { pc, phone } = await pair({ schedule: { ...blank().schedule, blocks: [block('a')] } });
    phone.change((d) => ({ schedule: upsertBlock(upsertBlock(d.schedule, block('a', { title: 'раньше' })), block('b')) }));
    await phone.sync();
    const send = pc.ports.send;
    pc.ports.send = async (...args) => {
      const answer = await send(...args);
      // Ответ уже в пути, а человек ещё печатает
      vi.advanceTimersByTime(5);
      pc.data = { ...pc.data, schedule: upsertBlock(pc.data.schedule, block('a', { title: 'позже' })) };
      pc.ports.send = send;
      return answer;
    };
    await pc.sync();
    expect(pc.data.schedule.blocks.map((b) => b.title)).toEqual(['позже', 'b']);
    for (const d of [pc, phone]) await d.sync();
    same(pc, phone);
    expect(phone.data.schedule.blocks[0].title).toBe('позже');
  });

  it('место закончилось: сервер не принимает это за удаление', async () => {
    const { cloud, pc, phone } = await pair({ tracks: [track('Java', 'один')] });
    pc.change((d) => ({ tracks: [...d.tracks, track('Go', 'два')] }));
    await pc.sync();
    phone.full = true;
    await expect(phone.sync()).rejects.toMatchObject({ kind: 'refused' });
    phone.full = false;
    phone.restart();
    await phone.sync();
    await pc.sync();
    same(pc, phone);
    expect(cloud.alive().filter((k) => k.startsWith('track/'))).toHaveLength(2);
  });

  it('данные на устройстве испортились: берутся из последней сверки, в облаке ничего не удаляется', async () => {
    const { pc, phone } = await pair({ tracks: [track('Java', 'один')], schedule: { ...blank().schedule, blocks: [block('a')] } });
    phone.data = blank();
    phone.restart();
    phone.engine.recover();
    for (const d of [phone, pc]) await d.sync();
    same(pc, phone);
    expect(phone.data.tracks).toHaveLength(1);
  });

  it('база на сервере откатилась: устройства присылают недостающее', async () => {
    const { cloud, pc, phone } = await pair({ tracks: [track('Java', 'один')] });
    const old = new Map(cloud.records);
    const { seq } = cloud;
    pc.change((d) => ({ tracks: [...d.tracks, track('Go', 'два')] }));
    for (const d of [pc, phone]) await d.sync();
    cloud.records = old;
    cloud.seq = seq;
    for (const d of [phone, pc]) await d.sync();
    same(pc, phone);
    expect(cloud.alive().filter((k) => k.startsWith('track/'))).toHaveLength(2);
  });

  it('случайные правки на трёх устройствах с обрывами всегда сходятся', async () => {
    let seed = 7;
    const random = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
    const { cloud, pc, phone } = await pair({ tracks: [track('A', '1', '2', '3'), track('B', '4')], schedule: { ...blank().schedule, blocks: [block('a'), block('b')] } });
    cloud.page = 3;
    const laptop = new Device(cloud, 'laptop');
    await laptop.join();
    const devices = [pc, phone, laptop];
    const pick = <T,>(list: T[]) => list[random(list.length)];
    const edits: ((d: SyncData) => Partial<SyncData>)[] = [
      (d) => ({ schedule: toggleDone(d.schedule, `2026-12-2${random(4)}`, pick(['a', 'b', 'c'])) }),
      (d) => ({ schedule: upsertBlock(d.schedule, block(pick(['a', 'b', 'c']), { start: `1${random(10)}:00` })) }),
      (d) => ({ schedule: removeBlock(d.schedule, pick(['a', 'b', 'c'])) }),
      (d) => ({ focus: { ...d.focus, '2026-12-23': (d.focus['2026-12-23'] ?? 0) + 25 } }),
      (d) => ({ tracks: random(4) ? moveItem(d.tracks, pick(d.tracks)?.id, pick([1, -1])) : [...d.tracks, track(`N${random(100)}`, 'x', 'y')] }),
      (d) => ({ tracks: random(6) ? d.tracks : d.tracks.slice(1) }),
      ...Array.from({ length: 3 }, () => (d: SyncData) => {
        const t = pick(d.tracks);
        const g = t && pick(t.topics);
        if (!g) return {};
        return {
          tracks: patchTopic(d.tracks, t.id, g.id, (x) => ({
            ...x,
            tasks: pick([
              () => insertAt(x.tasks, random(5), newTask(`t${random(1000)}`)),
              () => moveItem(x.tasks, pick(x.tasks)?.id, pick([1, -1])),
              () => x.tasks.filter((_, i) => i !== random(4)),
              () => x.tasks.map((k) => (random(2) ? k : { ...k, completed: !k.completed, completedAt: k.completed ? undefined : Date.now() })),
            ])(),
          })),
        };
      }),
    ];
    for (let round = 0; round < 400; round++) {
      const device = pick(devices);
      const roll = random(10);
      if (roll < 6) device.change(pick(edits));
      else if (roll < 7) device.restart();
      else if (roll < 8) device.online = !device.online;
      else await device.sync().catch((e: SyncError) => expect(e.kind).toBe('offline'));
    }
    for (const d of devices) d.online = true;
    for (let i = 0; i < 2; i++) for (const d of devices) await d.sync();
    same(...devices);
    expect(devices.map((d) => d.engine.state.pending)).toEqual([[], [], []]);
    expect(Object.keys(pc.engine.state.records).sort()).toEqual(cloud.alive());
    const { focus } = pc.data;
    expect(focus['2026-12-23'] % 25).toBe(0);
  });
});
