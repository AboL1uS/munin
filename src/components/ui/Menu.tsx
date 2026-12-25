import React, { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MoreHorizontal } from 'lucide-react';
import { IconButton } from './Button';
import { useLayer } from './layers';
import { useFocusTrap } from './Modal';

export interface MenuItem {
  label: string;
  icon: React.ReactNode;
  onSelect: () => void;
  danger?: boolean;
  disabled?: boolean;
}

const Popup: React.FC<{ anchor: HTMLElement; items: MenuItem[]; label: string; onClose: () => void }> = ({
  anchor, items, label, onClose,
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<React.CSSProperties>({ visibility: 'hidden' });
  useLayer(true, onClose);
  useFocusTrap(ref);

  useLayoutEffect(() => {
    const a = anchor.getBoundingClientRect();
    const { offsetWidth: w, offsetHeight: h } = ref.current!;
    const below = a.bottom + 4 + h < window.innerHeight;
    setStyle({
      left: Math.min(Math.max(8, a.right - w), window.innerWidth - w - 8),
      top: below ? a.bottom + 4 : Math.max(8, a.top - h - 4),
    });
  }, [anchor]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const list = [...ref.current!.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
    const at = list.indexOf(document.activeElement as HTMLButtonElement);
    const step = e.key === 'ArrowDown' ? 1 : -1;
    list[(at + step + list.length) % list.length]?.focus();
  };

  return createPortal(
    <div className="fixed inset-0 z-[55]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={ref}
        role="menu"
        aria-label={label}
        tabIndex={-1}
        style={style}
        onKeyDown={onKeyDown}
        className="panel pop fixed min-w-52 p-1.5 rounded-2xl outline-none"
      >
        {items.map((item) => (
          <button
            key={item.label}
            type="button"
            role="menuitem"
            disabled={item.disabled}
            onClick={() => {
              onClose();
              item.onSelect();
            }}
            className={`w-full flex items-center gap-3 min-h-10 px-3 rounded-xl text-sm text-left transition-colors hover:bg-subtle focus-visible:bg-subtle disabled:opacity-40 disabled:pointer-events-none ${
              item.danger ? 'text-danger-text' : ''
            }`}
          >
            {item.icon}
            {item.label}
          </button>
        ))}
      </div>
    </div>,
    document.body
  );
};

/** Кнопка «ещё» с выпадающим списком действий */
export const MenuButton: React.FC<{ label: string; items: MenuItem[]; className?: string }> = ({ label, items, className }) => {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return (
    <>
      <IconButton
        label={label}
        aria-haspopup="menu"
        aria-expanded={Boolean(anchor)}
        className={className}
        onClick={(e) => setAnchor(e.currentTarget)}
      >
        <MoreHorizontal className="w-5 h-5" />
      </IconButton>
      {anchor && <Popup anchor={anchor} items={items} label={label} onClose={() => setAnchor(null)} />}
    </>
  );
};
