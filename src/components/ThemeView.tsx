import React, { useRef } from 'react';
import { Check, ImagePlus, Pause, Play, Trash2 } from 'lucide-react';
import { ThemeId } from '../types';
import { THEME_OPTIONS } from '../utils/theme';
import {
  AccentMode,
  findTemplate,
  templatePreview,
  WALLPAPER_TEMPLATES,
  WallpaperSettings,
} from '../utils/wallpaper';

interface ThemeViewProps {
  currentTheme: ThemeId;
  onSetTheme: (theme: ThemeId) => void;
  wallpaper: WallpaperSettings;
  onChange: (patch: Partial<WallpaperSettings>) => void;
  customUrl: string | null;
  onPickFile: (file: File) => void;
  onRemoveCustom: () => void;
  /** Цвет, найденный в обоях (null — обои чёрно-белые) */
  autoAccent: string | null;
}

const SWATCHES = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#14b8a6', '#3b82f6', '#8b5cf6', '#ec4899', '#e5e7eb'];

const card = 'rounded-3xl bg-[var(--bg-card)] border border-[var(--border-card)] p-4 sm:p-6';
const heading = 'text-xs uppercase tracking-widest font-bold text-[var(--text-muted)] mb-4';

const Slider: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  unit: string;
  onChange: (v: number) => void;
}> = ({ label, value, min, max, unit, onChange }) => (
  <label className="block">
    <div className="flex justify-between text-sm mb-2">
      <span>{label}</span>
      <span className="font-mono text-[var(--text-muted)]">
        {value}
        {unit}
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="w-full accent-[var(--accent)]"
    />
  </label>
);

/** Вкладка «Тема»: обои, шаблоны, акцентный цвет, блоки, цветовая схема */
export const ThemeView: React.FC<ThemeViewProps> = ({
  currentTheme,
  onSetTheme,
  wallpaper,
  onChange,
  customUrl,
  onPickFile,
  onRemoveCustom,
  autoAccent,
}) => {
  const fileInput = useRef<HTMLInputElement>(null);
  const template = wallpaper.source === 'template' ? findTemplate(wallpaper.templateId) : undefined;
  const hasWallpaper = wallpaper.source !== 'none';

  const tile = (active: boolean) =>
    `relative aspect-video rounded-2xl overflow-hidden border-2 transition-all text-left ${
      active ? 'border-[var(--accent)] shadow-lg' : 'border-transparent hover:border-[var(--border-card)]'
    }`;

  const chip = (active: boolean) =>
    `px-3.5 py-2 rounded-full text-sm border transition-colors ${
      active
        ? 'bg-[var(--accent)] text-[var(--accent-text)] border-[var(--accent)] font-medium'
        : 'border-[var(--border-card)] hover:bg-[var(--bg-subtle)]'
    }`;

  const pickTemplate = (id: string) =>
    onChange({
      source: 'template',
      templateId: id,
      // Цвет темы на фоне обоев теряется: берём цвет шаблона, если человек не выбрал свой
      accentMode: wallpaper.accentMode === 'theme' ? 'template' : wallpaper.accentMode,
    });

  const setAccent = (mode: AccentMode, color?: string) =>
    onChange(color ? { accentMode: mode, customAccent: color } : { accentMode: mode });

  return (
    <div className="space-y-5 pb-10">
      <section className={card}>
        <h2 className={heading}>Обои</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          <button className={tile(!hasWallpaper)} onClick={() => onChange({ source: 'none' })}>
            <div className="absolute inset-0 bg-[var(--bg-subtle)] flex items-center justify-center text-sm text-[var(--text-muted)]">
              Без обоев
            </div>
          </button>

          {WALLPAPER_TEMPLATES.map((t) => {
            const active = wallpaper.source === 'template' && wallpaper.templateId === t.id;
            return (
              <button key={t.id} className={tile(active)} onClick={() => pickTemplate(t.id)}>
                <img src={templatePreview(t.id)} alt="" loading="lazy" className="absolute inset-0 w-full h-full object-cover" />
                <div className="absolute inset-x-0 bottom-0 px-3 py-2 flex items-center gap-2 bg-gradient-to-t from-black/80 to-transparent text-white text-sm">
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: t.accent }} />
                  <span className="truncate">{t.name}</span>
                </div>
                {active && (
                  <span className="absolute top-2 right-2 w-6 h-6 rounded-full bg-[var(--accent)] text-[var(--accent-text)] flex items-center justify-center">
                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                  </span>
                )}
              </button>
            );
          })}

          <button
            className={tile(wallpaper.source === 'custom')}
            onClick={() => (customUrl ? onChange({ source: 'custom' }) : fileInput.current?.click())}
          >
            {customUrl && wallpaper.customKind === 'image' && (
              <img src={customUrl} alt="" className="absolute inset-0 w-full h-full object-cover" />
            )}
            {customUrl && wallpaper.customKind === 'video' && (
              <video src={customUrl} muted playsInline preload="metadata" className="absolute inset-0 w-full h-full object-cover" />
            )}
            <div
              className={`absolute inset-0 flex flex-col items-center justify-center gap-1.5 text-sm ${
                customUrl ? 'bg-black/40 text-white' : 'bg-[var(--bg-subtle)] text-[var(--text-muted)]'
              }`}
            >
              <ImagePlus className="w-5 h-5" />
              <span className="truncate max-w-[90%]">{customUrl ? wallpaper.customName || 'Свой файл' : 'Свой файл'}</span>
            </div>
          </button>
        </div>

        <input
          ref={fileInput}
          type="file"
          accept="image/*,video/*,.gif"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onPickFile(file);
            e.target.value = '';
          }}
        />
        <div className="flex flex-wrap items-center gap-2 mt-4 text-sm">
          <button className={chip(false)} onClick={() => fileInput.current?.click()}>
            {customUrl ? 'Заменить свой файл' : 'Загрузить картинку, гифку или видео'}
          </button>
          {customUrl && (
            <button className={`${chip(false)} inline-flex items-center gap-1.5`} onClick={onRemoveCustom}>
              <Trash2 className="w-3.5 h-3.5" /> Убрать свой файл
            </button>
          )}
          {hasWallpaper && (wallpaper.source === 'template' || wallpaper.customKind === 'video') && (
            <button
              className={`${chip(wallpaper.still)} inline-flex items-center gap-1.5`}
              onClick={() => onChange({ still: !wallpaper.still })}
              title="Остановленное видео меньше тратит батарею"
            >
              {wallpaper.still ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              {wallpaper.still ? 'Включить движение' : 'Остановить движение'}
            </button>
          )}
        </div>
      </section>

      <section className={card}>
        <h2 className={heading}>Акцентный цвет</h2>
        <div className="flex flex-wrap gap-2">
          <button className={chip(wallpaper.accentMode === 'theme')} onClick={() => setAccent('theme')}>
            Цвет схемы
          </button>
          {hasWallpaper && (
            <button className={chip(wallpaper.accentMode === 'auto')} onClick={() => setAccent('auto')}>
              Из обоев
            </button>
          )}
          {template && (
            <button className={`${chip(wallpaper.accentMode === 'template')} inline-flex items-center gap-2`} onClick={() => setAccent('template')}>
              <span className="w-3 h-3 rounded-full ring-2 ring-white/70" style={{ backgroundColor: template.accent }} />
              Из шаблона
            </button>
          )}
        </div>
        {wallpaper.accentMode === 'auto' && !autoAccent && (
          <p className="text-xs text-[var(--text-muted)] mt-3">
            В этих обоях почти нет цвета, поэтому остаётся цвет схемы. Можно выбрать свой ниже.
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2.5 mt-4">
          {SWATCHES.map((c) => {
            const active = wallpaper.accentMode === 'custom' && wallpaper.customAccent === c;
            return (
              <button
                key={c}
                aria-label={`Цвет ${c}`}
                onClick={() => setAccent('custom', c)}
                className={`w-8 h-8 rounded-full border-2 transition-transform hover:scale-110 ${
                  active ? 'border-[var(--text-main)] scale-110' : 'border-transparent'
                }`}
                style={{ backgroundColor: c }}
              />
            );
          })}
          <label
            className={`relative w-8 h-8 rounded-full border-2 overflow-hidden cursor-pointer ${
              wallpaper.accentMode === 'custom' && !SWATCHES.includes(wallpaper.customAccent)
                ? 'border-[var(--text-main)]'
                : 'border-[var(--border-card)]'
            }`}
            title="Свой цвет"
            style={{ background: 'conic-gradient(red, yellow, lime, cyan, blue, magenta, red)' }}
          >
            <input
              type="color"
              value={wallpaper.customAccent}
              onChange={(e) => setAccent('custom', e.target.value)}
              className="absolute inset-0 opacity-0 cursor-pointer"
            />
          </label>
        </div>
      </section>

      {hasWallpaper && (
        <section className={card}>
          <h2 className={heading}>Блоки поверх обоев</h2>
          <div className="grid sm:grid-cols-3 gap-5">
            <Slider label="Затемнение фона" value={wallpaper.dim} min={0} max={85} unit="%" onChange={(dim) => onChange({ dim })} />
            <Slider label="Размытие" value={wallpaper.blur} min={0} max={40} unit=" px" onChange={(blur) => onChange({ blur })} />
            <Slider label="Плотность блоков" value={wallpaper.glass} min={15} max={95} unit="%" onChange={(glass) => onChange({ glass })} />
          </div>
        </section>
      )}

      <section className={card}>
        <h2 className={heading}>Цветовая схема</h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {THEME_OPTIONS.map((theme) => {
            const active = theme.id === currentTheme;
            return (
              <button
                key={theme.id}
                onClick={() => onSetTheme(theme.id)}
                className={`flex items-center gap-3 p-3.5 rounded-2xl border text-left transition-colors ${
                  active ? 'border-[var(--accent)] bg-[var(--bg-subtle)]' : 'border-[var(--border-subtle)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                <span
                  className="w-7 h-7 rounded-full border border-black/20 flex items-center justify-center shrink-0"
                  style={{ backgroundColor: theme.previewColor }}
                >
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: theme.accentColor }} />
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-semibold">{theme.name}</span>
                  <span className="block text-[11px] text-[var(--text-muted)] truncate">{theme.subtitle}</span>
                </span>
                {active && <Check className="w-4 h-4 text-[var(--accent)]" />}
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
};
