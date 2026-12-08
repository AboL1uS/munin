import React, { useEffect, useState } from 'react';

/** Свои окошки вместо системных alert и confirm */
type Request = { text: string; confirm: boolean; okLabel?: string; resolve: (ok: boolean) => void };
let push: ((r: Request) => void) | null = null;

const open = (text: string, confirm: boolean, okLabel?: string) =>
  new Promise<boolean>((resolve) => {
    if (!push) return resolve(confirm ? window.confirm(text) : (window.alert(text), true));
    push({ text, confirm, okLabel, resolve });
  });

export const showMessage = (text: string) => open(text, false).then(() => undefined);
export const askConfirm = (text: string, okLabel = 'Да') => open(text, true, okLabel);

export const DialogHost: React.FC = () => {
  const [queue, setQueue] = useState<Request[]>([]);
  useEffect(() => {
    push = (r) => setQueue((q) => [...q, r]);
    return () => {
      push = null;
    };
  }, []);
  const current = queue[0];
  useEffect(() => {
    if (!current) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close(false);
      if (e.key === 'Enter') close(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  if (!current) return null;
  const close = (ok: boolean) => {
    current.resolve(ok);
    setQueue((q) => q.slice(1));
  };
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={() => close(false)}>
      <div
        role="alertdialog"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-3xl bg-[var(--bg-card)] border border-[var(--border-card)] p-6 shadow-2xl text-[var(--text-main)]"
      >
        <p className="text-sm leading-relaxed whitespace-pre-line">{current.text}</p>
        <div className="flex justify-end gap-2 mt-5">
          {current.confirm && (
            <button onClick={() => close(false)} className="px-4 py-2 text-xs text-[var(--text-muted)] hover:text-[var(--text-main)]">
              Отмена
            </button>
          )}
          <button
            autoFocus
            onClick={() => close(true)}
            className="px-5 py-2 rounded-full bg-[var(--accent)] text-[var(--accent-text)] text-xs font-semibold"
          >
            {current.confirm ? current.okLabel : 'Понятно'}
          </button>
        </div>
      </div>
    </div>
  );
};
