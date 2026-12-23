import React, { useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CalendarCheck, Layers, Menu, Palette, Search, Timer, User, X } from 'lucide-react';
import { AppView, UserProfile } from '../types';
import { IconButton } from './ui/Button';
import { useLayer } from './ui/layers';
import { useFocusTrap } from './ui/Modal';

interface Props {
  view: AppView;
  title: string;
  profile: UserProfile;
  onSelectView: (view: AppView) => void;
  onOpenSearch: () => void;
  onOpenTimer: () => void;
  /** Справа: идущий таймер */
  children?: React.ReactNode;
}

const Panel: React.FC<Omit<Props, 'title' | 'children'> & { onClose: () => void }> = ({
  view, profile, onSelectView, onOpenSearch, onOpenTimer, onClose,
}) => {
  const ref = useRef<HTMLElement>(null);
  useLayer(true, onClose);
  useFocusTrap(ref);

  const item = (icon: React.ReactNode, label: string, run: () => void, active = false, hint?: string) => (
    <button
      type="button"
      aria-current={active ? 'page' : undefined}
      onClick={() => {
        onClose();
        run();
      }}
      className={`w-full flex items-center gap-3 min-h-11 px-3 rounded-2xl text-[15px] text-left transition-colors ${
        active ? 'bg-accent text-on-accent font-semibold' : 'hover:bg-subtle'
      }`}
    >
      {icon}
      <span className="flex-1 truncate">{label}</span>
      {hint && <kbd className="hidden sm:inline font-sans text-xs text-faint">{hint}</kbd>}
    </button>
  );
  const size = 'w-4.5 h-4.5 shrink-0';

  return (
    <>
      <div className="fixed inset-0" onMouseDown={onClose} />
      <motion.nav
        ref={ref}
        tabIndex={-1}
        aria-label="Главное меню"
        initial={{ opacity: 0, y: -8, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: -8, scale: 0.98 }}
        transition={{ duration: 0.15, ease: 'easeOut' }}
        className="panel absolute left-2 sm:left-6 top-full mt-1 w-[min(18rem,calc(100vw-1rem))] p-2 rounded-3xl origin-top-left outline-none"
      >
        {item(<CalendarCheck className={size} />, 'График', () => onSelectView('schedule'), view === 'schedule')}
        {item(<Layers className={size} />, 'Ветки обучения', () => onSelectView('tracks'), view === 'tracks' || view === 'track_detail')}
        {item(<Timer className={size} />, 'Таймер', onOpenTimer)}
        {item(<Search className={size} />, 'Поиск', onOpenSearch, false, 'Ctrl+K')}
        <div className="my-2 mx-3 border-t border-line" />
        {item(<Palette className={size} />, 'Тема', () => onSelectView('theme'), view === 'theme')}
        {item(
          profile.avatar
            ? <img src={profile.avatar} alt="" className="w-6 h-6 -m-[3px] rounded-full object-cover" />
            : <User className={size} />,
          profile.name || 'Профиль', () => onSelectView('profile'), view === 'profile'
        )}
      </motion.nav>
    </>
  );
};

/** Верхняя полоска: только меню и название страницы. Всё остальное спрятано в меню. */
export const Navbar: React.FC<Props> = ({ title, children, ...props }) => {
  const [open, setOpen] = useState(false);
  return (
    <header className="sticky top-0 z-40 pt-safe">
      {/* Размытие отдельным слоем: иначе стекло меню не видит обои под собой */}
      <div aria-hidden className="nav-bg absolute inset-0 border-b border-line bg-(--bg-nav) backdrop-blur-md" />
      <div className="relative max-w-7xl mx-auto px-4 sm:px-8 h-14 flex items-center gap-2">
        <IconButton label={open ? 'Закрыть меню' : 'Меню'} aria-expanded={open} onClick={() => setOpen(!open)} className="relative z-10 -ml-2 !text-fg">
          {open ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </IconButton>
        <span className="flex-1 text-[15px] font-semibold truncate">{title}</span>
        {children}
        <AnimatePresence>{open && <Panel {...props} onClose={() => setOpen(false)} />}</AnimatePresence>
      </div>
    </header>
  );
};
