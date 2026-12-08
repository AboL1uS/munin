import React, { useState, useEffect, useRef } from 'react';
import { PomodoroMode } from '../types';
import { getTodayKey } from '../utils/activity';
import { showNotification } from '../utils/schedule';
import { AlarmSound, playAlarm, SOUND_NAMES } from '../utils/alarm';
import { Play, Pause, RotateCcw, Sparkles, X, Plus, Minus, Volume2 } from 'lucide-react';

type TimerSound = AlarmSound | 'none';
const SOUND_KEY = 'munin_timer_sound';
const loadSound = (): TimerSound => (localStorage.getItem(SOUND_KEY) as TimerSound) || 'soft';

/** Короткий сигнал выбранным звуком: несколько секунд, без резкого старта */
const playTimerSound = (sound: TimerSound, volume: number, seconds = 4) => {
  if (sound === 'none') return () => {};
  const stop = playAlarm(
    { enabled: true, sound, volume, background: false, keepAwake: false },
    true
  );
  const timer = setTimeout(stop, seconds * 1000);
  return () => {
    clearTimeout(timer);
    stop();
  };
};

interface PomodoroWidgetProps {
  isOpen: boolean;
  /** Дело из графика: таймер стартует сразу и в конце ставит галочку */
  target: { title: string } | null;
  onClose: () => void;
  onFocusSessionCompleted: () => void;
  /** Громкость из настроек будильника, 10–100 */
  volume: number;
  /** Таймер закончился, а окно закрыто: показать его */
  onRequestOpen: () => void;
}

const MODE_DURATIONS: Record<PomodoroMode, number> = {
  focus: 25 * 60,
  short_break: 5 * 60,
  long_break: 15 * 60,
};

export const PomodoroWidget: React.FC<PomodoroWidgetProps> = ({
  isOpen,
  target,
  onClose,
  onFocusSessionCompleted,
  volume,
  onRequestOpen,
}) => {
  const [sound, setSound] = useState<TimerSound>(loadSound);
  /** Чем закончился отсчёт: показываем спокойный экран вместо автопереключения */
  const [finished, setFinished] = useState<PomodoroMode | null>(null);
  const stopSoundRef = useRef<() => void>(() => {});
  const openRef = useRef(onRequestOpen);
  openRef.current = onRequestOpen;
  const soundRef = useRef({ sound, volume });
  soundRef.current = { sound, volume };
  const [mode, setMode] = useState<PomodoroMode>('focus');
  const [timeLeft, setTimeLeft] = useState(MODE_DURATIONS.focus);
  const [isRunning, setIsRunning] = useState(false);
  const [completedSessions, setCompletedSessions] = useState(() => {
    try {
      // Счётчик только за сегодня
      if (localStorage.getItem('munin_pomodoro_date') !== getTodayKey()) return 0;
      return parseInt(localStorage.getItem('odin_pomodoro_completed_today') || '0', 10);
    } catch {
      return 0;
    }
  });

  const lastTickRef = useRef<number>(Date.now());
  // Через ref, чтобы перерисовка приложения не сбивала отсчёт
  const onCompletedRef = useRef(onFocusSessionCompleted);
  onCompletedRef.current = onFocusSessionCompleted;

  useEffect(() => {
    if (!target) return;
    setFinished(null);
    setMode('focus');
    setTimeLeft(MODE_DURATIONS.focus);
    setIsRunning(true);
  }, [target]);

  // Switch mode
  const switchMode = (newMode: PomodoroMode, start = false) => {
    stopSoundRef.current();
    setFinished(null);
    setIsRunning(start);
    setMode(newMode);
    setTimeLeft(MODE_DURATIONS[newMode]);
  };

  // Adjust time (+/- 5 minutes)
  const adjustMinutes = (deltaMinutes: number) => {
    setTimeLeft((prev) => Math.max(60, prev + deltaMinutes * 60));
  };

  // Reset current timer
  const resetTimer = () => {
    setIsRunning(false);
    setTimeLeft(MODE_DURATIONS[mode]);
  };

  // Timer loop with drift correction
  useEffect(() => {
    if (!isRunning) return;

    lastTickRef.current = Date.now();
    const interval = setInterval(() => {
      const now = Date.now();
      const deltaSeconds = Math.round((now - lastTickRef.current) / 1000);
      lastTickRef.current = now;

      setTimeLeft((prev) => {
        const nextTime = prev - deltaSeconds;
        if (nextTime <= 0) {
          // Отсчёт закончился: тихий сигнал, остановка и выбор, что дальше
          setIsRunning(false);
          setFinished(mode);
          stopSoundRef.current = playTimerSound(soundRef.current.sound, soundRef.current.volume);
          showNotification('Munin', mode === 'focus' ? 'Фокус закончен. Отдохнёшь?' : 'Перерыв закончен');
          openRef.current();
          if (mode === 'focus') {
            onCompletedRef.current();
            setCompletedSessions((c) => {
              const updated = c + 1;
              try {
                localStorage.setItem('munin_pomodoro_date', getTodayKey());
                localStorage.setItem('odin_pomodoro_completed_today', updated.toString());
              } catch {
                // ignore
              }
              return updated;
            });
          }
          return 0;
        }
        return nextTime;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [isRunning, mode]);

  // Sync document title while running
  useEffect(() => {
    if (isRunning) {
      const m = Math.floor(timeLeft / 60);
      const s = String(timeLeft % 60).padStart(2, '0');
      const modeLabel = mode === 'focus' ? 'Фокус' : 'Отдых';
      document.title = `(${m}:${s}) ${modeLabel} — Munin`;
    } else {
      document.title = 'Munin';
    }
  }, [isRunning, timeLeft, mode]);

  useEffect(() => () => stopSoundRef.current(), []);

  if (!isOpen) return null;

  const chooseSound = (next: TimerSound) => {
    setSound(next);
    localStorage.setItem(SOUND_KEY, next);
    stopSoundRef.current();
    stopSoundRef.current = playTimerSound(next, volume, 2.5);
  };

  const minutes = Math.floor(timeLeft / 60);
  const seconds = String(timeLeft % 60).padStart(2, '0');
  const totalDuration = MODE_DURATIONS[mode];
  const progressPercent = Math.min(100, Math.max(0, ((totalDuration - timeLeft) / totalDuration) * 100));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-fadeIn">
      <div className="w-full max-w-sm rounded-3xl bg-[var(--bg-card)] border border-[var(--border-card)] p-6 shadow-2xl space-y-6 relative">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-base">🍅</span>
            <h3 className="text-xs uppercase tracking-widest font-bold text-[var(--text-main)]">
              Таймер глубокого фокуса
            </h3>
          </div>
          <button
            onClick={() => {
              stopSoundRef.current();
              onClose();
            }}
            className="p-1.5 rounded-full text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-subtle)] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {finished && (
          <div className="text-center space-y-4 py-6">
            <div className="text-4xl">{finished === 'focus' ? '🎉' : '☕'}</div>
            <div>
              <p className="text-base font-medium text-[var(--text-main)]">
                {finished === 'focus' ? 'Фокус окончен' : 'Перерыв окончен'}
              </p>
              <p className="text-xs text-[var(--text-muted)] mt-1">
                {finished === 'focus'
                  ? target ? `«${target.title}» отмечено сделанным` : 'Засчитано в серию дней'
                  : 'Продолжим?'}
              </p>
            </div>
            <div className="flex flex-col gap-2">
              {finished === 'focus' ? (
                <>
                  <button onClick={() => switchMode('short_break', true)} className="py-2.5 rounded-full bg-[var(--accent)] text-[var(--accent-text)] text-sm font-semibold">
                    Отдохнуть 5 минут
                  </button>
                  <button onClick={() => switchMode('focus', true)} className="py-2 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-sm text-[var(--text-main)]">
                    Ещё 25 минут
                  </button>
                </>
              ) : (
                <button onClick={() => switchMode('focus', true)} className="py-2.5 rounded-full bg-[var(--accent)] text-[var(--accent-text)] text-sm font-semibold">
                  Начать фокус
                </button>
              )}
              <button
                onClick={() => {
                  switchMode('focus');
                  onClose();
                }}
                className="py-2 text-xs text-[var(--text-muted)] hover:text-[var(--text-main)]"
              >
                Хватит на сейчас
              </button>
            </div>
          </div>
        )}

        {!finished && (<>
        {/* Mode Selector Tabs */}
        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
          <button
            onClick={() => switchMode('focus')}
            className={`py-1.5 text-xs font-semibold rounded-xl transition-all ${
              mode === 'focus'
                ? 'bg-[var(--accent)] text-[var(--accent-text)] shadow-xs'
                : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
            }`}
          >
            Фокус 25м
          </button>
          <button
            onClick={() => switchMode('short_break')}
            className={`py-1.5 text-xs font-semibold rounded-xl transition-all ${
              mode === 'short_break'
                ? 'bg-[var(--accent)] text-[var(--accent-text)] shadow-xs'
                : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
            }`}
          >
            Отдых 5м
          </button>
          <button
            onClick={() => switchMode('long_break')}
            className={`py-1.5 text-xs font-semibold rounded-xl transition-all ${
              mode === 'long_break'
                ? 'bg-[var(--accent)] text-[var(--accent-text)] shadow-xs'
                : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
            }`}
          >
            Пауза 15м
          </button>
        </div>

        {/* Timer Display with Circular SVG Progress */}
        <div className="relative flex flex-col items-center justify-center py-4">
          <svg className="w-48 h-48 transform -rotate-90">
            <circle
              cx="96"
              cy="96"
              r="86"
              stroke="currentColor"
              strokeWidth="6"
              fill="transparent"
              className="text-[var(--border-subtle)]"
            />
            <circle
              cx="96"
              cy="96"
              r="86"
              stroke="currentColor"
              strokeWidth="6"
              strokeDasharray={2 * Math.PI * 86}
              strokeDashoffset={2 * Math.PI * 86 * (1 - progressPercent / 100)}
              strokeLinecap="round"
              fill="transparent"
              className="text-[var(--accent)] transition-all duration-500"
            />
          </svg>

          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
            <span className="text-4xl sm:text-5xl font-mono font-light tracking-tight text-[var(--text-main)]">
              {minutes}:{seconds}
            </span>
            <span className="text-[10px] uppercase tracking-widest text-[var(--text-muted)] font-mono mt-1">
              {mode !== 'focus' ? 'Восстановление сил' : target ? target.title : 'Сессия обучения'}
            </span>
          </div>
        </div>

        {/* Adjust Time Quick Controls */}
        <div className="flex items-center justify-center gap-3">
          <button
            onClick={() => adjustMinutes(-5)}
            disabled={timeLeft <= 300}
            className="flex items-center gap-1 px-3 py-1 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] text-[var(--text-muted)] hover:text-[var(--text-main)] text-xs border border-[var(--border-subtle)] transition-colors disabled:opacity-30 disabled:pointer-events-none"
            title="Отнять 5 минут"
          >
            <Minus className="w-3 h-3" />
            <span>5 мин</span>
          </button>
          <button
            onClick={() => adjustMinutes(5)}
            className="flex items-center gap-1 px-3 py-1 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] text-[var(--text-muted)] hover:text-[var(--text-main)] text-xs border border-[var(--border-subtle)] transition-colors"
            title="Добавить 5 минут"
          >
            <Plus className="w-3 h-3" />
            <span>5 мин</span>
          </button>
        </div>

        {/* Primary Controls */}
        <div className="flex items-center justify-center gap-3 pt-2">
          <button
            onClick={() => setIsRunning(!isRunning)}
            className="flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-[var(--accent)] hover:opacity-90 text-[var(--accent-text)] text-sm font-bold uppercase tracking-wider transition-all shadow-md active:scale-95"
          >
            {isRunning ? (
              <>
                <Pause className="w-4 h-4 fill-current" />
                <span>Пауза</span>
              </>
            ) : (
              <>
                <Play className="w-4 h-4 fill-current ml-0.5" />
                <span>Начать фокус</span>
              </>
            )}
          </button>

          <button
            onClick={resetTimer}
            className="p-3 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] text-[var(--text-muted)] hover:text-[var(--text-main)] border border-[var(--border-subtle)] transition-colors"
            title="Сбросить таймер"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>

        </>)}

        <label className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
          <Volume2 className="w-3.5 h-3.5" />
          Звук в конце
          <select
            value={sound}
            onChange={(e) => chooseSound(e.target.value as TimerSound)}
            className="ml-auto px-2 py-1 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--text-main)]"
          >
            {Object.entries(SOUND_NAMES).map(([id, name]) => (
              <option key={id} value={id}>{name}</option>
            ))}
            <option value="custom">Свой файл (как у будильника)</option>
            <option value="none">Без звука</option>
          </select>
        </label>

        {/* Footer info: streak sync notice */}
        <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between text-[11px] text-[var(--text-muted)]">
          <span className="flex items-center gap-1">
            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
            Сессий за сегодня: <strong className="text-[var(--text-main)]">{completedSessions}</strong>
          </span>
          <span className="text-[10px] text-[var(--text-subtle)] font-mono">
            +1 в стрик активности
          </span>
        </div>
      </div>
    </div>
  );
};
