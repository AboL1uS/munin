import { DayCounts, LearningTrack, UserProfile } from '../types';
import { isDateKey } from '../utils/dates';
import { isObj, parseDayCounts, parseProfile, parseTracks } from '../utils/parse';
import { parseSchedule, ScheduleState } from '../utils/schedule';

/**
 * Данные Munin в виде отдельных записей: ветка, шаг, галочка, дело, день истории.
 * Благодаря этому правки с двух устройств складываются: на телефоне отметили шаг,
 * на ноутбуке переименовали тему, и ни одна правка не затёрла другую.
 *
 * Общие для устройств: график, ветки, профиль, минуты фокуса.
 * Свои у каждого: вид, обои, звук будильника, напоминания, свёрнутые темы.
 */
export interface SyncData {
  profile: UserProfile;
  tracks: LearningTrack[];
  schedule: ScheduleState;
  focus: DayCounts;
}

export interface SyncRecord {
  /** null = удалено */
  value: unknown;
  /** Когда поменяли, мс */
  time: number;
}
export type Records = Record<string, SyncRecord>;

const byKey = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** JSON, в котором порядок полей не важен: одинаковые значения дают одинаковый текст */
export const canonical = (value: unknown) =>
  JSON.stringify(value, (_, v: unknown) =>
    isObj(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => byKey(a, b))) : v
  );

/** 'done/2026-12-23/wake' → ['done', '2026-12-23', 'wake']: в id тоже может быть косая черта */
function splitKey(key: string): [type: string, first: string, second: string] {
  const [type, first = ''] = key.split('/', 2);
  return [type, first, key.slice(type.length + first.length + 2)];
}
const idOf = (key: string) => key.slice(key.indexOf('/') + 1);

/** В какой части данных лежит запись */
export function partOf(key: string): keyof SyncData {
  const [type] = splitKey(key);
  if (['track', 'topic', 'task', 'mark'].includes(type)) return 'tracks';
  if (type === 'profile' || type === 'avatar') return 'profile';
  return type === 'focus' ? 'focus' : 'schedule';
}

const orderOf = (record: SyncRecord | undefined): number | undefined =>
  isObj(record?.value) && typeof record.value.order === 'number' ? record.value.order : undefined;

/**
 * Номера для сортировки. У тех, кто остался на месте, номер прежний, а передвинутым и новым
 * достаётся число между соседями. Поэтому перестановка меняет одну запись, а не весь список.
 */
export function placeOrders(keys: string[], base: Records): number[] {
  const known = keys.map((key) => orderOf(base[key]));
  const before = (i: number, j: number) => known[i]! < known[j]! || (known[i] === known[j] && keys[i] < keys[j]);

  // Самая длинная цепочка, где порядок не нарушен: её не трогаем
  const length = keys.map(() => 0);
  const previous = keys.map(() => -1);
  let end = -1;
  known.forEach((order, i) => {
    if (order === undefined) return;
    length[i] = 1;
    // Чаще всего порядок не менялся, поэтому начинаем с ближайшего соседа
    for (let j = i - 1; j >= 0 && length[i] <= j + 1; j--) {
      if (length[j] >= length[i] && before(j, i)) {
        length[i] = length[j] + 1;
        previous[i] = j;
      }
    }
    if (end < 0 || length[i] > length[end]) end = i;
  });
  const kept = new Set<number>();
  for (let i = end; i >= 0; i = previous[i]) kept.add(i);

  const result: number[] = [];
  for (let i = 0; i < keys.length; i++) {
    if (kept.has(i)) {
      result.push(known[i]!);
      continue;
    }
    let next = i;
    while (next < keys.length && !kept.has(next)) next++;
    const from = result[i - 1];
    const to = known[next];
    const step = from === undefined || next === keys.length ? 1 : (to! - from) / (next - i + 1);
    // Между соседями больше нет места: нумеруем список заново
    if (step < 1e-6) return keys.map((_, n) => n + 1);
    const start = from ?? (next === keys.length ? 0 : to! - (next - i + 1));
    result.push(start + step);
  }
  return result;
}

/** Минуты фокуса за день на всех устройствах, кроме этого */
function focusElsewhere(base: Records, device: string): Map<string, number> {
  const sum = new Map<string, number>();
  for (const [key, { value }] of Object.entries(base)) {
    const [type, date, from] = splitKey(key);
    if (type === 'focus' && from !== device && typeof value === 'number') sum.set(date, (sum.get(date) ?? 0) + value);
  }
  return sum;
}

/** Данные → записи. base: прошлые записи, из них берём номера для сортировки и чужие минуты. */
export function flatten(data: SyncData, base: Records, device: string): Map<string, string> {
  const out = new Map<string, string>();
  const put = (key: string, value: unknown) => void out.set(key, canonical(value));

  const { name, role, joinedAt, avatar } = data.profile;
  put('profile', { name, role, joinedAt });
  if (avatar) put('avatar', avatar);

  // Сначала ветка, потом темы, потом шаги: на другом устройстве не окажется шага без темы
  const trackOrders = placeOrders(data.tracks.map((t) => `track/${t.id}`), base);
  data.tracks.forEach((track, i) => {
    put(`track/${track.id}`, {
      title: track.title, category: track.category, description: track.description, createdAt: track.createdAt, order: trackOrders[i],
    });
    const topicOrders = placeOrders(track.topics.map((t) => `topic/${t.id}`), base);
    track.topics.forEach((topic, j) => {
      put(`topic/${topic.id}`, { track: track.id, title: topic.title, order: topicOrders[j] });
      const taskOrders = placeOrders(topic.tasks.map((t) => `task/${t.id}`), base);
      topic.tasks.forEach((task, k) => {
        put(`task/${task.id}`, { topic: topic.id, title: task.title, createdAt: task.createdAt, order: taskOrders[k] });
        if (task.completed) put(`mark/${task.id}`, task.completedAt ?? 0);
      });
    });
  });

  const { schedule: s } = data;
  put('settings', { week1Monday: s.week1Monday, studyWeek: s.studyWeek ?? null });
  for (const { id, ...block } of s.blocks) put(`block/${id}`, block);
  for (const { id, label, color } of s.categories ?? []) put(`category/${id}`, { label, color });
  for (const [date, ids] of Object.entries(s.done)) for (const id of ids) put(`done/${date}/${id}`, 1);
  for (const [date, ids] of Object.entries(s.skipped)) for (const id of ids) put(`skip/${date}/${id}`, 1);
  for (const [date, items] of Object.entries(s.history)) put(`history/${date}`, items);
  for (const [date, total] of Object.entries(s.totals ?? {})) put(`total/${date}`, total);

  // Минуты складываются, поэтому каждое устройство хранит только свою часть
  const elsewhere = focusElsewhere(base, device);
  for (const date of new Set([...Object.keys(data.focus), ...elsewhere.keys()])) {
    const own = (data.focus[date] ?? 0) - (elsewhere.get(date) ?? 0);
    if (own) put(`focus/${date}/${device}`, own);
  }
  return out;
}

/** Прежний порядок остаётся, новое добавляется в конец */
function keepOrder<T extends { id: string }>(items: T[], before: { id: string }[]): T[] {
  const place = new Map(before.map((b, i) => [b.id, i]));
  return items.sort((a, b) => (place.get(a.id) ?? Infinity) - (place.get(b.id) ?? Infinity) || byKey(a.id, b.id));
}

/** Записи → данные. Чего в записях нет (вид списка, напоминания), то берём из local. */
export function assemble(records: Records, local: SyncData): SyncData {
  type Raw = Record<string, unknown> & { id: string };
  const lists: Record<string, Raw[]> = { track: [], topic: [], task: [], block: [], category: [] };
  const dayLists: Record<string, Record<string, string[]>> = { done: {}, skip: {} };
  const days: Record<string, Record<string, unknown>> = { history: {}, total: {} };
  const marks = new Map<string, unknown>();
  const focus: DayCounts = {};

  for (const key of Object.keys(records).sort(byKey)) {
    const { value } = records[key];
    if (value === null) continue;
    const [type, first, second] = splitKey(key);
    if ((type in dayLists || type in days || type === 'focus') && !isDateKey(first)) continue;
    if (type in lists) {
      if (isObj(value)) lists[type].push({ ...value, id: idOf(key) });
    } else if (type in dayLists) (dayLists[type][first] ??= []).push(second);
    else if (type in days) days[type][first] = value;
    else if (type === 'mark') marks.set(idOf(key), value);
    else if (type === 'focus' && typeof value === 'number') focus[first] = (focus[first] ?? 0) + value;
  }

  const place = (r: Raw) => (typeof r.order === 'number' ? r.order : 0);
  const group = (list: Raw[], parent: string) => {
    const groups = new Map<unknown, Raw[]>();
    for (const item of list.sort((a, b) => place(a) - place(b) || byKey(a.id, b.id))) {
      const siblings = groups.get(item[parent]);
      if (siblings) siblings.push(item);
      else groups.set(item[parent], [item]);
    }
    return groups;
  };
  const collapsed = new Set(local.tracks.flatMap((t) => t.topics.filter((g) => g.isCollapsed).map((g) => g.id)));
  const updated = new Map(local.tracks.map((t) => [t.id, t.updatedAt]));
  const topics = group(lists.topic, 'track');
  const tasks = group(lists.task, 'topic');
  const tracks = (group(lists.track, '').get(undefined) ?? []).map((track) => ({
    ...track,
    updatedAt: updated.get(track.id),
    topics: (topics.get(track.id) ?? []).map((topic) => ({
      ...topic,
      isCollapsed: collapsed.has(topic.id),
      tasks: (tasks.get(topic.id) ?? []).map((task) => ({
        ...task, completed: marks.has(task.id), completedAt: marks.get(task.id) || undefined,
      })),
    })),
  }));

  const settings = isObj(records.settings?.value) ? records.settings.value : local.schedule;
  const profile = records.profile?.value;
  return {
    tracks: parseTracks(tracks, []),
    schedule: parseSchedule({
      blocks: keepOrder(lists.block, local.schedule.blocks),
      categories: keepOrder(lists.category, local.schedule.categories ?? []),
      done: dayLists.done,
      skipped: dayLists.skip,
      history: days.history,
      totals: days.total,
      week1Monday: settings.week1Monday,
      studyWeek: settings.studyWeek,
      notify: local.schedule.notify,
    }, []),
    focus: parseDayCounts(focus),
    profile: isObj(profile) ? parseProfile({ ...profile, avatar: records.avatar?.value }) : local.profile,
  };
}
