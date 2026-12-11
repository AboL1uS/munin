import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CalendarCheck, Layers, Menu, Palette, Search, Timer, User, X, ChevronRight } from 'lucide-react';
import { AppView, LearningTrack, UserProfile } from '../types';

interface NavbarProps {
  currentView: AppView;
  onSelectView: (view: AppView) => void;
  activeTrack: LearningTrack | null;
  tracksCount: number;
  profile: UserProfile;
  overallPercent: number;
  onOpenCommandPalette: () => void;
  onOpenPomodoro: () => void;
}

/** Верхняя полоска: только меню и название страницы. Всё остальное спрятано в меню. */
export const Navbar: React.FC<NavbarProps> = ({
  currentView,
  onSelectView,
  activeTrack,
  tracksCount,
  profile,
  overallPercent,
  onOpenCommandPalette,
  onOpenPomodoro,
}) => {
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    const onDown = (e: MouseEvent) => {
      if (panel.current && !panel.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onDown);
    };
  }, [open]);

  const pick = (run: () => void) => () => {
    setOpen(false);
    run();
  };

  const title =
    currentView === 'schedule' ? 'График'
      : currentView === 'tracks' ? 'Ветки обучения'
        : currentView === 'track_detail' ? activeTrack?.title ?? 'Ветка'
          : currentView === 'theme' ? 'Тема'
            : 'Профиль';

  const item = (active: boolean) =>
    `w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl text-sm text-left transition-colors ${
      active
        ? 'bg-[var(--accent)] text-[var(--accent-text)] font-medium'
        : 'text-[var(--text-main)] hover:bg-[var(--bg-subtle)]'
    }`;

  return (
    <header className="w-full border-b border-[var(--border-subtle)] bg-[var(--bg-nav)] backdrop-blur-md sticky top-0 z-40 transition-colors">
      <div ref={panel} className="relative max-w-7xl mx-auto px-4 sm:px-8 h-14 flex items-center gap-3">
        <button
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          aria-label={open ? 'Закрыть меню' : 'Меню'}
          className="p-2 -ml-2 rounded-full text-[var(--text-main)] hover:bg-[var(--bg-subtle)] transition-colors"
        >
          {open ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
        <span className="text-sm font-medium truncate">{title}</span>

        <AnimatePresence>
          {open && (
            <motion.nav
              initial={{ opacity: 0, y: -8, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.98 }}
              transition={{ duration: 0.15, ease: 'easeOut' }}
              className="absolute left-2 sm:left-6 top-14 mt-1 w-[min(18rem,calc(100vw-1rem))] p-2 rounded-3xl bg-[var(--bg-card)] border border-[var(--border-card)] shadow-2xl origin-top-left"
            >
              <button className={item(currentView === 'schedule')} onClick={pick(() => onSelectView('schedule'))}>
                <CalendarCheck className="w-4 h-4" /> График
              </button>
              <button className={item(currentView === 'tracks')} onClick={pick(() => onSelectView('tracks'))}>
                <Layers className="w-4 h-4" />
                <span className="flex-1">Ветки обучения</span>
                <span className="text-[11px] font-mono opacity-70">{tracksCount}</span>
              </button>
              {activeTrack && (
                <button className={`${item(currentView === 'track_detail')} pl-10`} onClick={pick(() => onSelectView('track_detail'))}>
                  <ChevronRight className="w-3.5 h-3.5 opacity-60" />
                  <span className="truncate">{activeTrack.title}</span>
                </button>
              )}
              <div className="my-1.5 border-t border-[var(--border-subtle)]" />
              <button className={item(false)} onClick={pick(onOpenPomodoro)}>
                <Timer className="w-4 h-4" /> Таймер
              </button>
              <button className={item(false)} onClick={pick(onOpenCommandPalette)}>
                <Search className="w-4 h-4" />
                <span className="flex-1">Поиск</span>
                <kbd className="hidden sm:inline text-[10px] font-mono opacity-60">Ctrl+K</kbd>
              </button>
              <div className="my-1.5 border-t border-[var(--border-subtle)]" />
              <button className={item(currentView === 'theme')} onClick={pick(() => onSelectView('theme'))}>
                <Palette className="w-4 h-4" /> Тема
              </button>
              <button className={item(currentView === 'profile')} onClick={pick(() => onSelectView('profile'))}>
                {profile.avatar ? (
                  <img src={profile.avatar} alt="" className="w-6 h-6 -m-1 rounded-full object-cover" referrerPolicy="no-referrer" />
                ) : (
                  <User className="w-4 h-4" />
                )}
                <span className="flex-1 truncate">{profile.name || 'Профиль'}</span>
                <span className="text-[11px] font-mono opacity-70">{overallPercent}%</span>
              </button>
            </motion.nav>
          )}
        </AnimatePresence>
      </div>
    </header>
  );
};
