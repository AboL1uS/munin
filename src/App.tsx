/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { AlertCircle, Sparkles } from 'lucide-react';
import {
  LearningTrack,
  TopicGroup,
  TaskItem,
  FilterType,
  TrackerStats,
  AppView,
  UserProfile,
  ThemeId,
  ActivityMap,
} from './types';
import { INITIAL_TRACKS, INITIAL_PROFILE } from './data/initialData';
import { THEME_STORAGE_KEY } from './utils/theme';
import { formatDateKey, loadActivityLog, logActivityIncrement, saveActivityLog, stripSampleActivity } from './utils/activity';
import {
  blocksFor,
  emptySchedule,
  hasSavedData,
  loadSchedule,
  exampleSchedule,
  wakeBlock,
  parseKey,
  SCHEDULE_STORAGE_KEY,
  ScheduleState,
  showNotification,
  startOf,
} from './utils/schedule';
import { ALARM_STORAGE_KEY, dateAt, hasAlarm, loadAlarm, nextAlarm } from './utils/alarm';
import { AlarmRinging } from './components/AlarmRinging';
import { createStarterTracks, mergeStarterTracks } from './data/starterTracks';
import { WelcomeModal, WelcomeChoice } from './components/WelcomeModal';
import { checkBackup, LAST_BACKUP_KEY, saveBackup, UpdateInfo } from './utils/backup';
import { parsePlanFile, serializePlan } from './utils/planFile';
import { isAndroidApp, MuninAlarm, syncNativeAlarms } from './utils/nativeAlarm';
import { ScheduleView } from './components/ScheduleView';
import { Navbar } from './components/Navbar';
import { TracksView } from './components/TracksView';
import { ProfileView } from './components/ProfileView';
import { Header } from './components/Header';
import { FilterBar } from './components/FilterBar';
import { TopicCard } from './components/TopicCard';
import { AddTopicModal } from './components/AddTopicModal';
import { AddTrackModal } from './components/AddTrackModal';
import { ResetConfirmModal } from './components/ResetConfirmModal';
import { CommandPalette } from './components/CommandPalette';
import { PomodoroWidget } from './components/PomodoroWidget';
import { ThemeView } from './components/ThemeView';
import { WallpaperLayer } from './components/WallpaperLayer';
import {
  accentVars,
  deleteCustomWallpaper,
  findTemplate,
  loadCustomWallpaper,
  loadWallpaper,
  saveCustomWallpaper,
  saveWallpaper,
  templateVideo,
  wallpaperKind,
  WallpaperSettings,
} from './utils/wallpaper';
import { askConfirm, DialogHost, showMessage } from './components/Dialog';

const TRACKS_STORAGE_KEY = 'study_tracker_tracks_v2';
const STARTER_FLAG_KEY = 'munin_starter_tracks_v2';
const PROFILE_STORAGE_KEY = 'study_tracker_profile_v2';
const ACTIVE_TRACK_STORAGE_KEY = 'study_tracker_active_track_id';
const LEGACY_STORAGE_KEY = 'java_study_tracker_data_v1';
const WELCOME_KEY = 'munin_welcome';

/** Знакомство показываем новому человеку, пока он его не пройдёт */
const needsWelcome = () => {
  try {
    const flag = localStorage.getItem(WELCOME_KEY);
    if (flag === 'pending') return true;
    if (flag === null && !hasSavedData()) {
      localStorage.setItem(WELCOME_KEY, 'pending');
      return true;
    }
  } catch {
    // ignore
  }
  return false;
};

export default function App() {
  const [showWelcome, setShowWelcome] = useState(needsWelcome);
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  useEffect(() => window.munin?.onUpdate?.(setUpdate), []);

  // 1. Theme State
  const [currentTheme, setCurrentTheme] = useState<ThemeId>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved && ['dark', 'light', 'rose', 'navy', 'beige'].includes(saved)) {
        return saved as ThemeId;
      }
    } catch {
      // ignore
    }
    return 'dark';
  });

  // Apply theme to root document
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', currentTheme);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, currentTheme);
    } catch (e) {
      console.error('Error saving theme:', e);
    }
  }, [currentTheme]);

  // 1a. Обои и акцентный цвет (вкладка «Тема»)
  const [wallpaper, setWallpaper] = useState<WallpaperSettings>(() => loadWallpaper());
  const [customUrl, setCustomUrl] = useState<string | null>(null);
  const [autoAccent, setAutoAccent] = useState<string | null>(null);
  const updateWallpaper = (patch: Partial<WallpaperSettings>) => setWallpaper((w) => ({ ...w, ...patch }));

  useEffect(() => saveWallpaper(wallpaper), [wallpaper]);

  // Свой файл лежит в IndexedDB, для показа делаем из него адрес
  useEffect(() => {
    let url: string | null = null;
    void loadCustomWallpaper()
      .then((blob) => {
        if (!blob) return;
        url = URL.createObjectURL(blob);
        setCustomUrl(url);
      })
      .catch((e) => console.error('Не прочитались свои обои:', e));
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, []);

  const template = findTemplate(wallpaper.templateId);
  const wallpaperSrc =
    wallpaper.source === 'template' && template
      ? templateVideo(template.id)
      : wallpaper.source === 'custom' && customUrl
        ? customUrl
        : null;
  const wallpaperMediaKind = wallpaper.source === 'template' ? 'video' : wallpaper.customKind;

  // Цвет из обоев ищем заново при смене обоев
  useEffect(() => setAutoAccent(null), [wallpaperSrc]);

  const accent =
    wallpaper.accentMode === 'custom'
      ? wallpaper.customAccent
      : wallpaper.accentMode === 'template' && wallpaper.source === 'template'
        ? template?.accent ?? null
        : wallpaper.accentMode === 'auto' && wallpaperSrc
          ? autoAccent
          : null;

  useEffect(() => {
    const root = document.documentElement;
    const vars = accent ? accentVars(accent) : null;
    ['--accent', '--accent-hover', '--accent-text'].forEach((k) => root.style.removeProperty(k));
    if (vars) Object.entries(vars).forEach(([k, v]) => root.style.setProperty(k, v));
  }, [accent]);

  useEffect(() => {
    const root = document.documentElement;
    if (wallpaperSrc) {
      root.setAttribute('data-wallpaper', '');
      root.style.setProperty('--glass-a', String(wallpaper.glass / 100));
      root.style.setProperty('--glass-blur', `${wallpaper.blur}px`);
    } else {
      root.removeAttribute('data-wallpaper');
    }
  }, [wallpaperSrc, wallpaper.glass, wallpaper.blur]);

  const handlePickWallpaper = async (file: File) => {
    const kind = wallpaperKind(file);
    if (!kind) {
      void showMessage('Этот файл не подходит. Нужна картинка (JPG, PNG, WebP), гифка или видео (MP4, WebM).');
      return;
    }
    if (file.size > 300 * 1024 * 1024) {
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
    setCustomUrl((old) => {
      if (old) URL.revokeObjectURL(old);
      return URL.createObjectURL(file);
    });
    updateWallpaper({ source: 'custom', customKind: kind, customName: file.name, accentMode: 'auto' });
  };

  const handleRemoveCustomWallpaper = async () => {
    await deleteCustomWallpaper().catch(() => {});
    setCustomUrl((old) => {
      if (old) URL.revokeObjectURL(old);
      return null;
    });
    setWallpaper((w) => ({
      ...w,
      source: w.source === 'custom' ? 'none' : w.source,
      customName: '',
      accentMode: w.source === 'custom' && w.accentMode === 'auto' ? 'theme' : w.accentMode,
    }));
  };

  // 2. Activity / Streak log
  const [activity, setActivity] = useState<ActivityMap>(() => loadActivityLog());

  // 3. Learning tracks state
  const [tracks, setTracks] = useState<LearningTrack[]>(() => {
    try {
      const saved = localStorage.getItem(TRACKS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return localStorage.getItem(STARTER_FLAG_KEY) ? parsed : mergeStarterTracks(parsed);
        }
      }
    } catch (e) {
      console.error('Error loading tracks data:', e);
    }
    return INITIAL_TRACKS;
  });

  // 4. Active track selection
  const [activeTrackId, setActiveTrackId] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(ACTIVE_TRACK_STORAGE_KEY);
      if (saved) return saved;
    } catch {
      // ignore
    }
    return '';
  });

  // 5. User profile state
  const [profile, setProfile] = useState<UserProfile>(() => {
    try {
      const saved = localStorage.getItem(PROFILE_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        return { ...INITIAL_PROFILE, ...parsed };
      }
    } catch (e) {
      console.error('Error loading profile data:', e);
    }
    return INITIAL_PROFILE;
  });

  // 6. Current view
  const [currentView, setCurrentView] = useState<AppView>('schedule');

  // 6a. Schedule
  const [schedule, setSchedule] = useState<ScheduleState>(() => loadSchedule());
  const [now, setNow] = useState(() => new Date());
  const lastCheckRef = useRef(new Date());
  const [alarm, setAlarm] = useState(() => loadAlarm());
  const [ringing, setRinging] = useState<{ dateKey: string; id: string; title: string } | null>(null);
  const [snoozed, setSnoozed] = useState<{ until: number; alarm: NonNullable<typeof ringing> } | null>(null);
  const [focusTarget, setFocusTarget] = useState<{ dateKey: string; id: string; title: string } | null>(null);

  useEffect(() => {
    localStorage.setItem(ALARM_STORAGE_KEY, JSON.stringify(alarm));
  }, [alarm]);

  // Компьютер не засыпает, только если будильник в ближайшие 12 часов
  const upcoming = useMemo(() => nextAlarm(schedule, now), [schedule, now]);
  const keepAwake =
    alarm.enabled &&
    alarm.keepAwake &&
    (Boolean(ringing || snoozed) ||
      Boolean(upcoming && upcoming.at.getTime() - now.getTime() < 12 * 3600000));
  useEffect(() => {
    window.munin?.setPower({ background: alarm.background, keepAwake });
  }, [alarm.background, keepAwake]);

  useEffect(() => {
    if (snoozed && now.getTime() >= snoozed.until) {
      setRinging(snoozed.alarm);
      setSnoozed(null);
    }
  }, [now, snoozed]);

  // Идемпотентно: повторный вызов не снимает галочку
  const markScheduleDone = (dateKey: string, blockId: string) => {
    if (!schedule.done[dateKey]?.includes(blockId)) handleToggleSchedule(dateKey, blockId);
  };

  // Android: звонит телефон. Отдаём ему список звонков при каждой правке графика или настроек
  useEffect(() => {
    if (!isAndroidApp) return;
    syncNativeAlarms(schedule, alarm).catch((e) => console.error('Alarm sync failed:', e));
  }, [schedule, alarm]);

  // «Встал» на телефоне отмечает дело в графике, даже если Munin был закрыт
  // Несколько событий подряд: каждое считаем от свежего состояния, а не от старого schedule
  const scheduleRef = useRef(schedule);
  scheduleRef.current = schedule;
  const phoneDoneRef = useRef(new Set<string>());
  const markDoneFromPhone = (dateKey: string, blockId: string) => {
    const key = `${dateKey}|${blockId}`;
    if (scheduleRef.current.done[dateKey]?.includes(blockId) || phoneDoneRef.current.has(key)) return;
    phoneDoneRef.current.add(key);
    setSchedule((prev) => {
      const done = prev.done[dateKey] || [];
      if (done.includes(blockId)) return prev;
      return {
        ...prev,
        totals: {
          ...prev.totals,
          [dateKey]: prev.totals?.[dateKey] && dateKey < formatDateKey(new Date())
            ? prev.totals[dateKey]
            : blocksFor(prev, parseKey(dateKey)).length,
        },
        done: { ...prev.done, [dateKey]: [...done, blockId] },
      };
    });
    if (dateKey === formatDateKey(new Date())) setActivity(logActivityIncrement(1));
  };
  const markDoneRef = useRef(markDoneFromPhone);
  markDoneRef.current = markDoneFromPhone;
  useEffect(() => {
    if (!isAndroidApp) return;
    const pull = () =>
      void MuninAlarm.consumeEvents().then(({ events }) =>
        events.forEach((e) => e.type === 'done' && e.blockId && markDoneRef.current(e.dateKey, e.blockId))
      );
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        pull();
        setNow(new Date());
      }
    };
    pull();
    void MuninAlarm.requestNotifications().catch(() => {});
    const listener = MuninAlarm.addListener('alarmEvent', pull);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      void listener.then((l) => l.remove());
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(SCHEDULE_STORAGE_KEY, JSON.stringify(schedule));
    } catch (e) {
      console.error('Error saving schedule:', e);
    }
  }, [schedule]);

  // Notify about every block that started since the last check (max 10 min ago, e.g. after sleep)
  useEffect(() => {
    const timer = setInterval(() => {
      const current = new Date();
      const since = Math.max(lastCheckRef.current.getTime(), current.getTime() - 10 * 60000);
      lastCheckRef.current = current;
      setNow(current);
      const done = schedule.done[formatDateKey(current)] || [];
      blocksFor(schedule, current).forEach((b) => {
        const start = startOf(schedule, b);
        const at = dateAt(current, start);
        if (at.getTime() <= since || at > current || done.includes(b.id)) return;
        if (alarm.enabled && hasAlarm(b) && !isAndroidApp) {
          setRinging({ dateKey: formatDateKey(current), id: b.id, title: b.title });
        }
        if (schedule.notify) {
          showNotification(b.title, `${start} · пора начинать`);
        }
      });
    }, 5000);
    return () => clearInterval(timer);
  }, [schedule, alarm.enabled]);

  const handleToggleSchedule = (dateKey: string, blockId: string) => {
    const done = schedule.done[dateKey] || [];
    const wasDone = done.includes(blockId);
    setSchedule((prev) => ({
      ...prev,
      totals: {
        ...prev.totals,
        [dateKey]: prev.totals?.[dateKey] && dateKey < formatDateKey(new Date())
          ? prev.totals[dateKey]
          : blocksFor(prev, parseKey(dateKey)).length,
      },
      done: {
        ...prev.done,
        [dateKey]: wasDone ? done.filter((id) => id !== blockId) : [...done, blockId],
      },
    }));
    if (dateKey === formatDateKey(new Date())) {
      setActivity(logActivityIncrement(wasDone ? -1 : 1));
    }
  };

  // Mark a roadmap step right from the schedule
  const handleToggleTrackTask = (trackId: string, taskId: string) => {
    setTracks((prev) =>
      prev.map((track) =>
        track.id !== trackId
          ? track
          : {
              ...track,
              updatedAt: Date.now(),
              topics: track.topics.map((topic) => ({
                ...topic,
                tasks: topic.tasks.map((t) => (t.id === taskId ? { ...t, completed: !t.completed } : t)),
              })),
            }
      )
    );
  };

  // 7. Filters & search
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<FilterType>('all');
  const [quickTaskText, setQuickTaskText] = useState('');

  // 8. Modals & Widgets state
  const [isAddTrackModalOpen, setIsAddTrackModalOpen] = useState(false);
  const [isAddTopicModalOpen, setIsAddTopicModalOpen] = useState(false);
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [isPomodoroOpen, setIsPomodoroOpen] = useState(false);

  // Global Ctrl+K shortcut
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Sync state to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(TRACKS_STORAGE_KEY, JSON.stringify(tracks));
      localStorage.setItem(STARTER_FLAG_KEY, '1');
    } catch (e) {
      console.error('Error saving tracks:', e);
    }
  }, [tracks]);

  useEffect(() => {
    try {
      localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
    } catch (e) {
      console.error('Error saving profile:', e);
    }
  }, [profile]);

  useEffect(() => {
    try {
      localStorage.setItem(ACTIVE_TRACK_STORAGE_KEY, activeTrackId);
    } catch (e) {
      console.error('Error saving active track id:', e);
    }
  }, [activeTrackId]);

  // Derive active track safely
  const activeTrack = useMemo(() => {
    if (tracks.length === 0) return null;
    return tracks.find((t) => t.id === activeTrackId) || tracks[0] || null;
  }, [tracks, activeTrackId]);

  // Keep view consistent if active track is deleted or unavailable
  useEffect(() => {
    if (currentView === 'track_detail' && !activeTrack) {
      setCurrentView('tracks');
    }
  }, [currentView, activeTrack]);

  // Overall statistics for all tracks
  const globalStats = useMemo(() => {
    const totalTasks = tracks.reduce(
      (acc, t) => acc + t.topics.reduce((sub, topic) => sub + topic.tasks.length, 0),
      0
    );
    const completedTasks = tracks.reduce(
      (acc, t) =>
        acc +
        t.topics.reduce(
          (sub, topic) => sub + topic.tasks.filter((task) => task.completed).length,
          0
        ),
      0
    );
    const percentage = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;
    return { totalTasks, completedTasks, percentage };
  }, [tracks]);

  // Active track specific statistics
  const activeTrackStats: TrackerStats = useMemo(() => {
    if (!activeTrack) {
      return { totalTopics: 0, completedTopics: 0, totalTasks: 0, completedTasks: 0, percentage: 0 };
    }
    const topics = activeTrack.topics;
    const totalTopics = topics.length;
    let totalTasks = 0;
    let completedTasks = 0;
    let completedTopics = 0;

    topics.forEach((topic) => {
      const tTasks = topic.tasks.length;
      const tCompleted = topic.tasks.filter((t) => t.completed).length;
      totalTasks += tTasks;
      completedTasks += tCompleted;
      if (tTasks > 0 && tCompleted === tTasks) {
        completedTopics += 1;
      }
    });

    const percentage = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

    return {
      totalTopics,
      completedTopics,
      totalTasks,
      completedTasks,
      percentage,
    };
  }, [activeTrack]);

  // Filter counts for active track
  const filterCounts = useMemo(() => {
    if (!activeTrack) return { all: 0, inProgress: 0, completed: 0 };
    const topics = activeTrack.topics;
    let inProgress = 0;
    let completed = 0;

    topics.forEach((topic) => {
      const tTasks = topic.tasks.length;
      const tCompleted = topic.tasks.filter((t) => t.completed).length;
      if (tTasks > 0 && tCompleted === tTasks) {
        completed += 1;
      } else {
        inProgress += 1;
      }
    });

    return {
      all: topics.length,
      inProgress,
      completed,
    };
  }, [activeTrack]);

  // Filtered topics for active track
  const filteredTopics = useMemo(() => {
    if (!activeTrack) return [];
    let list = [...activeTrack.topics];

    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      list = list.filter((topic) => {
        const titleMatch = topic.title.toLowerCase().includes(query);
        const taskMatch = topic.tasks.some((t) => t.title.toLowerCase().includes(query));
        return titleMatch || taskMatch;
      });
    }

    if (filter === 'completed') {
      list = list.filter(
        (topic) => topic.tasks.length > 0 && topic.tasks.every((t) => t.completed)
      );
    } else if (filter === 'in_progress') {
      list = list.filter(
        (topic) => topic.tasks.length === 0 || topic.tasks.some((t) => !t.completed)
      );
    }

    return list;
  }, [activeTrack, searchQuery, filter]);

  const allCollapsed = useMemo(() => {
    if (!activeTrack || activeTrack.topics.length === 0) return false;
    return activeTrack.topics.every((t) => t.isCollapsed);
  }, [activeTrack]);

  // Helper to update topics inside the active track
  const updateActiveTrackTopics = useCallback(
    (updater: (prevTopics: TopicGroup[]) => TopicGroup[]) => {
      if (!activeTrack) return;
      setTracks((prev) =>
        prev.map((track) => {
          if (track.id === activeTrack.id) {
            return {
              ...track,
              topics: updater(track.topics),
              updatedAt: Date.now(),
            };
          }
          return track;
        })
      );
    },
    [activeTrack]
  );

  // --- Track Management Handlers ---
  const handleSelectTrack = (trackId: string) => {
    setActiveTrackId(trackId);
    setCurrentView('track_detail');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAddTrack = (
    title: string,
    category: string,
    description: string,
    initialTopics?: TopicGroup[]
  ) => {
    const newTrackId = `track-${Date.now()}`;
    const newTrack: LearningTrack = {
      id: newTrackId,
      title,
      category,
      description,
      topics: initialTopics || [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    setTracks((prev) => [...prev, newTrack]);
    setActiveTrackId(newTrackId);
    setCurrentView('track_detail');
  };

  const handleDeleteTrack = (trackId: string) => {
    setTracks((prev) => {
      const remaining = prev.filter((t) => t.id !== trackId);
      if (activeTrackId === trackId) {
        if (remaining.length > 0) {
          setActiveTrackId(remaining[0].id);
        } else {
          setActiveTrackId('');
          setCurrentView('tracks');
        }
      }
      return remaining;
    });
  };

  const handleEditTrack = (trackId: string, newTitle: string, newDescription: string) => {
    setTracks((prev) =>
      prev.map((t) =>
        t.id === trackId
          ? { ...t, title: newTitle, description: newDescription, updatedAt: Date.now() }
          : t
      )
    );
  };

  // --- Profile Handlers ---
  const handleUpdateProfile = (updated: Partial<UserProfile>) => {
    setProfile((prev) => ({ ...prev, ...updated }));
  };

  // --- Topic & Task Handlers (within Active Track) ---
  const handleToggleTask = (topicId: string, taskId: string) => {
    let nowCompleted = false;
    updateActiveTrackTopics((prev) =>
      prev.map((topic) => {
        if (topic.id !== topicId) return topic;
        return {
          ...topic,
          tasks: topic.tasks.map((task) => {
            if (task.id === taskId) {
              const nextVal = !task.completed;
              nowCompleted = nextVal;
              return { ...task, completed: nextVal };
            }
            return task;
          }),
        };
      })
    );

    // If marked completed, increment activity streak
    if (nowCompleted) {
      const updatedActivity = logActivityIncrement(1);
      setActivity(updatedActivity);
    }
  };

  const handleDeleteTask = (topicId: string, taskId: string) => {
    updateActiveTrackTopics((prev) =>
      prev.map((topic) => {
        if (topic.id !== topicId) return topic;
        return {
          ...topic,
          tasks: topic.tasks.filter((task) => task.id !== taskId),
        };
      })
    );
  };

  const handleEditTask = (topicId: string, taskId: string, newTitle: string) => {
    updateActiveTrackTopics((prev) =>
      prev.map((topic) => {
        if (topic.id !== topicId) return topic;
        return {
          ...topic,
          tasks: topic.tasks.map((task) =>
            task.id === taskId ? { ...task, title: newTitle } : task
          ),
        };
      })
    );
  };

  const handleAddTask = (topicId: string, title: string) => {
    const newTask: TaskItem = {
      id: `task-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
      title,
      completed: false,
      createdAt: Date.now(),
    };

    updateActiveTrackTopics((prev) =>
      prev.map((topic) => {
        if (topic.id !== topicId) return topic;
        return {
          ...topic,
          tasks: [...topic.tasks, newTask],
        };
      })
    );
  };

  const handleToggleTopicAllTasks = (topicId: string) => {
    let markedSome = false;
    updateActiveTrackTopics((prev) =>
      prev.map((topic) => {
        if (topic.id !== topicId) return topic;
        const allDone = topic.tasks.length > 0 && topic.tasks.every((t) => t.completed);
        if (!allDone) markedSome = true;
        return {
          ...topic,
          tasks: topic.tasks.map((t) => ({ ...t, completed: !allDone })),
        };
      })
    );

    if (markedSome) {
      const updatedActivity = logActivityIncrement(2);
      setActivity(updatedActivity);
    }
  };

  const handleDeleteTopic = (topicId: string) => {
    updateActiveTrackTopics((prev) => prev.filter((t) => t.id !== topicId));
  };

  const handleEditTopicTitle = (topicId: string, newTitle: string) => {
    updateActiveTrackTopics((prev) =>
      prev.map((topic) => (topic.id === topicId ? { ...topic, title: newTitle } : topic))
    );
  };

  const handleToggleCollapse = (topicId: string) => {
    updateActiveTrackTopics((prev) =>
      prev.map((topic) =>
        topic.id === topicId ? { ...topic, isCollapsed: !topic.isCollapsed } : topic
      )
    );
  };

  const handleToggleAllCollapsed = () => {
    const targetState = !allCollapsed;
    updateActiveTrackTopics((prev) =>
      prev.map((t) => ({
        ...t,
        isCollapsed: targetState,
      }))
    );
  };

  const handleAddTopic = (title: string, initialTaskTitles: string[]) => {
    const newTopic: TopicGroup = {
      id: `topic-${Date.now()}`,
      title,
      tasks: initialTaskTitles.map((taskTitle, idx) => ({
        id: `task-${Date.now()}-${idx}`,
        title: taskTitle,
        completed: false,
        createdAt: Date.now() + idx,
      })),
      isCollapsed: false,
    };
    updateActiveTrackTopics((prev) => [...prev, newTopic]);
  };

  const handleQuickAddObjective = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = quickTaskText.trim();
    if (!clean || !activeTrack) return;

    if (activeTrack.topics.length === 0) {
      handleAddTopic('ТЕМА 1: Начало практики', [clean]);
    } else {
      const lastTopic = activeTrack.topics[activeTrack.topics.length - 1];
      handleAddTask(lastTopic.id, clean);
    }
    setQuickTaskText('');
  };

  // Pomodoro completed handler
  const handlePomodoroFocusCompleted = () => {
    if (focusTarget) {
      markScheduleDone(focusTarget.dateKey, focusTarget.id);
      setFocusTarget(null);
      return;
    }
    const updated = logActivityIncrement(1);
    setActivity(updated);
  };

  // Reset current active track topics or factory reset
  const handleResetCurrentTrack = () => {
    if (!activeTrack) return;
    updateActiveTrackTopics((prev) =>
      prev.map((t) => ({
        ...t,
        tasks: t.tasks.map((task) => ({ ...task, completed: false })),
      }))
    );
  };

  // Полный сброс: сначала копия, потом чистый старт со знакомством
  const handleResetAllData = async () => {
    await saveBackup(buildBackup(), 'before-reset');
    localStorage.clear();
    localStorage.setItem(WELCOME_KEY, 'pending');
    window.location.reload();
  };

  const handleWelcome = (c: WelcomeChoice) => {
    setProfile({ ...INITIAL_PROFILE, name: c.name || INITIAL_PROFILE.name, joinedAt: Date.now() });
    setTracks(c.starterTracks ? createStarterTracks() : []);
    setSchedule(
      c.template
        ? exampleSchedule()
        : { ...emptySchedule(), blocks: c.wake ? [wakeBlock(c.wake)] : [] }
    );
    localStorage.setItem(WELCOME_KEY, 'done');
    welcomedNow.current = true;
    setShowWelcome(false);
    setCurrentView('schedule');
  };

  // Backup export / import
  const buildBackup = () =>
    JSON.stringify(
      {
        appName: 'Munin',
        version: 4,
        exportedAt: new Date().toISOString(),
        theme: currentTheme,
        wallpaper,
        activity,
        profile,
        tracks,
        schedule,
        alarm,
      },
      null,
      2
    );

  // Раз в день копия в «Документы/Munin» (только в приложении)
  const todayKey = formatDateKey(now);
  useEffect(() => {
    if (showWelcome || !window.munin?.saveBackup) return;
    if (localStorage.getItem(LAST_BACKUP_KEY) === todayKey) return;
    void saveBackup(buildBackup(), 'daily').then((path) => {
      if (path) localStorage.setItem(LAST_BACKUP_KEY, todayKey);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todayKey, showWelcome]);

  // Файл плана «Документы/Munin/plan.json»: Munin пишет его сам и подхватывает чужие правки
  const planRef = useRef({ tracks, schedule });
  planRef.current = { tracks, schedule };
  const backupRef = useRef(buildBackup);
  backupRef.current = buildBackup;
  const planFileReady = useRef(false);
  const welcomedNow = useRef(false);
  const currentPlanJson = () => serializePlan(planRef.current.tracks, planRef.current.schedule);

  const applyPlanFile = useCallback(async (json: string) => {
    const { tracks: t, schedule: s } = planRef.current;
    const next = parsePlanFile(json, { tracks: t, blocks: s.blocks, categories: s.categories ?? [] });
    if (!next) {
      console.error('plan.json: файл не похож на план Munin, пропускаю');
      return;
    }
    if (serializePlan(next.tracks, next) === serializePlan(t, s)) return;
    await saveBackup(backupRef.current(), 'before-file');
    setTracks(next.tracks);
    setSchedule((prev) => ({ ...prev, blocks: next.blocks, categories: next.categories }));
  }, []);

  useEffect(() => {
    const api = window.munin;
    if (showWelcome || planFileReady.current || !api?.readPlanFile) return;
    if (welcomedNow.current) {
      // После знакомства или сброса старый файл не нужен: его перезапишет новый план
      planFileReady.current = true;
      api.writePlanFile?.(currentPlanJson());
      return;
    }
    void api.readPlanFile().then(async (json) => {
      if (json) await applyPlanFile(json);
      planFileReady.current = true;
      api.writePlanFile?.(currentPlanJson());
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showWelcome, applyPlanFile]);

  useEffect(() => window.munin?.onPlanFile?.((json) => void applyPlanFile(json)), [applyPlanFile]);

  useEffect(() => {
    if (planFileReady.current) window.munin?.writePlanFile?.(serializePlan(tracks, schedule));
  }, [tracks, schedule.blocks, schedule.categories]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleExportData = () => {
    const blob = new Blob([buildBackup()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `munin-backup-${formatDateKey(new Date())}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportData = async (jsonString: string) => {
    let data;
    try {
      data = JSON.parse(jsonString);
    } catch {
      void showMessage('Не получилось прочитать файл: это не JSON.');
      return;
    }
    const check = checkBackup(data);
    if ('error' in check) {
      void showMessage(`${check.error} Ничего не изменилось.`);
      return;
    }
    // Старый файл без графика дополняет данные, новый заменяет их целиком
    const isFull = check.blocks !== null;
    const what = isFull
      ? `Текущие данные заменятся: веток в файле ${check.tracks}, дел в графике ${check.blocks}.`
      : `Добавятся ветки из файла: ${check.tracks}.`;
    if (!(await askConfirm(`${what}\nПеред этим Munin сохранит копию текущих данных.`, 'Восстановить'))) return;
    await saveBackup(buildBackup(), 'before-import');

    setTracks((prev) =>
      isFull
        ? data.tracks
        : [...data.tracks, ...prev.filter((t) => !data.tracks.some((d: LearningTrack) => d.id === t.id))]
    );
    if (data.profile) setProfile({ ...INITIAL_PROFILE, ...data.profile });
    if (data.theme && ['dark', 'light', 'rose', 'navy', 'beige'].includes(data.theme)) {
      setCurrentTheme(data.theme);
    }
    if (data.wallpaper && typeof data.wallpaper === 'object') {
      // Свой файл в копию не попадает: если его здесь нет, обои выключатся сами
      setWallpaper({ ...loadWallpaper(), ...data.wallpaper });
    }
    if (data.activity) {
      const imported = stripSampleActivity(data.activity);
      const merged = isFull ? imported : { ...activity, ...imported };
      setActivity(merged);
      saveActivityLog(merged);
    }
    if (isFull) setSchedule({ ...emptySchedule(), ...data.schedule });
    if (data.alarm) setAlarm((prev) => ({ ...prev, ...data.alarm }));
    void showMessage('Готово, данные восстановлены.');
  };

  return (
    <div className="min-h-screen bg-[var(--bg-main)] text-[var(--text-main)] font-sans flex flex-col selection:bg-[var(--accent)] selection:text-[var(--accent-text)] transition-colors">
      {wallpaperSrc && (
        <WallpaperLayer
          src={wallpaperSrc}
          kind={wallpaperMediaKind}
          dim={wallpaper.dim}
          still={wallpaper.still}
          wantAccent={wallpaper.accentMode === 'auto'}
          onAccent={setAutoAccent}
        />
      )}

      {/* Universal Clean Navbar */}
      <Navbar
        currentView={currentView}
        onSelectView={setCurrentView}
        activeTrack={activeTrack}
        tracksCount={tracks.length}
        profile={profile}
        overallPercent={globalStats.percentage}
        onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
        onOpenPomodoro={() => setIsPomodoroOpen(true)}
      />

      {/* Main Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-8 py-5 sm:py-8 flex flex-col">
        {currentView === 'schedule' && (
          <ScheduleView
            schedule={schedule}
            now={now}
            onChange={setSchedule}
            onToggle={handleToggleSchedule}
            onStartTimer={(target) => {
              setFocusTarget(target);
              setIsPomodoroOpen(true);
            }}
            alarm={alarm}
            onAlarmChange={setAlarm}
            nextAlarmAt={upcoming?.at ?? null}
            tracks={tracks}
            onToggleTrackTask={handleToggleTrackTask}
            onOpenTrack={handleSelectTrack}
          />
        )}

        {/* VIEW 1: All Learning Tracks (Dashboard / Branches Menu) */}
        {currentView === 'tracks' && (
          <TracksView
            tracks={tracks}
            onSelectTrack={handleSelectTrack}
            onOpenAddTrackModal={() => setIsAddTrackModalOpen(true)}
            onDeleteTrack={handleDeleteTrack}
            onEditTrack={handleEditTrack}
          />
        )}

        {/* VIEW 2: Active Track Detail Roadmap */}
        {currentView === 'track_detail' && activeTrack && (
          <div className="flex-1 flex flex-col animate-fadeIn">
            {/* Header */}
            <Header
              activeTrackTitle={activeTrack.title}
              activeTrackCategory={activeTrack.category}
              activeTrackDescription={activeTrack.description}
              onBackToTracks={() => setCurrentView('tracks')}
              stats={activeTrackStats}
              allCollapsed={allCollapsed}
              onToggleAllCollapsed={handleToggleAllCollapsed}
              onResetToDefault={() => setIsResetModalOpen(true)}
              onOpenAddTopic={() => setIsAddTopicModalOpen(true)}
            />

            {/* Filter & Search Bar */}
            <FilterBar
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              filter={filter}
              onFilterChange={setFilter}
              counts={filterCounts}
            />

            {/* Milestone Banner if Track is 100% completed */}
            {activeTrackStats.totalTasks > 0 &&
              activeTrackStats.completedTasks === activeTrackStats.totalTasks && (
                <div className="mb-8 p-6 rounded-3xl bg-[var(--bg-card)] border border-[var(--border-card)] text-[var(--text-main)] flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
                  <div className="flex items-center gap-3.5">
                    <div className="w-10 h-10 rounded-full bg-[var(--accent)] text-[var(--accent-text)] flex items-center justify-center font-bold shadow-xs">
                      <Sparkles className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-base font-medium tracking-tight text-[var(--text-main)]">
                        {activeTrack.title} — 100% Освоено!
                      </h3>
                      <p className="text-xs text-[var(--text-muted)] mt-0.5">
                        Все этапы и практические задания в этой ветке успешно завершены.
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => setIsAddTopicModalOpen(true)}
                    className="bg-[var(--accent)] text-[var(--accent-text)] text-xs font-bold uppercase tracking-widest px-6 py-2.5 rounded-full hover:opacity-90 transition-colors self-start sm:self-auto shadow-xs"
                  >
                    Новая тема
                  </button>
                </div>
              )}

            {/* Topics responsive grid */}
            <div className="flex-1">
              {filteredTopics.length === 0 ? (
                <div className="text-center py-20 px-4 rounded-3xl bg-[var(--bg-card)] border border-[var(--border-card)]">
                  <AlertCircle className="w-6 h-6 text-[var(--text-muted)] mx-auto mb-2" />
                  <p className="text-[var(--text-main)] font-light text-sm">Ничего не найдено</p>
                  <p className="text-[var(--text-muted)] text-xs mt-1">
                    {searchQuery
                      ? `По запросу «${searchQuery}» совпадений нет.`
                      : 'Нет тем, соответствующих выбранному фильтру.'}
                  </p>
                  {searchQuery && (
                    <button
                      onClick={() => setSearchQuery('')}
                      className="mt-4 px-4 py-1.5 text-xs uppercase tracking-wider font-semibold rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] text-[var(--text-main)] border border-[var(--border-subtle)] transition-colors"
                    >
                      Сбросить поиск
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-8 items-start">
                  {filteredTopics.map((topic) => (
                    <TopicCard
                      key={topic.id}
                      topic={topic}
                      onToggleTask={handleToggleTask}
                      onDeleteTask={handleDeleteTask}
                      onEditTask={handleEditTask}
                      onAddTask={handleAddTask}
                      onToggleTopicAllTasks={handleToggleTopicAllTasks}
                      onDeleteTopic={handleDeleteTopic}
                      onEditTopicTitle={handleEditTopicTitle}
                      onToggleCollapse={handleToggleCollapse}
                    />
                  ))}
                </div>
              )}
            </div>

            {/* Quick Add Objective Bar */}
            <footer className="mt-12 flex flex-col sm:flex-row items-stretch sm:items-center gap-3 sm:gap-4 bg-[var(--bg-card)] p-2 sm:pl-6 rounded-3xl border border-[var(--border-card)] shadow-lg transition-colors">
              <form onSubmit={handleQuickAddObjective} className="flex-1 flex items-center">
                <input
                  type="text"
                  value={quickTaskText}
                  onChange={(e) => setQuickTaskText(e.target.value)}
                  placeholder={`Добавить практическую задачу в «${activeTrack.title}»...`}
                  className="bg-transparent flex-1 px-3 sm:px-0 text-xs sm:text-sm text-[var(--text-main)] outline-none placeholder:text-[var(--text-subtle)]"
                />
              </form>
              <div className="flex items-center gap-2 justify-end">
                <button
                  type="button"
                  onClick={handleQuickAddObjective}
                  disabled={!quickTaskText.trim()}
                  className="bg-[var(--accent)] disabled:opacity-30 text-[var(--accent-text)] text-xs font-bold uppercase tracking-widest px-6 py-2.5 rounded-full hover:opacity-90 transition-colors shadow-xs"
                >
                  Добавить
                </button>
                <button
                  type="button"
                  id="add-topic-bottom-btn"
                  onClick={() => setIsAddTopicModalOpen(true)}
                  className="bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] text-[var(--text-main)] border border-[var(--border-subtle)] text-xs font-semibold uppercase tracking-wider px-4 py-2.5 rounded-full transition-colors whitespace-nowrap"
                >
                  + Тема
                </button>
              </div>
            </footer>
          </div>
        )}

        {currentView === 'theme' && (
          <ThemeView
            currentTheme={currentTheme}
            onSetTheme={setCurrentTheme}
            wallpaper={wallpaper}
            onChange={updateWallpaper}
            customUrl={customUrl}
            onPickFile={(f) => void handlePickWallpaper(f)}
            onRemoveCustom={() => void handleRemoveCustomWallpaper()}
            autoAccent={autoAccent}
          />
        )}

        {/* VIEW 3: Student Profile */}
        {currentView === 'profile' && (
          <ProfileView
            profile={profile}
            tracks={tracks}
            activity={activity}
            schedule={schedule}
            now={now}
            onUpdateProfile={handleUpdateProfile}
            onSelectTrack={handleSelectTrack}
            onExportData={handleExportData}
            onImportData={handleImportData}
            onOpenResetModal={() => setIsResetModalOpen(true)}
          />
        )}
      </main>

      {/* Global Command Palette (Ctrl+K) */}
      <CommandPalette
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        tracks={tracks}
        onSelectTrack={handleSelectTrack}
        onSelectView={setCurrentView}
        onOpenPomodoro={() => setIsPomodoroOpen(true)}
        onSetTheme={setCurrentTheme}
        onExportData={handleExportData}
      />

      {/* Pomodoro Focus Timer */}
      <PomodoroWidget
        isOpen={isPomodoroOpen}
        target={focusTarget}
        onClose={() => setIsPomodoroOpen(false)}
        onFocusSessionCompleted={handlePomodoroFocusCompleted}
        volume={alarm.volume}
        onRequestOpen={() => setIsPomodoroOpen(true)}
      />

      {ringing && (
        <AlarmRinging
          title={ringing.title}
          time={now.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}
          settings={alarm}
          onStop={() => {
            markScheduleDone(ringing.dateKey, ringing.id);
            setRinging(null);
          }}
          onSnooze={() => {
            setSnoozed({ until: Date.now() + 5 * 60000, alarm: ringing });
            setRinging(null);
          }}
        />
      )}


      {/* Modals */}
      <AddTrackModal
        isOpen={isAddTrackModalOpen}
        onClose={() => setIsAddTrackModalOpen(false)}
        onAddTrack={handleAddTrack}
      />

      {activeTrack && (
        <AddTopicModal
          isOpen={isAddTopicModalOpen}
          onClose={() => setIsAddTopicModalOpen(false)}
          onAddTopic={handleAddTopic}
          currentTopicCount={activeTrack.topics.length}
        />
      )}

      <ResetConfirmModal
        isOpen={isResetModalOpen}
        onClose={() => setIsResetModalOpen(false)}
        onConfirm={currentView === 'profile' ? handleResetAllData : handleResetCurrentTrack}
        message={
          currentView === 'profile'
            ? 'Удалится всё: график, ветки, профиль и будильник, и Munin начнёт с чистого листа. Перед этим он сохранит копию в «Документы/Munin».'
            : undefined
        }
      />

      {showWelcome && <WelcomeModal onDone={handleWelcome} />}
      <DialogHost />

      {update && (
        <div className="fixed bottom-4 left-4 z-50 flex items-center gap-3 px-4 py-3 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-card)] shadow-2xl text-sm">
          <span>Вышла новая версия Munin {update.version}</span>
          <button
            onClick={() => window.munin?.installUpdate?.()}
            className="px-3 py-1 rounded-full bg-[var(--accent)] text-[var(--accent-text)] text-xs font-semibold"
          >
            {update.state === 'downloaded' ? 'Перезапустить и обновить' : 'Скачать'}
          </button>
          <button onClick={() => setUpdate(null)} className="text-xs text-[var(--text-muted)]">
            Потом
          </button>
        </div>
      )}
    </div>
  );
}
