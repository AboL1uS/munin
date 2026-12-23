import { useMemo } from 'react';
import { TopicGroup } from '../types';
import { toast } from '../components/ui/Toast';
import { TopicActions } from '../components/tracks/TopicCard';
import { insertAt, moveItem, newTask, newTopic, patchTopic, patchTrack, setCompleted } from '../utils/tracks';
import { Data } from './useMuninData';

/** Все действия с темами и шагами одной ветки. Удаление можно отменить. */
export function useTrackActions({ get, update }: Data['tracks'], trackId: string) {
  return useMemo(() => {
    const find = () => get().find((t) => t.id === trackId);
    const topic = (id: string, patch: (t: TopicGroup) => TopicGroup) => void update((all) => patchTopic(all, trackId, id, patch));
    const topics = (patch: (t: TopicGroup[]) => TopicGroup[]) =>
      void update((all) => patchTrack(all, trackId, (t) => ({ ...t, topics: patch(t.topics) })));
    /** Меняет отметки разом и предлагает вернуть как было */
    const mark = (text: string, inTopic: (t: TopicGroup) => boolean, completed: boolean) => {
      const before = new Map(find()?.topics.flatMap((t) => t.tasks).map((k) => [k.id, k]));
      update((all) => setCompleted(all, trackId, (_, t) => inTopic(t), completed));
      toast(text, {
        label: 'Вернуть',
        run: () => topics((list) => list.map((t) => ({
          ...t,
          tasks: t.tasks.map((k) => {
            const old = before.get(k.id);
            return old ? { ...k, completed: old.completed, completedAt: old.completedAt } : k;
          }),
        }))),
      });
    };

    const actions: TopicActions = {
      onToggleTask: (topicId, taskId) => {
        const task = find()?.topics.find((t) => t.id === topicId)?.tasks.find((k) => k.id === taskId);
        if (task) update((all) => setCompleted(all, trackId, (k) => k.id === taskId, !task.completed));
      },
      onRenameTask: (topicId, taskId, title) =>
        topic(topicId, (t) => ({ ...t, tasks: t.tasks.map((k) => (k.id === taskId ? { ...k, title } : k)) })),
      onMoveTask: (topicId, taskId, dir) => topic(topicId, (t) => ({ ...t, tasks: moveItem(t.tasks, taskId, dir) })),
      onDeleteTask: (topicId, taskId) => {
        const tasks = find()?.topics.find((t) => t.id === topicId)?.tasks ?? [];
        const index = tasks.findIndex((k) => k.id === taskId);
        if (index < 0) return;
        topic(topicId, (t) => ({ ...t, tasks: t.tasks.filter((k) => k.id !== taskId) }));
        toast('Шаг удалён', {
          label: 'Вернуть', run: () => topic(topicId, (t) => ({ ...t, tasks: insertAt(t.tasks, index, tasks[index]) })),
        });
      },
      onAddTask: (topicId, title) => topic(topicId, (t) => ({ ...t, isCollapsed: false, tasks: [...t.tasks, newTask(title)] })),
      onSetAll: (topicId, completed) => {
        const title = find()?.topics.find((t) => t.id === topicId)?.title;
        mark(completed ? `Все шаги в «${title}» отмечены` : `Отметки в «${title}» сняты`, (t) => t.id === topicId, completed);
      },
      onRenameTopic: (topicId, title) => topic(topicId, (t) => ({ ...t, title })),
      onMoveTopic: (topicId, dir) => topics((list) => moveItem(list, topicId, dir)),
      onDeleteTopic: (topicId) => {
        const list = find()?.topics ?? [];
        const index = list.findIndex((t) => t.id === topicId);
        if (index < 0) return;
        topics((all) => all.filter((t) => t.id !== topicId));
        toast(`Тема «${list[index].title}» удалена`, { label: 'Вернуть', run: () => topics((all) => insertAt(all, index, list[index])) });
      },
      onCollapse: (topicId, isCollapsed) => topic(topicId, (t) => ({ ...t, isCollapsed })),
    };

    return {
      ...actions,
      onAddTopic: (title: string, steps: string[]) => topics((all) => [...all, newTopic(title, steps)]),
      onCollapseAll: (isCollapsed: boolean) => topics((all) => all.map((t) => ({ ...t, isCollapsed }))),
      onClearMarks: () => mark('Все отметки сняты', () => true, false),
    };
  }, [get, update, trackId]);
}
