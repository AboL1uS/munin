import { describe, expect, it } from 'vitest';
import { parseKey } from '../../src/utils/dates';
import {
  blocksFor, closePastDays, currentOrNext, dayResult, emptySchedule, freeSlot, parseSchedule, planFor, removeBlock,
  ScheduleBlock, ScheduleState, scheduleStreak, setSkipped, skippedFor, studyWeekNumber, toggleDone, upsertBlock,
} from '../../src/utils/schedule';

// Среда
const TODAY = '2026-12-23';
const today = new Date(2026, 11, 23, 16, 10);
const block = (id: string, x: Partial<ScheduleBlock> = {}): ScheduleBlock => ({
  id, title: id, category: 'self', days: [1, 2, 3, 4, 5, 6, 7], start: '16:00', duration: 45, ...x,
});
const make = (blocks: ScheduleBlock[], x: Partial<ScheduleState> = {}): ScheduleState => ({
  ...emptySchedule(), week1Monday: '2026-12-21', blocks, ...x,
});
const ids = (list: { id: string }[]) => list.map((b) => b.id);

describe('план дня', () => {
  const s = make([
    block('поздно', { start: '20:00' }),
    block('рано', { start: '08:00' }),
    block('среда1', { days: [3], week: 1 }),
    block('среда2', { days: [3], week: 2 }),
    block('разовое', { days: [], date: TODAY, start: '12:00' }),
    block('кончилось', { until: '2026-12-22' }),
    block('начнётся', { from: '2026-12-24' }),
  ]);
  it('берёт нужные дни, недели и сроки, сортирует по времени', () => {
    expect(ids(blocksFor(s, today))).toEqual(['рано', 'разовое', 'среда1', 'поздно']);
    expect(ids(blocksFor(s, parseKey('2026-12-30')))).toEqual(['рано', 'среда2', 'начнётся', 'поздно']);
  });
  it('отмена на один день не трогает остальные', () => {
    const next = setSkipped(s, TODAY, 'рано', true);
    expect(ids(blocksFor(next, today))).not.toContain('рано');
    expect(ids(skippedFor(next, today))).toEqual(['рано']);
    expect(ids(blocksFor(next, parseKey('2026-12-24')))).toContain('рано');
    expect(setSkipped(next, TODAY, 'рано', false).skipped).toEqual({});
  });
  it('номер учебной недели растёт', () => {
    const w = make([], { studyWeek: { monday: '2026-12-21', number: 14 } });
    expect(studyWeekNumber(w, today)).toBe(14);
    expect(studyWeekNumber(w, parseKey('2027-01-04'))).toBe(16);
    expect(studyWeekNumber(w, parseKey('2026-01-04'))).toBeNull();
  });
});

describe('итоги прошедших дней', () => {
  const start = make([block('java'), block('english', { start: '17:00' })], {
    done: { '2026-12-21': ['java', 'english'], '2026-12-22': ['java'] },
  });
  const closed = closePastDays(start, today);

  it('записывает план каждого прошедшего дня', () => {
    expect(Object.keys(closed.history)).toEqual(['2026-12-21', '2026-12-22']);
    expect(closePastDays(closed, today)).toBe(closed);
  });
  it('удаление и перенос дела не меняют прошлое', () => {
    const edited = upsertBlock(removeBlock(closed, 'english'), block('java', { days: [7] }));
    const day = parseKey('2026-12-21');
    expect(dayResult(edited, day, today)).toMatchObject({ done: 2, total: 2, percent: 100 });
    expect(ids(planFor(edited, day, today))).toEqual(['java', 'english']);
    expect(ids(planFor(edited, today, today))).toEqual([]);
  });
  it('часы ушли вперёд и вернулись: сегодня и будущее из истории убираются', () => {
    const wrong = closePastDays(start, parseKey('2027-01-05'));
    expect(Object.keys(closePastDays(wrong, today).history)).toEqual(['2026-12-21', '2026-12-22']);
  });
  it('разовое дело, добавленное в прошлый день, попадает в его итоги', () => {
    const next = upsertBlock(closed, block('забыл', { days: [], date: '2026-12-22', start: '10:00' }));
    expect(ids(planFor(next, parseKey('2026-12-22'), today))).toEqual(['забыл', 'java', 'english']);
    expect(ids(planFor(removeBlock(next, 'забыл'), parseKey('2026-12-22'), today))).toEqual(['java', 'english']);
  });
  it('день до начала учёта не считается', () => {
    expect(dayResult(closed, parseKey('2026-12-20'), today).tracked).toBe(false);
    expect(dayResult(closed, parseKey('2026-12-24'), today).tracked).toBe(false);
  });
});

describe('серия дней', () => {
  const run = (done: Record<string, string[]>, blocks = [block('java')]) =>
    scheduleStreak(closePastDays(make(blocks, { done }), today), today);
  it('сегодняшний невыполненный день серию не рвёт', () => {
    expect(run({ '2026-12-21': ['java'], '2026-12-22': ['java'] })).toBe(2);
  });
  it('один пропуск прощается, два подряд рвут', () => {
    expect(run({ '2026-12-20': ['java'], '2026-12-22': ['java'], [TODAY]: ['java'] })).toBe(3);
    expect(run({ '2026-12-19': ['java'], '2026-12-22': ['java'], [TODAY]: ['java'] })).toBe(2);
  });
  it('пары и режим сами по себе серию не дают', () => {
    expect(run({ [TODAY]: ['пара'] }, [block('пара', { category: 'class' })])).toBe(0);
  });
});

describe('отметки и подсказки', () => {
  const s = make([block('идёт'), block('потом', { start: '18:00' })]);
  it('повторная отметка «сделано» ничего не меняет', () => {
    const once = toggleDone(s, TODAY, 'идёт', true);
    expect(toggleDone(once, TODAY, 'идёт', true)).toBe(once);
    expect(toggleDone(once, TODAY, 'идёт').done[TODAY]).toEqual([]);
  });
  it('показывает то, что идёт сейчас, а после отметки следующее', () => {
    expect(currentOrNext(s, today)).toMatchObject({ active: true, block: { id: 'идёт' } });
    expect(currentOrNext(toggleDone(s, TODAY, 'идёт'), today)).toMatchObject({ active: false, block: { id: 'потом' } });
  });
  it('новое дело встаёт на свободное время', () => {
    expect(freeSlot(s, today, today, 25)).toBe('16:45');
    expect(freeSlot(s, today, today, 120)).toBe('18:45');
    expect(freeSlot(s, parseKey('2026-12-24'), today, 25)).toBe('09:00');
  });
});

describe('чтение графика', () => {
  it('одно испорченное дело не ломает остальные', () => {
    const issues: string[] = [];
    const s = parseSchedule({
      blocks: [block('целое'), { id: 'x', title: 'X', start: '10:00' }, null, block('время', { start: '25:00' })],
      done: { [TODAY]: ['целое', 5, 'целое'], 'не дата': ['a'] },
    }, issues);
    expect(ids(s.blocks)).toEqual(['целое']);
    expect(s.done).toEqual({ [TODAY]: ['целое'] });
    expect(issues).toHaveLength(3);
  });
  it('данные версии 5.4 читаются без потерь', () => {
    const issues: string[] = [];
    const old = {
      blocks: [block('java')], done: { '2026-12-22': ['java'] }, totals: { '2026-12-22': 3 },
      week1Monday: '2026-09-07', studyWeek: { monday: '2026-12-21', number: 14 }, notify: false,
      categories: [{ id: 'c1', label: 'Своё', color: '#ff0000' }],
    };
    const s = parseSchedule(old, issues);
    expect(issues).toEqual([]);
    expect(s).toMatchObject(old);
    // Сколько дел было в тот день, 5.4 записывала числом: оно важнее нынешнего графика
    expect(dayResult(closePastDays(s, today), parseKey('2026-12-22'), today)).toMatchObject({ done: 1, total: 3 });
  });
});
