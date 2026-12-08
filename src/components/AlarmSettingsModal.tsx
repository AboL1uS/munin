import React, { useEffect, useRef, useState } from 'react';
import { BellRing, Music, Play, Square, Upload, X } from 'lucide-react';
import { AlarmSettings, AlarmSound, playAlarm, saveCustomSound, SOUND_NAMES } from '../utils/alarm';
import { showMessage } from './Dialog';
import { AndroidStatus, isAndroidApp, MuninAlarm, soundUriOf } from '../utils/nativeAlarm';

interface Props {
  settings: AlarmSettings;
  nextLabel: string;
  onChange: (next: AlarmSettings) => void;
  onClose: () => void;
}

export const AlarmSettingsModal: React.FC<Props> = ({ settings, nextLabel, onChange, onClose }) => {
  const [playing, setPlaying] = useState(false);
  const [autostart, setAutostart] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void window.munin?.getAutostart().then(setAutostart);
  }, []);

  useEffect(() => {
    if (!playing) return;
    let stop: () => void;
    if (isAndroidApp) {
      // На телефоне проверяем тем же звуком и потоком, что и настоящий звонок
      void MuninAlarm.preview({ sound: settings.sound, uri: soundUriOf(settings), volume: settings.volume });
      stop = () => void MuninAlarm.stopPreview();
    } else {
      stop = playAlarm(settings, false);
    }
    const timer = setTimeout(() => setPlaying(false), 10000);
    return () => {
      stop();
      clearTimeout(timer);
    };
  }, [playing, settings]);

  // --- Android: разрешения телефона ---
  const [phone, setPhone] = useState<AndroidStatus | null>(null);
  const [testAt, setTestAt] = useState<number | null>(null);
  useEffect(() => {
    if (!isAndroidApp) return;
    const load = () => void MuninAlarm.status().then(setPhone);
    // Вернулись из настроек телефона: обновить галочки
    const onVisible = () => document.visibilityState === 'visible' && load();
    load();
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  const pickNative = async (kind: 'custom' | 'system') => {
    try {
      const { uri, name } = kind === 'custom'
        ? await MuninAlarm.pickFile()
        : await MuninAlarm.pickSystemSound({ uri: settings.systemUri });
      onChange(kind === 'custom'
        ? { ...settings, sound: 'custom', customName: name, customUri: uri }
        : { ...settings, sound: 'system', systemName: name, systemUri: uri });
      setPlaying(true);
    } catch {
      // Передумали выбирать
    }
  };

  const pickFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      await saveCustomSound(file);
      onChange({ ...settings, sound: 'custom', customName: file.name });
      setPlaying(true);
    } catch {
      void showMessage('Не получилось сохранить файл.');
    }
  };

  const option = (id: AlarmSound, name: string) => (
    <label key={id} className={`flex items-center gap-3 px-3 py-2.5 rounded-xl border cursor-pointer text-sm ${
      settings.sound === id ? 'border-[var(--accent)] bg-[var(--bg-subtle)]' : 'border-[var(--border-card)]'
    }`}>
      <input type="radio" name="alarm-sound" checked={settings.sound === id}
        onChange={() => { onChange({ ...settings, sound: id }); setPlaying(true); }} />
      <span className="truncate">{name}</span>
    </label>
  );
  const toggle = (label: string, checked: boolean, set: (on: boolean) => void) => (
    <label className="flex items-center gap-3 text-sm">
      <input type="checkbox" checked={checked} onChange={(e) => set(e.target.checked)} /> {label}
    </label>
  );

  const fix = (show: boolean, text: string, action: string, run: () => void) =>
    show && (
      <div className="flex items-center gap-3 px-3 py-2 rounded-xl bg-[var(--bg-subtle)]">
        <span className="flex-1 text-xs">{text}</span>
        <button onClick={run} className="shrink-0 px-3 py-1.5 rounded-full text-xs bg-[var(--accent)] text-[var(--accent-text)]">
          {action}
        </button>
      </div>
    );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60">
      <div role="dialog" aria-label="Будильник" className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-3xl p-6 space-y-5 bg-[var(--bg-card)] border border-[var(--border-card)]">
        <div className="flex items-start justify-between">
          <div>
            <h2 className="font-medium">Будильник</h2>
            <p className="text-xs text-[var(--text-muted)] mt-1">{nextLabel}</p>
          </div>
          <button aria-label="Закрыть" onClick={onClose} className="p-2 rounded-full hover:bg-[var(--bg-subtle)]">
            <X className="w-4 h-4" />
          </button>
        </div>

        {toggle('Включён', settings.enabled, (enabled) => onChange({ ...settings, enabled }))}

        <div className="grid grid-cols-2 gap-2">
          {(Object.keys(SOUND_NAMES) as (keyof typeof SOUND_NAMES)[]).map((id) => option(id, SOUND_NAMES[id]))}
          {settings.systemName && isAndroidApp && option('system', settings.systemName)}
          {settings.customName && (!isAndroidApp || settings.customUri) && option('custom', settings.customName)}
          {isAndroidApp && (
            <button onClick={() => void pickNative('system')} className="flex items-center gap-2 px-3 py-2.5 rounded-xl border border-dashed border-[var(--text-subtle)] text-sm">
              <Music className="w-4 h-4" /> Мелодия телефона
            </button>
          )}
          <button
            onClick={() => (isAndroidApp ? void pickNative('custom') : fileRef.current?.click())}
            className="flex items-center gap-2 px-3 py-2.5 rounded-xl border border-dashed border-[var(--text-subtle)] text-sm"
          >
            <Upload className="w-4 h-4" /> Свой файл
          </button>
          <input ref={fileRef} type="file" accept="audio/*" className="hidden" onChange={pickFile} />
        </div>

        <div className="flex items-center gap-3 text-sm">
          <label className="flex-1 flex items-center gap-3">
            Громкость
            <input type="range" min={10} max={100} step={5} value={settings.volume} className="flex-1 min-w-0"
              onChange={(e) => onChange({ ...settings, volume: Number(e.target.value) })} />
          </label>
          <button onClick={() => setPlaying(!playing)} className="flex items-center gap-2 px-4 py-2 rounded-full bg-[var(--accent)] text-[var(--accent-text)]">
            {playing ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {playing ? 'Стоп' : 'Проверить'}
          </button>
        </div>

        {window.munin && (
          <div className="space-y-3 pt-4 border-t border-[var(--border-card)]">
            {toggle('Работать в трее после закрытия окна', settings.background, (background) => onChange({ ...settings, background }))}
            {toggle('Не давать ноутбуку уснуть перед будильником', settings.keepAwake, (keepAwake) => onChange({ ...settings, keepAwake }))}
            {toggle('Запускать вместе с компьютером', autostart, (on) => void window.munin?.setAutostart(on).then(setAutostart))}
          </div>
        )}
        {isAndroidApp && toggle('Вибрация', settings.vibrate ?? true, (vibrate) => onChange({ ...settings, vibrate }))}

        {isAndroidApp && phone && (
          <div className="space-y-2 pt-4 border-t border-[var(--border-card)] text-sm">
            {fix(!phone.notifications, 'Уведомления выключены: окно звонка не покажется', 'Включить',
              () => void MuninAlarm.requestNotifications().then((st) => {
                setPhone(st);
                if (!st.notifications) void MuninAlarm.openSettings({ which: 'notifications' });
              }))}
            {fix(!phone.exactAlarms, 'Нет разрешения на точный будильник', 'Разрешить',
              () => void MuninAlarm.openSettings({ which: 'exactAlarms' }))}
            {fix(!phone.fullScreen, 'Нельзя показывать окно поверх блокировки', 'Разрешить',
              () => void MuninAlarm.openSettings({ which: 'fullScreen' }))}
            {fix(!phone.battery, 'Экономия батареи может усыпить Munin', 'Снять ограничение',
              () => void MuninAlarm.openSettings({ which: 'battery' }))}
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => void MuninAlarm.test({ seconds: 60 }).then(() => setTestAt(Date.now() + 60000))}
                className="flex items-center gap-2 px-4 py-2 rounded-full border border-[var(--border-card)]"
              >
                <BellRing className="w-3.5 h-3.5" /> Проверка через минуту
              </button>
              <button onClick={() => void MuninAlarm.openSettings({ which: 'app' })}
                className="px-4 py-2 rounded-full border border-[var(--border-card)]">
                Настройки приложения
              </button>
            </div>
            {testAt && (
              <p className="text-xs text-[var(--text-muted)]">
                Позвонит в {new Date(testAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}. Закрой Munin и заблокируй экран.
              </p>
            )}
          </div>
        )}

        <p className="text-xs text-[var(--text-muted)] leading-relaxed">
          {isAndroidApp
            ? `Звонит, даже если Munin закрыт и экран заблокирован. В «Не беспокоить» должны быть разрешены будильники.${
                phone && /vivo|iqoo/i.test(phone.maker)
                  ? ' На vivo открой «Настройки приложения» и разреши автозапуск, работу в фоне и показ поверх других окон и на экране блокировки.'
                  : ''
              } Пока будильник не проверен несколько утр подряд, не выключай обычный.`
            : 'Звонит, только если ноутбук включён, крышка открыта, а звук не выключен и не уходит в наушники. Оставляй его на зарядке.'}
        </p>
      </div>
    </div>
  );
};
