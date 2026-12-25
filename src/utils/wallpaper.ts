// Обои и акцентный цвет: вкладка «Тема»
import { deleteFile, loadFile, saveFile } from './fileStore';
import { isObj } from './parse';
import { readJson, STORAGE_KEYS } from './storage';

export interface WallpaperTemplate {
  id: string;
  name: string;
  /** Цвет, который задаёт шаблон */
  accent: string;
}

/** Видео лежат в public/wallpapers: <id>.webm и превью <id>.jpg */
export const WALLPAPER_TEMPLATES: WallpaperTemplate[] = [
  { id: 'raven', name: 'Ворон', accent: '#7dd3fc' },
  { id: 'angel', name: 'Ангел', accent: '#3b82f6' },
  { id: 'maple', name: 'Красный клён', accent: '#dc2626' },
  { id: 'rain', name: 'Ливень', accent: '#ef4444' },
  { id: 'field', name: 'Буря в поле', accent: '#eab308' },
  { id: 'blackhole', name: 'Чёрная дыра', accent: '#f59e0b' },
  { id: 'winter', name: 'Зимний костёр', accent: '#f97316' },
];

export const templateVideo = (id: string) => `wallpapers/${id}.webm`;
export const templatePreview = (id: string) => `wallpapers/${id}.jpg`;

/** theme — цвет темы, auto — из обоев, template — из шаблона, custom — свой */
export type AccentMode = 'theme' | 'auto' | 'template' | 'custom';

export interface WallpaperSettings {
  source: 'none' | 'template' | 'custom';
  templateId: string;
  /** Свой файл: картинка (и гифка) или видео */
  customKind: 'image' | 'video';
  customName: string;
  accentMode: AccentMode;
  customAccent: string;
  /** Затемнение фона, % */
  dim: number;
  /** Размытие под блоками, px */
  blur: number;
  /** Непрозрачность блоков, % */
  glass: number;
  /** Видео стоит на паузе: меньше тратит батарею */
  still: boolean;
}

const CUSTOM_FILE_KEY = 'wallpaper';

export const DEFAULT_WALLPAPER: WallpaperSettings = {
  source: 'none',
  templateId: 'angel',
  customKind: 'image',
  customName: '',
  accentMode: 'theme',
  customAccent: '#3b82f6',
  dim: 45,
  blur: 18,
  glass: 55,
  still: false,
};

const oneOf = <T extends string>(v: unknown, options: readonly T[], fallback: T): T =>
  options.includes(v as T) ? (v as T) : fallback;
const inRange = (v: unknown, min: number, max: number, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;

export function parseWallpaper(raw: unknown): WallpaperSettings {
  const o = isObj(raw) ? raw : {};
  const d = DEFAULT_WALLPAPER;
  const templateId = typeof o.templateId === 'string' && findTemplate(o.templateId) ? o.templateId : d.templateId;
  return {
    source: oneOf(o.source, ['none', 'template', 'custom'], d.source),
    templateId,
    customKind: oneOf(o.customKind, ['image', 'video'], d.customKind),
    customName: typeof o.customName === 'string' ? o.customName : d.customName,
    accentMode: oneOf(o.accentMode, ['theme', 'auto', 'template', 'custom'], d.accentMode),
    customAccent: typeof o.customAccent === 'string' && hexToRgb(o.customAccent) ? o.customAccent : d.customAccent,
    dim: inRange(o.dim, 0, 85, d.dim),
    blur: inRange(o.blur, 0, 40, d.blur),
    glass: inRange(o.glass, 15, 95, d.glass),
    still: o.still === true,
  };
}

export const loadWallpaper = (): WallpaperSettings =>
  readJson(STORAGE_KEYS.wallpaper, parseWallpaper, () => DEFAULT_WALLPAPER);

export const saveCustomWallpaper = (file: Blob) => saveFile(CUSTOM_FILE_KEY, file);
export const loadCustomWallpaper = () => loadFile(CUSTOM_FILE_KEY);
export const deleteCustomWallpaper = () => deleteFile(CUSTOM_FILE_KEY);

export const findTemplate = (id: string) => WALLPAPER_TEMPLATES.find((t) => t.id === id);

// --- Цвета ---

const hex2 = (n: number) => Math.round(Math.max(0, Math.min(255, n))).toString(16).padStart(2, '0');
export const rgbToHex = (r: number, g: number, b: number) => `#${hex2(r)}${hex2(g)}${hex2(b)}`;

export function hexToRgb(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

function hslToHex(h: number, s: number, l: number): string {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return rgbToHex(f(0) * 255, f(8) * 255, f(4) * 255);
}

/** Яркость по WCAG, чтобы выбрать чёрный или белый текст на акценте */
function luminance([r, g, b]: [number, number, number]) {
  const c = (v: number) => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * c(r) + 0.7152 * c(g) + 0.0722 * c(b);
}

/** Акцент и производные цвета для CSS-переменных */
export function accentVars(hex: string): Record<string, string> | null {
  const rgb = hexToRgb(hex);
  if (!rgb) return null;
  const [h, s, l] = rgbToHsl(...rgb);
  return {
    '--accent': hex,
    '--accent-hover': hslToHex(h, s, l > 0.6 ? l - 0.1 : l + 0.1),
    '--accent-text': luminance(rgb) > 0.4 ? '#000000' : '#ffffff',
  };
}

/**
 * Главный яркий цвет кадра. null, если цвета почти нет (чёрно-белые обои)
 * или кадр нельзя прочитать.
 */
export function extractAccent(source: CanvasImageSource): string | null {
  try {
    const w = 64;
    const h = 36;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(source, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;
    const bins = Array.from({ length: 24 }, () => ({ weight: 0, r: 0, g: 0, b: 0 }));
    let total = 0;
    for (let i = 0; i < data.length; i += 4) {
      const [hue, sat, light] = rgbToHsl(data[i], data[i + 1], data[i + 2]);
      if (light < 0.12 || light > 0.92 || sat < 0.25) continue;
      const weight = sat * (1 - Math.abs(light - 0.5) * 1.6);
      const bin = bins[Math.floor(hue / 15) % 24];
      bin.weight += weight;
      bin.r += data[i] * weight;
      bin.g += data[i + 1] * weight;
      bin.b += data[i + 2] * weight;
      total += weight;
    }
    // Цветных точек меньше 3% картинки: считаем обои чёрно-белыми
    if (total < (w * h) * 0.03) return null;
    // Соседние оттенки складываем, чтобы градиент не делился на два цвета
    let best = 0;
    let bestWeight = -1;
    bins.forEach((_, i) => {
      const sum = bins[(i + 23) % 24].weight * 0.5 + bins[i].weight + bins[(i + 1) % 24].weight * 0.5;
      if (sum > bestWeight) {
        bestWeight = sum;
        best = i;
      }
    });
    const bin = bins[best];
    const [hue, sat] = rgbToHsl(bin.r / bin.weight, bin.g / bin.weight, bin.b / bin.weight);
    // Делаем цвет заметным на тёмном и светлом: насыщенным и средней яркости
    return hslToHex(hue, Math.max(sat, 0.65), 0.56);
  } catch {
    // Кадр с чужого адреса или видео ещё не готово
    return null;
  }
}

/** Какой файл подходит под обои */
export function wallpaperKind(file: File): 'image' | 'video' | null {
  if (file.type.startsWith('image/')) return 'image';
  if (file.type.startsWith('video/')) return 'video';
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif', 'bmp'].includes(ext)) return 'image';
  if (['mp4', 'webm', 'mov', 'm4v', 'ogv'].includes(ext)) return 'video';
  return null;
}
