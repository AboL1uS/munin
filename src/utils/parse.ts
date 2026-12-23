import { DayCounts, LearningTrack, TaskItem, TopicGroup, UserProfile } from '../types';
import { isDateKey, isTime } from './dates';
import { newId } from './ids';
import type { CustomCategory, PlannedItem, ScheduleBlock } from './schedule';

/**
 * Разбор данных, которым нельзя верить на слово: localStorage, файл копии, plan.json, сервер.
 * Недостающее дописываем, непонятное пропускаем и записываем причину в issues.
 * Кто вызывает, тот и решает: взять исправленное (запуск) или отказаться целиком (plan.json).
 */

export const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, fallback: string) => (typeof v === 'string' ? v : fallback);
const num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

/** Возвращает id, который ещё не встречался: повтор ломает отметки и списки */
const uniqueId = (raw: unknown, prefix: string, seen: Set<string>, where: string, issues: string[]) => {
  let id = typeof raw === 'string' && raw ? raw : newId(prefix);
  if (seen.has(id)) {
    issues.push(`${where}: id «${id}» уже занят`);
    id = newId(prefix);
  }
  seen.add(id);
  return id;
};

function asList(raw: unknown, where: string, issues: string[]): unknown[] {
  if (Array.isArray(raw)) return raw;
  issues.push(`${where}: нужен список`);
  return [];
}

export function parseTracks(raw: unknown, issues: string[]): LearningTrack[] {
  const now = Date.now();
  const trackIds = new Set<string>();
  const topicIds = new Set<string>();
  const taskIds = new Set<string>();

  const parseTask = (k: unknown, where: string): TaskItem[] => {
    const o = isObj(k) ? k : {};
    const title = typeof k === 'string' ? k : o.title;
    if (typeof title !== 'string') {
      issues.push(`${where}: нет title`);
      return [];
    }
    const completed = o.completed === true;
    return [{
      id: uniqueId(o.id, 'task', taskIds, where, issues),
      title,
      completed,
      createdAt: num(o.createdAt, now),
      ...(completed && typeof o.completedAt === 'number' ? { completedAt: o.completedAt } : {}),
    }];
  };

  const parseTopic = (g: unknown, where: string): TopicGroup[] => {
    if (!isObj(g) || typeof g.title !== 'string') {
      issues.push(`${where}: нет title`);
      return [];
    }
    return [{
      id: uniqueId(g.id, 'topic', topicIds, where, issues),
      title: g.title,
      tasks: asList(g.tasks, `${where}.tasks`, issues).flatMap((k, i) => parseTask(k, `${where}.tasks[${i}]`)),
      ...(g.isCollapsed === true ? { isCollapsed: true } : {}),
    }];
  };

  return asList(raw, 'tracks', issues).flatMap((t, i): LearningTrack[] => {
    const where = `tracks[${i}]`;
    if (!isObj(t) || typeof t.title !== 'string') {
      issues.push(`${where}: нет title`);
      return [];
    }
    return [{
      id: uniqueId(t.id, 'track', trackIds, where, issues),
      title: t.title,
      category: str(t.category, 'Другое'),
      description: str(t.description, ''),
      topics: asList(t.topics, `${where}.topics`, issues).flatMap((g, j) => parseTopic(g, `${where}.topics[${j}]`)),
      createdAt: num(t.createdAt, now),
      updatedAt: num(t.updatedAt, num(t.createdAt, now)),
    }];
  });
}

export function parseBlocks(raw: unknown, issues: string[]): ScheduleBlock[] {
  const ids = new Set<string>();
  return asList(raw, 'schedule', issues).flatMap((b, i): ScheduleBlock[] => {
    const where = `schedule[${i}]`;
    if (!isObj(b) || typeof b.title !== 'string') {
      issues.push(`${where}: нет title`);
      return [];
    }
    if (!isTime(b.start)) {
      issues.push(`${where} «${b.title}»: start должен быть в виде ЧЧ:ММ`);
      return [];
    }
    const days = Array.isArray(b.days)
      ? [...new Set(b.days.filter((d): d is number => Number.isInteger(d) && d >= 1 && d <= 7))].sort()
      : [];
    const date = isDateKey(b.date) ? b.date : undefined;
    if (!days.length && !date) {
      issues.push(`${where} «${b.title}»: нужны days (1–7) или date (ГГГГ-ММ-ДД)`);
      return [];
    }
    return [{
      id: uniqueId(b.id, 'block', ids, where, issues),
      title: b.title,
      category: str(b.category, 'review'),
      days,
      start: b.start,
      duration: Math.min(24 * 60, Math.max(5, Math.round(num(b.duration, 30)))),
      ...(date ? { date } : {}),
      ...(b.week === 1 || b.week === 2 ? { week: b.week } : {}),
      ...(isDateKey(b.from) ? { from: b.from } : {}),
      ...(isDateKey(b.until) ? { until: b.until } : {}),
      ...(typeof b.notes === 'string' && b.notes ? { notes: b.notes } : {}),
      ...(typeof b.trackId === 'string' ? { trackId: b.trackId } : {}),
      ...(typeof b.alarm === 'boolean' ? { alarm: b.alarm } : {}),
    }];
  });
}

export const parseCategories = (raw: unknown): CustomCategory[] =>
  Array.isArray(raw)
    ? raw.flatMap((c) =>
        isObj(c) && typeof c.id === 'string' && typeof c.label === 'string' && typeof c.color === 'string'
          ? [{ id: c.id, label: c.label, color: c.color }]
          : []
      )
    : [];

/** { '2026-12-23': ['id', …] } */
export function parseDayLists(raw: unknown): Record<string, string[]> {
  if (!isObj(raw)) return {};
  return Object.fromEntries(
    Object.entries(raw).flatMap(([key, list]) =>
      isDateKey(key) && Array.isArray(list)
        ? [[key, [...new Set(list.filter((id): id is string => typeof id === 'string'))]]]
        : []
    )
  );
}

/** { '2026-12-23': 5 } */
export function parseDayCounts(raw: unknown): DayCounts {
  if (!isObj(raw)) return {};
  return Object.fromEntries(
    Object.entries(raw).filter(
      (e): e is [string, number] => isDateKey(e[0]) && typeof e[1] === 'number' && Number.isFinite(e[1]) && e[1] >= 0
    )
  );
}

export function parseHistory(raw: unknown): Record<string, PlannedItem[]> {
  if (!isObj(raw)) return {};
  return Object.fromEntries(
    Object.entries(raw).flatMap(([key, list]) =>
      isDateKey(key) && Array.isArray(list)
        ? [[key, list.flatMap((b): PlannedItem[] =>
            isObj(b) && typeof b.id === 'string' && typeof b.title === 'string' && isTime(b.start)
              ? [{ id: b.id, title: b.title, category: str(b.category, 'review'), start: b.start, duration: num(b.duration, 30) }]
              : []
          )]]
        : []
    )
  );
}

export const DEFAULT_PROFILE = { name: 'Студент', role: '', avatar: null };

export function parseProfile(raw: unknown): UserProfile {
  const o = isObj(raw) ? raw : {};
  return {
    name: str(o.name, '') || DEFAULT_PROFILE.name,
    role: str(o.role, DEFAULT_PROFILE.role),
    // Только картинка внутри файла: адрес из чужой копии не загружаем
    avatar: typeof o.avatar === 'string' && o.avatar.startsWith('data:image/') ? o.avatar : null,
    joinedAt: num(o.joinedAt, Date.now()),
  };
}
