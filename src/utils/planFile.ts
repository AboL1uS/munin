import { LearningTrack, TaskItem, TopicGroup } from '../types';
import { CustomCategory, ScheduleBlock, ScheduleState } from './schedule';

/**
 * Файл плана для Claude: «Документы/Munin/plan.json».
 * Munin записывает туда ветки и дела графика при каждом изменении и сам подхватывает правки,
 * которые в файле сделал кто-то другой (например, Claude через доступ к папке).
 * Отметки «сделано» в графике в файл не попадают, они остаются только в Munin.
 */

const ABOUT = [
  'План Munin: ветки обучения и дела графика. Файл можно править, пока Munin открыт или закрыт: изменения подхватятся за пару секунд (или при следующем запуске), а перед этим Munin сам сохранит копию данных.',
  'tracks — ветки. Ветка: title, category, description, topics. Тема: title, tasks. Шаг: title, completed (true/false). Шаг можно записать просто строкой.',
  'schedule — дела графика. Дело: title, category (java, self, english, gym, review, routine или id своего типа из categories), days (1 = Пн … 7 = Вс) или date (ГГГГ-ММ-ДД) для разового, start (ЧЧ:ММ), duration (минуты), по желанию week (1 или 2), notes, trackId (id ветки, из которой брать шаг), alarm (true = звонит).',
  'id и createdAt у новых записей можно не писать, Munin добавит их сам. У существующих id не меняй: по ним хранятся отметки.',
  'Что удалишь из файла, пропадёт и в Munin.',
];

export interface PlanData {
  tracks: LearningTrack[];
  blocks: ScheduleBlock[];
  categories: CustomCategory[];
}

export const serializePlan = (tracks: LearningTrack[], schedule: Pick<ScheduleState, 'blocks' | 'categories'>) =>
  JSON.stringify({ about: ABOUT, tracks, schedule: schedule.blocks, categories: schedule.categories ?? [] }, null, 2);

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const str = (v: unknown, fallback: string) => (typeof v === 'string' ? v : fallback);
const num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const isTime = (v: unknown): v is string => typeof v === 'string' && /^\d{2}:\d{2}$/.test(v);
const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

let counter = 0;
const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(counter++).toString(36)}`;

function parseTracks(list: unknown[]): LearningTrack[] | null {
  const now = Date.now();
  const tracks: LearningTrack[] = [];
  for (const t of list) {
    if (!isObj(t) || typeof t.title !== 'string' || !Array.isArray(t.topics)) return null;
    const topics: TopicGroup[] = [];
    for (const g of t.topics) {
      if (!isObj(g) || typeof g.title !== 'string' || !Array.isArray(g.tasks)) return null;
      const tasks: TaskItem[] = [];
      for (const k of g.tasks) {
        const title = typeof k === 'string' ? k : isObj(k) && typeof k.title === 'string' ? k.title : null;
        if (title === null) return null;
        const o = isObj(k) ? k : {};
        tasks.push({ id: str(o.id, newId('task')), title, completed: o.completed === true, createdAt: num(o.createdAt, now) });
      }
      topics.push({ id: str(g.id, newId('topic')), title: g.title, tasks, ...(g.isCollapsed === true ? { isCollapsed: true } : {}) });
    }
    tracks.push({
      id: str(t.id, newId('track')),
      title: t.title,
      category: str(t.category, 'Другое'),
      description: str(t.description, ''),
      topics,
      createdAt: num(t.createdAt, now),
      updatedAt: num(t.updatedAt, now),
    });
  }
  return tracks;
}

function parseBlocks(list: unknown[]): ScheduleBlock[] | null {
  const blocks: ScheduleBlock[] = [];
  for (const b of list) {
    if (!isObj(b) || typeof b.title !== 'string' || !isTime(b.start)) return null;
    const days = Array.isArray(b.days) ? b.days.filter((d): d is number => Number.isInteger(d) && d >= 1 && d <= 7) : [];
    if (!days.length && !isDate(b.date)) return null;
    blocks.push({
      id: str(b.id, newId('block')),
      title: b.title,
      category: str(b.category, 'review'),
      days,
      start: b.start,
      duration: Math.max(5, Math.round(num(b.duration, 30))),
      ...(isDate(b.date) ? { date: b.date } : {}),
      ...(b.week === 1 || b.week === 2 ? { week: b.week } : {}),
      ...(isDate(b.from) ? { from: b.from } : {}),
      ...(isDate(b.until) ? { until: b.until } : {}),
      ...(typeof b.notes === 'string' && b.notes ? { notes: b.notes } : {}),
      ...(typeof b.trackId === 'string' ? { trackId: b.trackId } : {}),
      ...(typeof b.alarm === 'boolean' ? { alarm: b.alarm } : {}),
    });
  }
  return blocks;
}

/** Разбирает файл и дописывает недостающие поля. null, если файл не похож на план Munin. */
export function parsePlanFile(json: string, current: PlanData): PlanData | null {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return null;
  }
  if (!isObj(data)) return null;
  // Чего нет в файле, то остаётся как было
  const tracks = Array.isArray(data.tracks) ? parseTracks(data.tracks) : current.tracks;
  const blocks = Array.isArray(data.schedule) ? parseBlocks(data.schedule) : current.blocks;
  if (!tracks || !blocks) return null;
  const categories = Array.isArray(data.categories)
    ? data.categories.filter(
        (c): c is CustomCategory => isObj(c) && typeof c.id === 'string' && typeof c.label === 'string' && typeof c.color === 'string'
      )
    : current.categories;
  return { tracks, blocks, categories };
}
