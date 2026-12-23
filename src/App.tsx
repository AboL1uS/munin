import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { App as PhoneApp } from '@capacitor/app';
import { AppView, LearningTrack } from './types';
import { CommandPalette } from './components/CommandPalette';
import { Navbar } from './components/Navbar';
import { ProfileView } from './components/profile/ProfileView';
import { AlarmRinging } from './components/schedule/AlarmRinging';
import { ScheduleView } from './components/schedule/ScheduleView';
import { ThemeView } from './components/ThemeView';
import { TimerModal } from './components/TimerModal';
import { TimerPill } from './components/TimerPill';
import { TrackDetail } from './components/tracks/TrackDetail';
import { TrackDraft, TrackForm } from './components/tracks/TrackForm';
import { TracksView } from './components/tracks/TracksView';
import { askConfirm, DialogHost, showMessage } from './components/ui/Dialog';
import { closeTopLayer, hasOpenLayer } from './components/ui/layers';
import { toast, ToastHost } from './components/ui/Toast';
import { WallpaperLayer } from './components/WallpaperLayer';
import { WelcomeChoice, WelcomeModal } from './components/WelcomeModal';
import { createStarterTracks } from './data/starterTracks';
import { useAlarmClock } from './hooks/useAlarmClock';
import { useAppearance } from './hooks/useAppearance';
import { useBackups } from './hooks/useBackups';
import { useMuninData } from './hooks/useMuninData';
import { useNow } from './hooks/useNow';
import { usePlanFile } from './hooks/usePlanFile';
import { useSync } from './hooks/useSync';
import { useTimer } from './hooks/useTimer';
import { useTrackActions } from './hooks/useTrackActions';
import { MuninData } from './utils/backup';
import { formatDateKey } from './utils/dates';
import { addFocus } from './utils/focus';
import { isAndroidApp } from './utils/nativeAlarm';
import { DEFAULT_PROFILE } from './utils/parse';
import { emptySchedule, exampleSchedule, hasSavedData, toggleDone, wakeBlock } from './utils/schedule';
import { readText, setWriteErrorHandler, STORAGE_KEYS, takeStorageProblems, writeText } from './utils/storage';
import { TimerTarget } from './utils/timer';
import { insertAt, moveItem, newTrack, patchTrack, setCompleted } from './utils/tracks';

/** Знакомство показываем новому человеку, пока он его не пройдёт */
function needsWelcome(): boolean {
  const flag = readText(STORAGE_KEYS.welcome);
  if (flag === 'pending') return true;
  if (flag !== null || hasSavedData()) return false;
  writeText(STORAGE_KEYS.welcome, 'pending');
  return true;
}

const TITLES: Record<AppView, string> = {
  schedule: 'График', tracks: 'Ветки обучения', track_detail: 'Ветка', theme: 'Тема', profile: 'Профиль',
};
const PROBLEM_NAMES: Record<string, string> = {
  [STORAGE_KEYS.schedule]: 'график', [STORAGE_KEYS.tracks]: 'ветки обучения', [STORAGE_KEYS.profile]: 'профиль',
  [STORAGE_KEYS.alarm]: 'настройки будильника', [STORAGE_KEYS.focus]: 'минуты фокуса', [STORAGE_KEYS.wallpaper]: 'обои',
  [STORAGE_KEYS.sync]: 'вход в синхронизацию',
};

export default function App() {
  const [welcome, setWelcome] = useState(needsWelcome);
  const now = useNow();
  const data = useMuninData(now);
  const look = useAppearance();
  const { schedule, tracks, profile, focus, alarm, markDone } = data;

  const [view, setView] = useState<AppView>('schedule');
  /** Выбранный день в графике, null = сегодня */
  const [day, setDay] = useState<string | null>(null);
  const [trackId, setTrackId] = useState(() => readText(STORAGE_KEYS.activeTrack) ?? '');
  /** Шаг, на который пришли из поиска */
  const [flash, setFlash] = useState<{ taskId: string; at: number } | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [timerOpen, setTimerOpen] = useState(false);
  const [trackForm, setTrackForm] = useState<'new' | LearningTrack | null>(null);

  // --- Копии, синхронизация и plan.json ---
  const snapshot = (): MuninData => ({ ...data.snapshot(), theme: look.theme, wallpaper: look.wallpaper });
  const restore = (from: Partial<MuninData>) => {
    data.restore(from);
    if (from.theme) look.setTheme(from.theme);
    if (from.wallpaper) look.patch(from.wallpaper);
  };
  const backups = useBackups({ snapshot, restore, today: formatDateKey(now), ready: !welcome });
  const sync = useSync(data, backups);
  const synced = sync.phase !== 'off';
  const writePlan = usePlanFile(data, !welcome, backups.guard);

  // --- Таймер и будильник ---
  const { update: updateFocus } = focus;
  const onFocus = useCallback((minutes: number, target: TimerTarget | null) => {
    updateFocus((log) => addFocus(log, minutes));
    if (target) markDone(target.dateKey, target.id);
  }, [updateFocus, markDone]);
  const onFinish = useCallback(() => setTimerOpen(true), []);
  const timer = useTimer({ volume: alarm.value.volume, onFocus, onFinish });
  const alarmClock = useAlarmClock(schedule.value, alarm.value, now, markDone);

  const startTimerFor = async (target: TimerTarget) => {
    const { state } = timer;
    const same = state.target?.id === target.id && state.target.dateKey === target.dateKey;
    if (!(same && state.endsAt !== null)) {
      if (state.endsAt !== null && !(await askConfirm('Сейчас уже идёт таймер. Остановить его и начать новый?', 'Начать новый'))) return;
      timer.begin('focus', true, target);
    }
    setTimerOpen(true);
  };

  // --- Переходы ---
  const go = useCallback((next: AppView) => {
    setView(next);
    if (next === 'schedule') setDay(null);
    window.scrollTo({ top: 0 });
  }, []);
  const openDay = useCallback((key: string) => {
    go('schedule');
    setDay(key === formatDateKey(new Date()) ? null : key);
  }, [go]);
  const { get: getTracks, update: updateTracks } = tracks;
  const openTrack = useCallback((id: string, taskId?: string) => {
    if (!getTracks().some((t) => t.id === id)) return;
    setTrackId(id);
    writeText(STORAGE_KEYS.activeTrack, id);
    setFlash(taskId ? { taskId, at: Date.now() } : null);
    if (taskId) {
      // Тема с этим шагом могла быть свёрнута
      updateTracks((all) => patchTrack(all, id, (t) => ({
        ...t, topics: t.topics.map((g) => (g.tasks.some((k) => k.id === taskId) ? { ...g, isCollapsed: false } : g)),
      })));
    }
    go('track_detail');
  }, [getTracks, updateTracks, go]);
  const openPalette = useCallback(() => setPaletteOpen(true), []);
  const openTimer = useCallback(() => setTimerOpen(true), []);
  const createTrack = useCallback(() => setTrackForm('new'), []);

  // Ветку могли удалить (в том числе через plan.json): тогда показываем список
  const track = tracks.value.find((t) => t.id === trackId);
  const shownView: AppView = view === 'track_detail' && !track ? 'tracks' : view;

  // --- Ветки ---
  const trackActions = useTrackActions(tracks, trackId);
  const saveTrack = (draft: TrackDraft) => {
    setTrackForm(null);
    if (trackForm === 'new') {
      const created = newTrack(draft.title, draft.category, draft.description, []);
      updateTracks((all) => [...all, created]);
      openTrack(created.id);
    } else if (trackForm) {
      updateTracks((all) => patchTrack(all, trackForm.id, (t) => ({ ...t, ...draft })));
    }
  };
  const deleteTrack = (id: string) => {
    const index = getTracks().findIndex((t) => t.id === id);
    const removed = getTracks()[index];
    if (!removed) return;
    updateTracks((all) => all.filter((t) => t.id !== id));
    toast(`Ветка «${removed.title}» удалена`, { label: 'Вернуть', run: () => updateTracks((all) => insertAt(all, index, removed)) });
  };
  const addStarter = () => updateTracks((all) => [...all, ...createStarterTracks().filter((s) => !all.some((t) => t.id === s.id))]);

  // --- Знакомство ---
  const finishWelcome = () => {
    writeText(STORAGE_KEYS.welcome, 'done');
    setWelcome(false);
    go('schedule');
    // Старый plan.json после сброса не нужен: его заменит новый план
    writePlan(true);
  };
  /** Вошёл с нового устройства: данные уже пришли. Новый пустой аккаунт: знакомство продолжается. */
  const onConnected = () => {
    const { tracks: t, schedule: s } = data.snapshot();
    if (t.length || s.blocks.length) finishWelcome();
  };
  const onWelcome = (c: WelcomeChoice) => {
    data.restore({
      profile: { ...DEFAULT_PROFILE, name: c.name || DEFAULT_PROFILE.name, joinedAt: Date.now() },
      tracks: c.starterTracks ? createStarterTracks() : [],
      schedule: c.template ? exampleSchedule() : { ...emptySchedule(), blocks: c.wake ? [wakeBlock(c.wake)] : [] },
    });
    finishWelcome();
  };

  // --- Сообщения при запуске, обновления, клавиши ---
  useEffect(() => {
    const names = [...new Set(takeStorageProblems().map((p) => PROBLEM_NAMES[p.key] ?? 'служебные данные'))];
    if (names.length) {
      void showMessage(
        `Часть данных оказалась испорчена: ${names.join(', ')}. ${sync.recovered
          ? 'Munin взял их из последней сверки с облаком.'
          : 'Munin пропустил то, что не прочиталось, остальное на месте.\n\nЕсли чего-то не хватает, открой профиль и нажми «Восстановить из файла».'}`
      );
    }
    let warnedAt = 0;
    setWriteErrorHandler(() => {
      if (Date.now() - warnedAt < 60_000) return;
      warnedAt = Date.now();
      toast('Последние изменения не сохранились: в хранилище нет места. Сохрани копию в профиле.');
    });
    const offUpdate = window.munin?.onUpdate((u) =>
      toast(`Вышла новая версия Munin ${u.version}`, {
        label: u.state === 'downloaded' ? 'Обновить' : 'Скачать', run: () => window.munin?.installUpdate(),
      }, 0)
    );
    return () => {
      setWriteErrorHandler(null);
      offUpdate?.();
    };
  }, []);

  useEffect(() => {
    // Клавишу узнаём по месту, а не по букве: на русской раскладке там «л»
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.code !== 'KeyK' || welcome) return;
      e.preventDefault();
      if (paletteOpen) setPaletteOpen(false);
      else if (!hasOpenLayer()) setPaletteOpen(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [paletteOpen, welcome]);

  // «Назад» на телефоне: окно, потом раздел, потом сворачиваем приложение
  const onBack = useRef(() => {});
  onBack.current = () => {
    if (closeTopLayer()) return;
    if (shownView === 'track_detail') go('tracks');
    else if (shownView !== 'schedule' || day) go('schedule');
    else void PhoneApp.minimizeApp();
  };
  useEffect(() => {
    if (!isAndroidApp) return;
    const listener = PhoneApp.addListener('backButton', () => onBack.current());
    return () => void listener.then((l) => l.remove());
  }, []);

  const categories = useMemo(() => [...new Set(tracks.value.map((t) => t.category))], [tracks.value]);

  return (
    <div className="min-h-dvh flex flex-col">
      {look.src && (
        <WallpaperLayer src={look.src} kind={look.kind} dim={look.wallpaper.dim} still={look.wallpaper.still}
          wantAccent={look.wallpaper.accentMode === 'auto'} onAccent={look.setAutoAccent} onError={look.onWallpaperError} />
      )}

      <Navbar view={shownView} title={shownView === 'track_detail' ? track!.title : TITLES[shownView]} profile={profile.value}
        onSelectView={go} onOpenSearch={openPalette} onOpenTimer={openTimer}>
        <TimerPill state={timer.state} onOpen={openTimer} />
      </Navbar>

      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-8 pt-5 sm:pt-8 pb-12 pb-safe">
        {shownView === 'schedule' && (
          <ScheduleView schedule={schedule.value} now={now} day={day} onPickDay={setDay}
            onChange={schedule.update} onToggle={(key, id) => schedule.update((s) => toggleDone(s, key, id))}
            timer={timer.state} onStartTimer={(target) => void startTimerFor(target)}
            tracks={tracks.value} onOpenTrack={openTrack}
            onStepDone={(id, taskId) => updateTracks((all) => setCompleted(all, id, (k) => k.id === taskId, true))}
            alarm={alarm.value} onAlarmChange={(next) => alarm.update(() => next)} nextAlarmAt={alarmClock.nextAt} />
        )}
        {shownView === 'tracks' && (
          <TracksView tracks={tracks.value} onOpen={openTrack} onCreate={createTrack} onAddStarter={addStarter} onEdit={setTrackForm}
            onMove={(id, dir) => updateTracks((all) => moveItem(all, id, dir))} onDelete={deleteTrack} />
        )}
        {shownView === 'track_detail' && (
          <TrackDetail key={track!.id} track={track!} flash={flash} {...trackActions}
            onBack={() => go('tracks')} onEdit={() => setTrackForm(track!)} onDelete={() => deleteTrack(track!.id)} />
        )}
        {shownView === 'theme' && <ThemeView look={look} />}
        {shownView === 'profile' && (
          <ProfileView profile={profile.value} tracks={tracks.value} schedule={schedule.value} focus={focus.value} now={now} sync={sync}
            onUpdateProfile={(p) => profile.update((old) => ({ ...old, ...p }))} onOpenDay={openDay}
            onExport={() => void backups.exportFile()} onImport={(f) => void backups.importFile(f, synced)}
            onReset={() => void backups.reset(synced ? () => sync.disconnect() : undefined)} />
        )}
      </main>

      {paletteOpen && (
        <CommandPalette tracks={tracks.value} schedule={schedule.value} now={now} onClose={() => setPaletteOpen(false)}
          onOpenTrack={openTrack} onOpenDay={openDay} onSelectView={go} onOpenTimer={openTimer} onCreateTrack={createTrack}
          onSetTheme={look.setTheme} onExport={() => void backups.exportFile()} />
      )}
      {trackForm && (
        <TrackForm track={trackForm === 'new' ? undefined : trackForm} categories={categories} onSave={saveTrack} onClose={() => setTrackForm(null)} />
      )}
      {timerOpen && (
        <TimerModal timer={timer} focusToday={focus.value[formatDateKey(now)] ?? 0} onClose={() => setTimerOpen(false)} />
      )}
      {alarmClock.ringing && (
        <AlarmRinging key={alarmClock.ringing.id} title={alarmClock.ringing.title} now={now} settings={alarm.value}
          onStop={alarmClock.stop} onSnooze={alarmClock.later} />
      )}
      {welcome && (
        <WelcomeModal onDone={onWelcome} onRestore={(f) => void backups.importFile(f, synced).then((ok) => ok && finishWelcome())}
          sync={sync} onConnected={onConnected} />
      )}
      <ToastHost />
      <DialogHost />
    </div>
  );
}
