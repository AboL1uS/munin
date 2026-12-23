import { describe, expect, it } from 'vitest';
import { adjustTimer, finishTimer, focusedMinutes, formatClock, idleTimer, isIdle, parseTimer, pauseTimer, secondsLeft, startTimer } from '../../src/utils/timer';

const MIN = 60_000;

describe('таймер', () => {
  it('сон и свёрнутое окно отсчёт не сбивают', () => {
    const t = startTimer(idleTimer(), 0);
    expect(secondsLeft(t, 10 * MIN)).toBe(15 * 60);
    expect(secondsLeft(t, 90 * MIN)).toBe(0);
  });
  it('пауза сохраняет остаток', () => {
    const paused = pauseTimer(startTimer(idleTimer(), 0), 10 * MIN);
    expect(secondsLeft(paused, 99 * MIN)).toBe(15 * 60);
    expect(secondsLeft(startTimer(paused, 100 * MIN), 101 * MIN)).toBe(14 * 60);
    expect(isIdle(paused)).toBe(false);
  });
  it('прибавляет и убавляет в пределах', () => {
    const t = startTimer(idleTimer(), 0);
    const more = adjustTimer(t, 300, 0);
    expect([more.duration, secondsLeft(more, 0)]).toEqual([1800, 1800]);
    expect(secondsLeft(adjustTimer(t, -9999, 0), 0)).toBe(60);
    expect(secondsLeft(adjustTimer(t, 99999, 0), 0)).toBe(3 * 3600);
  });
  it('считает минуты фокуса, перерыв не считает', () => {
    expect(focusedMinutes(startTimer(idleTimer(), 0), 12.5 * MIN)).toBe(12);
    expect(focusedMinutes(startTimer(idleTimer('short_break'), 0), 4 * MIN)).toBe(0);
    expect(focusedMinutes(finishTimer(startTimer(idleTimer(), 0)), 30 * MIN)).toBe(0);
  });
  it('переживает мусор в хранилище', () => {
    expect(parseTimer({ mode: 'сон', duration: -4, left: 'x', endsAt: '1', target: { id: 1 } })).toEqual(idleTimer());
    const t = startTimer(idleTimer('focus', { dateKey: '2026-12-23', id: 'b', title: 'Б' }), 5);
    expect(parseTimer(JSON.parse(JSON.stringify(t)))).toEqual(t);
  });
  it('пишет время', () => {
    expect([formatClock(1500), formatClock(61), formatClock(5)]).toEqual(['25:00', '1:01', '0:05']);
  });
});
