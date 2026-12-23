import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from './Button';
import { useLayer } from './layers';
import { useFocusTrap } from './Modal';

/** Свои окошки вместо системных alert и confirm */
interface Request {
  id: number;
  text: string;
  confirm: boolean;
  okLabel: string;
  danger: boolean;
  resolve: (ok: boolean) => void;
}

let push: ((r: Request) => void) | null = null;
/** Вопросы, заданные до того, как окно успело появиться */
const early: Request[] = [];
let nextId = 0;

const open = (text: string, confirm: boolean, okLabel: string, danger = false) =>
  new Promise<boolean>((resolve) => {
    const request = { id: nextId++, text, confirm, okLabel, danger, resolve };
    if (push) push(request);
    else early.push(request);
  });

export const showMessage = (text: string) => open(text, false, 'Понятно').then(() => undefined);
export const askConfirm = (text: string, okLabel = 'Да', danger = false) => open(text, true, okLabel, danger);

const DialogBox: React.FC<{ request: Request; onClose: (ok: boolean) => void }> = ({ request, onClose }) => {
  const panel = useRef<HTMLDivElement>(null);
  useLayer(true, () => onClose(false));
  useFocusTrap(panel);
  return createPortal(
    <div
      className="overlay fixed inset-0 z-[70] flex items-center justify-center p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose(false)}
    >
      <div
        ref={panel}
        role="alertdialog"
        aria-modal="true"
        aria-label={request.text}
        tabIndex={-1}
        className="panel pop w-full max-w-sm rounded-3xl p-6 outline-none"
      >
        <p className="text-[15px] leading-relaxed whitespace-pre-line [overflow-wrap:anywhere]">{request.text}</p>
        <div className="flex flex-wrap justify-end gap-2 mt-6">
          {request.confirm && <Button variant="ghost" onClick={() => onClose(false)}>Отмена</Button>}
          <Button data-autofocus variant={request.danger ? 'danger' : 'primary'} onClick={() => onClose(true)}>
            {request.okLabel}
          </Button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export const DialogHost: React.FC = () => {
  const [queue, setQueue] = useState<Request[]>([]);
  useEffect(() => {
    push = (r) => setQueue((q) => [...q, r]);
    early.splice(0).forEach(push);
    return () => {
      push = null;
    };
  }, []);
  const current = queue[0];
  if (!current) return null;
  return (
    <DialogBox
      key={current.id}
      request={current}
      onClose={(ok) => {
        current.resolve(ok);
        setQueue((q) => q.filter((r) => r.id !== current.id));
      }}
    />
  );
};
