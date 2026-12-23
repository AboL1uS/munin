import { useCallback, useEffect, useState } from 'react';
import { SystemBars, SystemBarsStyle } from '@capacitor/core';
import { ThemeId } from '../types';
import { isAndroidApp } from '../utils/nativeAlarm';
import { STORAGE_KEYS, writeText } from '../utils/storage';
import { isDarkTheme, loadTheme } from '../utils/theme';
import {
  accentVars, deleteCustomWallpaper, findTemplate, loadCustomWallpaper, loadWallpaper, saveCustomWallpaper,
  templateVideo, wallpaperKind, WallpaperSettings,
} from '../utils/wallpaper';
import { showMessage } from '../components/ui/Dialog';
import { useStore } from './useStore';

const MAX_FILE = 300 * 1024 * 1024;

/** Цветовая схема, обои и акцентный цвет (вкладка «Тема») */
export function useAppearance() {
  const [theme, setTheme] = useState<ThemeId>(loadTheme);
  const { value: wallpaper, update } = useStore<WallpaperSettings>(STORAGE_KEYS.wallpaper, loadWallpaper);
  const [customUrl, setCustomUrlState] = useState<string | null>(null);
  const [autoAccent, setAutoAccent] = useState<string | null>(null);

  const patch = useCallback((p: Partial<WallpaperSettings>) => void update((w) => ({ ...w, ...p })), [update]);

  /** Старый адрес файла освобождаем, иначе он держит память */
  const setCustomUrl = useCallback((next: string | null) => {
    setCustomUrlState((old) => {
      if (old && old !== next) URL.revokeObjectURL(old);
      return next;
    });
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = isDarkTheme(theme) ? 'dark' : 'light';
    writeText(STORAGE_KEYS.theme, theme);
    if (isAndroidApp) {
      // Значки времени и батареи должны читаться на фоне схемы
      void SystemBars.setStyle({ style: isDarkTheme(theme) ? SystemBarsStyle.Dark : SystemBarsStyle.Light }).catch(() => {});
    }
  }, [theme]);

  // Свой файл лежит в IndexedDB, для показа делаем из него адрес
  useEffect(() => {
    let cancelled = false;
    loadCustomWallpaper()
      .then((blob) => {
        if (blob && !cancelled) setCustomUrl(URL.createObjectURL(blob));
      })
      .catch((e) => console.error('Свои обои не прочитались:', e));
    return () => {
      cancelled = true;
    };
  }, [setCustomUrl]);

  const template = wallpaper.source === 'template' ? findTemplate(wallpaper.templateId) : undefined;
  const src = template ? templateVideo(template.id) : wallpaper.source === 'custom' ? customUrl : null;
  const kind: 'image' | 'video' = template ? 'video' : wallpaper.customKind;

  // Цвет из обоев ищем заново при смене обоев
  useEffect(() => setAutoAccent(null), [src]);

  const accent =
    wallpaper.accentMode === 'custom' ? wallpaper.customAccent
      : wallpaper.accentMode === 'template' ? template?.accent ?? null
        : wallpaper.accentMode === 'auto' && src ? autoAccent
          : null;

  useEffect(() => {
    const { style } = document.documentElement;
    const vars = accent ? accentVars(accent) : null;
    ['--accent', '--accent-hover', '--accent-text'].forEach((k) => style.removeProperty(k));
    if (vars) Object.entries(vars).forEach(([k, v]) => style.setProperty(k, v));
  }, [accent]);

  useEffect(() => {
    const root = document.documentElement;
    if (!src) {
      root.removeAttribute('data-wallpaper');
      return;
    }
    root.setAttribute('data-wallpaper', '');
    root.style.setProperty('--glass-a', String(wallpaper.glass / 100));
    root.style.setProperty('--glass-blur', `${wallpaper.blur}px`);
  }, [src, wallpaper.glass, wallpaper.blur]);

  const pickFile = async (file: File) => {
    const fileKind = wallpaperKind(file);
    if (!fileKind) {
      void showMessage('Этот файл не подходит. Нужна картинка (JPG, PNG, WebP), гифка или видео (MP4, WebM).');
      return;
    }
    if (file.size > MAX_FILE) {
      void showMessage('Файл больше 300 МБ, это слишком тяжело для фона. Попробуй файл поменьше.');
      return;
    }
    try {
      await saveCustomWallpaper(file);
    } catch (e) {
      console.error(e);
      void showMessage('Не получилось сохранить файл. Возможно, на диске мало места.');
      return;
    }
    setCustomUrl(URL.createObjectURL(file));
    patch({ source: 'custom', customKind: fileKind, customName: file.name, accentMode: 'auto' });
  };

  const removeFile = async () => {
    try {
      await deleteCustomWallpaper();
    } catch (e) {
      console.error(e);
      void showMessage('Не получилось удалить файл. Попробуй ещё раз.');
      return;
    }
    setCustomUrl(null);
    update((w) => ({
      ...w,
      source: w.source === 'custom' ? 'none' : w.source,
      customName: '',
      accentMode: w.source === 'custom' && w.accentMode === 'auto' ? 'theme' : w.accentMode,
    }));
  };

  /** Файл не открылся (удалён, битый или неизвестный кодек): остаёмся без обоев */
  const onWallpaperError = useCallback(() => {
    patch({ source: 'none' });
    void showMessage('Эти обои не открылись, поэтому я их выключил. Попробуй другой файл или шаблон.');
  }, [patch]);

  return {
    theme, setTheme, wallpaper, patch, customUrl, autoAccent, setAutoAccent, pickFile, removeFile, onWallpaperError,
    src, kind,
  };
}

export type Appearance = ReturnType<typeof useAppearance>;
