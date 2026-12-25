import { FilterType, LearningTrack, TaskItem, TopicGroup } from '../types';
import { newId } from './ids';

/** Правки веток без побочных эффектов: на входе и на выходе список веток */

export interface Progress {
  done: number;
  total: number;
  percent: number;
}

const progressOf = (tasks: TaskItem[]): Progress => {
  const done = tasks.filter((t) => t.completed).length;
  return { done, total: tasks.length, percent: tasks.length ? Math.round((done / tasks.length) * 100) : 0 };
};

export const topicProgress = (topic: TopicGroup) => progressOf(topic.tasks);
export const trackProgress = (track: LearningTrack) => progressOf(track.topics.flatMap((t) => t.tasks));
export const totalProgress = (tracks: LearningTrack[]) =>
  progressOf(tracks.flatMap((t) => t.topics.flatMap((g) => g.tasks)));

export const isComplete = (p: Progress) => p.total > 0 && p.done === p.total;

/** Первый непройденный шаг ветки */
export const nextStep = (track: LearningTrack): TaskItem | undefined =>
  track.topics.flatMap((t) => t.tasks).find((t) => !t.completed);

export const newTask = (title: string): TaskItem => ({
  id: newId('task'), title, completed: false, createdAt: Date.now(),
});
export const newTopic = (title: string, taskTitles: string[] = []): TopicGroup => ({
  id: newId('topic'), title, tasks: taskTitles.map(newTask),
});
export const newTrack = (title: string, category: string, description: string, topics: TopicGroup[]): LearningTrack => ({
  id: newId('track'), title, category, description, topics, createdAt: Date.now(), updatedAt: Date.now(),
});

/** Текст из поля «каждый шаг с новой строки»: убираем маркеры списка и нумерацию */
export const parseLines = (text: string) =>
  text
    .split('\n')
    .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)]|\[[ xXхХ]?\])\s+/, '').trim())
    .filter(Boolean);

export function patchTrack(tracks: LearningTrack[], id: string, patch: (t: LearningTrack) => LearningTrack) {
  return tracks.map((t) => (t.id === id ? { ...patch(t), updatedAt: Date.now() } : t));
}

export const patchTopic = (
  tracks: LearningTrack[], trackId: string, topicId: string, patch: (t: TopicGroup) => TopicGroup
) => patchTrack(tracks, trackId, (t) => ({ ...t, topics: t.topics.map((g) => (g.id === topicId ? patch(g) : g)) }));

const withCompleted = (task: TaskItem, completed: boolean): TaskItem => {
  if (task.completed === completed) return task;
  const { completedAt: _old, ...rest } = task;
  return completed ? { ...rest, completed, completedAt: Date.now() } : { ...rest, completed };
};

/** Отмечает подходящие шаги ветки пройденными или снимает отметки */
export const setCompleted = (
  tracks: LearningTrack[], trackId: string, match: (task: TaskItem, topic: TopicGroup) => boolean, completed: boolean
) =>
  patchTrack(tracks, trackId, (t) => ({
    ...t,
    topics: t.topics.map((g) => ({ ...g, tasks: g.tasks.map((k) => (match(k, g) ? withCompleted(k, completed) : k)) })),
  }));

export const insertAt = <T>(list: T[], index: number, item: T) => {
  const at = Math.min(Math.max(index, 0), list.length);
  return [...list.slice(0, at), item, ...list.slice(at)];
};

/** Меняет элемент местами с соседом: dir -1 выше, 1 ниже */
export function moveItem<T extends { id: string }>(list: T[], id: string, dir: -1 | 1): T[] {
  const from = list.findIndex((x) => x.id === id);
  const to = from + dir;
  if (from < 0 || to < 0 || to >= list.length) return list;
  const next = [...list];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

export function filterTopics(topics: TopicGroup[], filter: FilterType, search: string): TopicGroup[] {
  const q = search.trim().toLowerCase();
  return topics.filter((topic) => {
    const done = isComplete(topicProgress(topic));
    if (filter === 'completed' && !done) return false;
    if (filter === 'in_progress' && done) return false;
    return !q || topic.title.toLowerCase().includes(q) || topic.tasks.some((t) => t.title.toLowerCase().includes(q));
  });
}
