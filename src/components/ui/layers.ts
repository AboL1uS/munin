import { useEffect, useRef } from 'react';

/**
 * Стопка открытых окон и меню. Esc и кнопка «Назад» на телефоне закрывают только верхнее.
 */
const stack: { close: () => void }[] = [];

export const hasOpenLayer = () => stack.length > 0;

/** Закрывает верхнее окно. false, если закрывать нечего. */
export function closeTopLayer(): boolean {
  const top = stack[stack.length - 1];
  if (!top) return false;
  top.close();
  return true;
}

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && closeTopLayer()) e.preventDefault();
});

export function useLayer(active: boolean, onClose: () => void) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!active) return;
    const layer = { close: () => close.current() };
    stack.push(layer);
    return () => {
      stack.splice(stack.indexOf(layer), 1);
    };
  }, [active]);
}
