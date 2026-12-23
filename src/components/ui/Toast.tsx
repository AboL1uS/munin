import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import { IconButton } from './Button';

interface ToastData {
  id: number;
  text: string;
  action?: { label: string; run: () => void };
  /** Сколько показывать, мс. 0 — пока не закроют */
  ttl: number;
}

let push: ((t: ToastData) => void) | null = null;
const early: ToastData[] = [];
let nextId = 0;

/** Короткое сообщение внизу. С действием живёт дольше, чтобы успеть нажать. */
export function toast(text: string, action?: ToastData['action'], ttl = action ? 8000 : 4000) {
  const data = { id: nextId++, text, action, ttl };
  if (push) push(data);
  else early.push(data);
}

const ToastItem: React.FC<{ data: ToastData; onClose: () => void }> = ({ data, onClose }) => {
  const [hold, setHold] = useState(false);
  useEffect(() => {
    if (hold || !data.ttl) return;
    const timer = window.setTimeout(onClose, data.ttl);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hold, data]);
  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 8 }}
      transition={{ duration: 0.18, ease: 'easeOut' }}
      role="status"
      onMouseEnter={() => setHold(true)}
      onMouseLeave={() => setHold(false)}
      className="panel pointer-events-auto w-full sm:w-auto sm:max-w-md flex items-center gap-2 pl-5 pr-2 py-1.5 rounded-2xl text-sm"
    >
      <span className="flex-1 py-2 [overflow-wrap:anywhere]">{data.text}</span>
      {data.action && (
        <button
          type="button"
          onClick={() => {
            data.action!.run();
            onClose();
          }}
          className="shrink-0 min-h-10 px-3 rounded-xl font-semibold hover:bg-subtle transition-colors"
        >
          {data.action.label}
        </button>
      )}
      <IconButton label="Скрыть" onClick={onClose}><X className="w-4 h-4" /></IconButton>
    </motion.div>
  );
};

export const ToastHost: React.FC = () => {
  const [items, setItems] = useState<ToastData[]>([]);
  useEffect(() => {
    // Не больше трёх сразу, но сообщение без срока само не исчезает
    push = (t) => setItems((list) => [...list.filter((x, i) => !x.ttl || i >= list.length - 2), t]);
    early.splice(0).forEach(push);
    return () => {
      push = null;
    };
  }, []);
  return createPortal(
    <div className="fixed inset-x-0 bottom-0 z-[60] flex flex-col items-center gap-2 p-4 pb-safe pointer-events-none" aria-live="polite">
      <AnimatePresence initial={false}>
        {items.map((t) => (
          <ToastItem key={t.id} data={t} onClose={() => setItems((list) => list.filter((x) => x.id !== t.id))} />
        ))}
      </AnimatePresence>
    </div>,
    document.body
  );
};
