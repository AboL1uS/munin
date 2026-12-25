import { useCallback, useEffect } from 'react';
import { LearningTrack, UserProfile } from '../types';
import { AlarmSettings, loadAlarm } from '../utils/alarm';
import { MuninData } from '../utils/backup';
import { formatDateKey } from '../utils/dates';
import { loadFocus } from '../utils/focus';
import { DEFAULT_PROFILE, parseProfile, parseTracks } from '../utils/parse';
import { closePastDays, loadSchedule, toggleDone } from '../utils/schedule';
import { readJson, STORAGE_KEYS } from '../utils/storage';
import { useStore } from './useStore';

const loadTracks = (): LearningTrack[] => readJson(STORAGE_KEYS.tracks, parseTracks, () => []);
const loadProfile = (): UserProfile =>
  readJson(STORAGE_KEYS.profile, parseProfile, () => ({ ...DEFAULT_PROFILE, joinedAt: Date.now() }));

/** Данные, которые человек заводит сам: график, ветки, профиль, минуты фокуса, будильник */
export function useMuninData(now: Date) {
  const schedule = useStore(STORAGE_KEYS.schedule, loadSchedule);
  const tracks = useStore(STORAGE_KEYS.tracks, loadTracks);
  const profile = useStore(STORAGE_KEYS.profile, loadProfile);
  const focus = useStore(STORAGE_KEYS.focus, loadFocus);
  const alarm = useStore<AlarmSettings>(STORAGE_KEYS.alarm, loadAlarm);

  // В полночь записываем план прошедшего дня: дальше правки графика его не меняют
  const today = formatDateKey(now);
  const { update: updateSchedule } = schedule;
  useEffect(() => {
    updateSchedule((s) => closePastDays(s));
  }, [today, updateSchedule]);

  const markDone = useCallback(
    (dateKey: string, blockId: string) => void updateSchedule((s) => toggleDone(s, dateKey, blockId, true)),
    [updateSchedule]
  );

  const snapshot = () => ({
    profile: profile.get(), tracks: tracks.get(), schedule: schedule.get(), focus: focus.get(), alarm: alarm.get(),
  });

  /** Заменяет только то, что есть в data */
  const restore = (data: Partial<MuninData>) => {
    if (data.schedule) updateSchedule(() => closePastDays(data.schedule!));
    if (data.tracks) tracks.update(() => data.tracks!);
    if (data.profile) profile.update(() => data.profile!);
    if (data.focus) focus.update(() => data.focus!);
    if (data.alarm) alarm.update(() => data.alarm!);
  };

  const isSaved = () => [schedule, tracks, profile, focus].every((store) => store.isSaved());

  return { schedule, tracks, profile, focus, alarm, markDone, snapshot, restore, isSaved };
}

export type Data = ReturnType<typeof useMuninData>;
