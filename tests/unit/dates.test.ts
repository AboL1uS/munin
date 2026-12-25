import { describe, expect, it } from 'vitest';
import { addDaysToKey, count, formatMinutes, isDateKey, isTime, isoDay, mondayOf, formatDateKey, parseKey, toMinutes, toTime } from '../../src/utils/dates';

describe('даты', () => {
  it('переходит через месяц, год и високосный день', () => {
    expect(addDaysToKey('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDaysToKey('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDaysToKey('2026-03-01', -1)).toBe('2026-02-28');
  });
  it('неделя начинается с понедельника', () => {
    const sunday = parseKey('2026-12-27');
    expect(isoDay(sunday)).toBe(7);
    expect(formatDateKey(mondayOf(sunday))).toBe('2026-12-21');
  });
  it('отличает настоящую дату и время от похожих', () => {
    expect(isDateKey('2026-02-31')).toBe(false);
    expect(isDateKey('2026-02-28')).toBe(true);
    expect(isTime('24:00')).toBe(false);
    expect(isTime('9:00')).toBe(false);
    expect(isTime('09:05')).toBe(true);
  });
  it('переводит время в минуты и обратно, в том числе за полночь', () => {
    expect(toMinutes('16:45')).toBe(1005);
    expect(toTime(1005)).toBe('16:45');
    expect(toTime(24 * 60 + 15)).toBe('00:15');
  });
  it('склоняет слова', () => {
    const n = (x: number) => count(x, 'шаг', 'шага', 'шагов');
    expect([1, 2, 5, 11, 14, 21, 22, 25, 101, 111, 0].map(n)).toEqual([
      '1 шаг', '2 шага', '5 шагов', '11 шагов', '14 шагов', '21 шаг', '22 шага', '25 шагов', '101 шаг', '111 шагов', '0 шагов',
    ]);
  });
  it('пишет длительность словами', () => {
    expect([0, 45, 60, 95].map(formatMinutes)).toEqual(['0 мин', '45 мин', '1 ч', '1 ч 35 мин']);
  });
});
