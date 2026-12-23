import React, { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { IconButton } from './Button';
import { useLayer } from './layers';

interface ModalProps {
  title: string;
  subtitle?: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  /** Ширина на компьютере. На телефоне окно выезжает снизу на всю ширину. */
  size?: 'sm' | 'md' | 'lg';
}

const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';
const visible = (el: HTMLElement) => !el.hasAttribute('disabled') && el.offsetParent !== null;

/** Держит фокус внутри окна и возвращает его туда, откуда окно открыли */
export function useFocusTrap(ref: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const root = ref.current;
    if (!root) return;
    if (!root.contains(document.activeElement)) {
      (root.querySelector<HTMLElement>('[data-autofocus]') ?? root).focus({ preventScroll: true });
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      const items = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(visible);
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      const at = document.activeElement;
      if (e.shiftKey && (at === first || at === root)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && at === last) {
        e.preventDefault();
        first.focus();
      }
    };
    root.addEventListener('keydown', onKey);
    return () => {
      root.removeEventListener('keydown', onKey);
      // Фокус уже забрало что-то новое (поле ввода, другое окно): не отнимаем
      if (document.activeElement === document.body) opener?.focus({ preventScroll: true });
    };
  }, [ref]);
}

export const Modal: React.FC<ModalProps> = ({ title, subtitle, onClose, children, footer, size = 'md' }) => {
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useLayer(true, onClose);
  useFocusTrap(panel);

  const width = { sm: 'sm:max-w-sm', md: 'sm:max-w-md', lg: 'sm:max-w-lg' }[size];
  return createPortal(
    <div
      className="overlay fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`panel sheet w-full ${width} max-h-[92dvh] flex flex-col rounded-t-3xl sm:rounded-3xl outline-none`}
      >
        <div className="flex items-start gap-3 pl-6 pr-4 pt-5 pb-3">
          <div className="flex-1 min-w-0 pt-2">
            <h2 id={titleId} className="text-lg font-semibold leading-tight">{title}</h2>
            {subtitle && <p className="text-sm text-muted mt-1">{subtitle}</p>}
          </div>
          <IconButton label="Закрыть" onClick={onClose}><X className="w-5 h-5" /></IconButton>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto px-6 pt-1 pb-6">{children}</div>
        {footer && <div className="px-6 py-4 pb-safe border-t border-line">{footer}</div>}
      </div>
    </div>,
    document.body
  );
};
