import { describe, expect, it } from 'vitest';
import { filterTopics, insertAt, moveItem, newTopic, newTrack, nextStep, parseLines, setCompleted, trackProgress } from '../../src/utils/tracks';

const make = () => newTrack('Java', 'Java', '', [newTopic('Основы', ['Типы', 'Циклы']), newTopic('ООП', ['Классы'])]);

describe('ветки', () => {
  it('отмечает шаг, помнит когда, и находит следующий', () => {
    const track = make();
    const [step] = track.topics[0].tasks;
    const [next] = setCompleted([track], track.id, (k) => k.id === step.id, true);
    expect(next.topics[0].tasks[0]).toMatchObject({ completed: true, completedAt: expect.any(Number) });
    expect(trackProgress(next)).toMatchObject({ done: 1, total: 3, percent: 33 });
    expect(nextStep(next)?.title).toBe('Циклы');
    const [undone] = setCompleted([next], track.id, () => true, false);
    expect(undone.topics[0].tasks[0]).not.toHaveProperty('completedAt');
  });
  it('повторная отметка не сдвигает дату', () => {
    const track = make();
    const [a] = setCompleted([track], track.id, () => true, true);
    a.topics[0].tasks[0].completedAt = 5;
    const [b] = setCompleted([a], track.id, () => true, true);
    expect(b.topics[0].tasks[0].completedAt).toBe(5);
  });
  it('разбирает список, вставленный из заметок', () => {
    expect(parseLines('- Первый\n2) Второй\n\n [ ] Третий\n• Четвёртый\n  2026 год  ')).toEqual(['Первый', 'Второй', 'Третий', 'Четвёртый', '2026 год']);
  });
  it('двигает, вставляет и ищет', () => {
    const list = [{ id: 'a' }, { id: 'b' }];
    expect(moveItem(list, 'b', -1).map((x) => x.id)).toEqual(['b', 'a']);
    expect(moveItem(list, 'b', 1)).toBe(list);
    expect(insertAt([1, 2], 9, 3)).toEqual([1, 2, 3]);
    expect(filterTopics(make().topics, 'all', 'класс').map((t) => t.title)).toEqual(['ООП']);
    expect(filterTopics(make().topics, 'completed', '')).toEqual([]);
  });
});
