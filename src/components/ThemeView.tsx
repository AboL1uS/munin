import React, { useRef } from 'react';
import { Check, ImagePlus, Pause, Play, Trash2 } from 'lucide-react';
import type { Appearance } from '../hooks/useAppearance';
import { THEME_OPTIONS } from '../utils/theme';
import { AccentMode, findTemplate, templatePreview, WALLPAPER_TEMPLATES } from '../utils/wallpaper';
import { Button } from './ui/Button';

const SWATCHES: [string, string][] = [
  ['#ef4444', 'Красный'], ['#f97316', 'Оранжевый'], ['#eab308', 'Жёлтый'], ['#22c55e', 'Зелёный'], ['#14b8a6', 'Бирюзовый'],
  ['#3b82f6', 'Синий'], ['#8b5cf6', 'Фиолетовый'], ['#ec4899', 'Розовый'], ['#e5e7eb', 'Белый'],
];

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section className="card rounded-3xl p-5 sm:p-6">
    <h2 className="text-lg font-semibold mb-4">{title}</h2>
    {children}
  </section>
);

const Tile: React.FC<{ active: boolean; label: string; onClick: () => void; children: React.ReactNode }> = ({ active, label, onClick, children }) => (
  <button type="button" aria-pressed={active} aria-label={label} onClick={onClick}
    className={`relative aspect-video rounded-2xl overflow-hidden outline-offset-2 transition-shadow ${active ? 'ring-3 ring-accent' : 'ring-1 ring-line hover:ring-line-strong'}`}>
    {children}
    {active && (
      <span className="absolute top-2 right-2 w-6 h-6 rounded-full bg-accent text-on-accent flex items-center justify-center">
        <Check className="w-3.5 h-3.5" strokeWidth={3} aria-hidden />
      </span>
    )}
  </button>
);

const Slider: React.FC<{ label: string; value: number; min: number; max: number; unit: string; onChange: (v: number) => void }> = ({
  label, value, min, max, unit, onChange,
}) => (
  <label className="block text-[15px]">
    <span className="flex justify-between mb-1">
      {label} <span className="tabular-nums text-muted">{value}{unit}</span>
    </span>
    <input type="range" min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full h-8 accent-(--accent)" />
  </label>
);

/** Вкладка «Тема»: обои, акцентный цвет, вид блоков, цветовая схема */
export const ThemeView: React.FC<{ look: Appearance }> = ({ look }) => {
  const { wallpaper: w, patch, customUrl, src, kind } = look;
  const fileInput = useRef<HTMLInputElement>(null);
  const pickFile = () => fileInput.current?.click();
  const template = w.source === 'template' ? findTemplate(w.templateId) : undefined;

  const pickTemplate = (id: string) =>
    patch({
      source: 'template',
      templateId: id,
      // Цвет схемы на фоне обоев теряется: берём цвет шаблона, если человек не выбрал свой
      accentMode: w.accentMode === 'theme' ? 'template' : w.accentMode,
    });
  const accentChip = (mode: AccentMode, label: string, color?: string) => (
    <Button aria-pressed={w.accentMode === mode} variant={w.accentMode === mode ? 'primary' : 'soft'} onClick={() => patch({ accentMode: mode })}>
      {color && <span className="w-3 h-3 rounded-full ring-2 ring-white/70" style={{ background: color }} />}
      {label}
    </Button>
  );
  const customColor = w.accentMode === 'custom' && !SWATCHES.some(([c]) => c === w.customAccent);

  return (
    <div className="space-y-5">
      <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight on-wallpaper">Тема</h1>

      <Section title="Обои">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          <Tile active={!src} label="Без обоев" onClick={() => patch({ source: 'none' })}>
            <span className="absolute inset-0 bg-subtle flex items-center justify-center text-sm text-muted">Без обоев</span>
          </Tile>
          {WALLPAPER_TEMPLATES.map((t) => (
            <Tile key={t.id} active={template?.id === t.id} label={t.name} onClick={() => pickTemplate(t.id)}>
              <img src={templatePreview(t.id)} alt="" loading="lazy" className="absolute inset-0 w-full h-full object-cover" />
              <span className="absolute inset-x-0 bottom-0 px-3 pt-6 pb-2 flex items-center gap-2 bg-gradient-to-t from-black/80 to-transparent text-white text-sm">
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: t.accent }} />
                <span className="truncate">{t.name}</span>
              </span>
            </Tile>
          ))}
          <Tile active={w.source === 'custom' && Boolean(customUrl)} label={customUrl ? `Свой файл: ${w.customName}` : 'Свой файл'}
            onClick={() => (customUrl ? patch({ source: 'custom' }) : pickFile())}>
            {customUrl && (w.customKind === 'image'
              ? <img src={customUrl} alt="" className="absolute inset-0 w-full h-full object-cover" />
              : <video src={customUrl} muted playsInline preload="metadata" className="absolute inset-0 w-full h-full object-cover" />)}
            <span className={`absolute inset-0 flex flex-col items-center justify-center gap-1.5 text-sm ${customUrl ? 'bg-black/40 text-white' : 'bg-subtle text-muted'}`}>
              <ImagePlus className="w-5 h-5" aria-hidden />
              <span className="truncate max-w-[90%]">{(customUrl && w.customName) || 'Свой файл'}</span>
            </span>
          </Tile>
        </div>

        <input ref={fileInput} type="file" accept="image/*,video/*,.gif" className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void look.pickFile(file);
          }} />
        <div className="flex flex-wrap gap-2 mt-4">
          <Button onClick={pickFile}>{customUrl ? 'Заменить свой файл' : 'Загрузить картинку, гифку или видео'}</Button>
          {customUrl && <Button onClick={() => void look.removeFile()}><Trash2 className="w-4 h-4" /> Убрать свой файл</Button>}
          {src && kind === 'video' && (
            <Button title="Остановленное видео меньше тратит батарею" onClick={() => patch({ still: !w.still })}>
              {w.still ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
              {w.still ? 'Включить движение' : 'Остановить движение'}
            </Button>
          )}
        </div>
      </Section>

      <Section title="Акцентный цвет">
        <div className="flex flex-wrap gap-2">
          {accentChip('theme', 'Цвет схемы')}
          {src && accentChip('auto', 'Из обоев')}
          {template && accentChip('template', 'Из шаблона', template.accent)}
        </div>
        {src && w.accentMode === 'auto' && !look.autoAccent && (
          <p className="text-sm text-muted mt-3">В этих обоях почти нет цвета, поэтому остаётся цвет схемы. Можно выбрать свой ниже.</p>
        )}
        <div className="flex flex-wrap gap-1 mt-4 -ml-1.5" role="group" aria-label="Свой цвет">
          {SWATCHES.map(([color, name]) => {
            const active = w.accentMode === 'custom' && w.customAccent === color;
            return (
              <button key={color} type="button" aria-label={name} title={name} aria-pressed={active}
                onClick={() => patch({ accentMode: 'custom', customAccent: color })}
                className="group w-11 h-11 rounded-full flex items-center justify-center">
                <span className={`w-8 h-8 rounded-full ring-offset-2 ring-offset-(--bg-panel) transition-transform group-hover:scale-110 ${active ? 'ring-2 ring-fg' : 'ring-1 ring-line'}`}
                  style={{ background: color }} />
              </button>
            );
          })}
          <label title="Другой цвет" className="relative w-11 h-11 rounded-full flex items-center justify-center cursor-pointer">
            <span className={`w-8 h-8 rounded-full ring-offset-2 ring-offset-(--bg-panel) ${customColor ? 'ring-2 ring-fg' : 'ring-1 ring-line'}`}
              style={{ background: 'conic-gradient(red, yellow, lime, cyan, blue, magenta, red)' }} />
            <input type="color" aria-label="Другой цвет" value={w.customAccent}
              onChange={(e) => patch({ accentMode: 'custom', customAccent: e.target.value })}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer" />
          </label>
        </div>
      </Section>

      {src && (
        <Section title="Блоки поверх обоев">
          <div className="grid sm:grid-cols-3 gap-x-8 gap-y-4">
            <Slider label="Затемнение фона" value={w.dim} min={0} max={85} unit="%" onChange={(dim) => patch({ dim })} />
            <Slider label="Размытие" value={w.blur} min={0} max={40} unit=" px" onChange={(blur) => patch({ blur })} />
            <Slider label="Плотность блоков" value={w.glass} min={15} max={95} unit="%" onChange={(glass) => patch({ glass })} />
          </div>
        </Section>
      )}

      <Section title="Цветовая схема">
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {THEME_OPTIONS.map((t) => {
            const active = t.id === look.theme;
            return (
              <button key={t.id} type="button" aria-pressed={active} onClick={() => look.setTheme(t.id)}
                className={`flex items-center gap-3 p-3.5 rounded-2xl border text-left transition-colors ${active ? 'border-accent bg-subtle' : 'border-line hover:bg-subtle'}`}>
                <span className="w-8 h-8 rounded-full border border-black/20 flex items-center justify-center shrink-0" style={{ background: t.previewColor }}>
                  <span className="w-3 h-3 rounded-full" style={{ background: t.accentColor }} />
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-[15px] font-medium">{t.name}</span>
                  <span className="block text-[13px] text-muted truncate">{t.subtitle}</span>
                </span>
                {active && <Check className="w-4 h-4" aria-hidden />}
              </button>
            );
          })}
        </div>
      </Section>
    </div>
  );
};
