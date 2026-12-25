import { LearningTrack } from '../types';
import { isObj, parseBlocks, parseCategories, parseTracks } from './parse';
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
  'Если в файле ошибка, Munin ничего не изменит, покажет, где она, и сохранит твой вариант рядом как plan-oshibka.json.',
];

export interface PlanData {
  tracks: LearningTrack[];
  blocks: ScheduleBlock[];
  categories: CustomCategory[];
}

export const serializePlan = (tracks: LearningTrack[], schedule: Pick<ScheduleState, 'blocks' | 'categories'>) =>
  JSON.stringify({ about: ABOUT, tracks, schedule: schedule.blocks, categories: schedule.categories ?? [] }, null, 2);

/** Одинаковы ли планы по сути: порядок полей и необязательные поля не важны */
export const samePlan = (a: PlanData, b: PlanData) => {
  const normal = (p: PlanData) => JSON.stringify([parseTracks(p.tracks, []), parseBlocks(p.blocks, []), parseCategories(p.categories)]);
  return normal(a) === normal(b);
};

/** Разбирает файл и дописывает недостающие поля. Если в нём ошибка, говорит, где она. */
export function parsePlanFile(json: string, current: PlanData): PlanData | { error: string } {
  let data: unknown;
  try {
    // Блокнот Windows может добавить в начало файла невидимый знак BOM
    data = JSON.parse(json.replace(/^\uFEFF/, ''));
  } catch (e) {
    return { error: `это не JSON (${e instanceof Error ? e.message : 'не читается'})` };
  }
  if (!isObj(data)) return { error: 'внутри должен быть объект с tracks и schedule' };
  const issues: string[] = [];
  // Чего нет в файле, то остаётся как было
  const tracks = data.tracks === undefined ? current.tracks : parseTracks(data.tracks, issues);
  const blocks = data.schedule === undefined ? current.blocks : parseBlocks(data.schedule, issues);
  if (issues.length) return { error: issues.slice(0, 3).join('; ') };
  return { tracks, blocks, categories: data.categories === undefined ? current.categories : parseCategories(data.categories) };
}
