import { ThemeId } from '../types';
import { readText, STORAGE_KEYS } from './storage';

export interface ThemeOption {
  id: ThemeId;
  name: string;
  subtitle: string;
  previewColor: string;
  accentColor: string;
  isDark: boolean;
}

export const THEME_OPTIONS: ThemeOption[] = [
  { id: 'dark', name: 'Тёмная', subtitle: 'Обсидиан и воронье перо', previewColor: '#0a0a0b', accentColor: '#ffffff', isDark: true },
  { id: 'light', name: 'Светлая', subtitle: 'Чистая бумага и чернила', previewColor: '#f6f7f8', accentColor: '#111827', isDark: false },
  { id: 'rose', name: 'Нежно-розовая', subtitle: 'Цветущая сакура', previewColor: '#fcf4f5', accentColor: '#c93a62', isDark: false },
  { id: 'navy', name: 'Тёмно-синяя', subtitle: 'Северный полуночный океан', previewColor: '#060e1a', accentColor: '#38bdf8', isDark: true },
  { id: 'beige', name: 'Пастельно-бежевая', subtitle: 'Тёплый латте и пергамент', previewColor: '#fbf7f0', accentColor: '#80582f', isDark: false },
];

export const isThemeId = (v: unknown): v is ThemeId => THEME_OPTIONS.some((t) => t.id === v);
export const isDarkTheme = (id: ThemeId) => THEME_OPTIONS.find((t) => t.id === id)?.isDark ?? true;

export const loadTheme = (): ThemeId => {
  const saved = readText(STORAGE_KEYS.theme);
  return isThemeId(saved) ? saved : 'dark';
};
