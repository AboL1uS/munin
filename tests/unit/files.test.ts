import { describe, expect, it } from 'vitest';
import { exampleSchedule } from '../../src/utils/schedule';
import { createStarterTracks } from '../../src/data/starterTracks';
import { parseAlarm } from '../../src/utils/alarm';
import { MuninData, parseBackup, serializeBackup } from '../../src/utils/backup';
import { parsePlanFile, PlanData, samePlan, serializePlan } from '../../src/utils/planFile';
import { parseProfile } from '../../src/utils/parse';
import { parseWallpaper } from '../../src/utils/wallpaper';

const schedule = exampleSchedule();
const current: PlanData = { tracks: createStarterTracks(), blocks: schedule.blocks, categories: [] };
const ok = (r: PlanData | { error: string }) => {
  if ('error' in r) throw new Error(r.error);
  return r;
};

describe('plan.json', () => {
  it('записали и прочитали: ничего не изменилось', () => {
    const json = serializePlan(current.tracks, current);
    const next = ok(parsePlanFile(`\uFEFF${json}`, current));
    expect(samePlan(next, current)).toBe(true);
    expect(samePlan({ ...next, tracks: next.tracks.slice(1) }, current)).toBe(false);
  });
  it('дописывает id, а шаг можно дать строкой', () => {
    const next = ok(parsePlanFile(JSON.stringify({ tracks: [{ title: 'Go', topics: [{ title: 'Старт', tasks: ['Установить'] }] }] }), current));
    expect(next.tracks[0]).toMatchObject({ title: 'Go', id: expect.any(String), topics: [{ tasks: [{ title: 'Установить', completed: false }] }] });
    // Чего нет в файле, то остаётся
    expect(next.blocks).toBe(current.blocks);
  });
  it.each([
    ['не JSON', '{'],
    ['не объект', '[]'],
    ['дело без дней', '{"schedule":[{"title":"X","start":"10:00"}]}'],
    ['время не то', '{"schedule":[{"title":"X","start":"10","days":[1]}]}'],
    ['тема без шагов', '{"tracks":[{"title":"A","topics":[{"title":"B"}]}]}'],
    ['повтор id', '{"tracks":[{"id":"a","title":"A","topics":[]},{"id":"a","title":"B","topics":[]}]}'],
  ])('ошибку объясняет и ничего не меняет: %s', (_name, json) => {
    expect(parsePlanFile(json, current)).toEqual({ error: expect.any(String) });
  });
});

describe('копия данных', () => {
  const data: MuninData = {
    theme: 'navy', wallpaper: parseWallpaper({ source: 'template', templateId: 'rain' }), focus: { '2026-12-23': 25 },
    profile: parseProfile({ name: 'Али', joinedAt: 1 }), tracks: current.tracks,
    schedule: { ...schedule, done: { '2026-12-23': ['ex-gym'] } }, alarm: parseAlarm({ volume: 60 }),
  };
  it('возвращает всё, что сохранили', () => {
    const back = parseBackup(serializeBackup(data));
    expect(back).toMatchObject({ issues: [], data });
  });
  it('чужой файл не принимает', () => {
    expect(parseBackup('<html>')).toHaveProperty('error');
    expect(parseBackup('{"name":"x"}')).toHaveProperty('error');
  });
  it('старая копия без графика не выдумывает пустой график', () => {
    const back = parseBackup(JSON.stringify({ appName: 'Munin', tracks: current.tracks }));
    expect(back).toMatchObject({ issues: [] });
    expect('data' in back && back.data).not.toHaveProperty('schedule');
  });
  it('испорченная часть не мешает восстановить остальное', () => {
    const raw = JSON.parse(serializeBackup(data));
    raw.schedule.blocks.push({ title: 'Без времени' });
    const back = parseBackup(JSON.stringify(raw));
    expect('data' in back && back.data.schedule?.blocks).toHaveLength(schedule.blocks.length);
    expect('issues' in back && back.issues).toHaveLength(1);
  });
  it('фото из копии только встроенное: чужой адрес не загружаем', () => {
    expect(parseProfile({ avatar: 'https://example.com/a.png' }).avatar).toBeNull();
    expect(parseProfile({ avatar: 'data:image/jpeg;base64,AA' }).avatar).not.toBeNull();
  });
});
