import { useRef } from 'react';
import type { TouchEvent } from 'react';

/** Дни и недели сдвигаются туда, куда листаем: 1 вперёд, -1 назад */
export const slide = (dir: number) => ({
  initial: { opacity: 0, x: dir * 36 },
  animate: { opacity: 1, x: 0 },
  exit: { opacity: 0, x: -dir * 36 },
  transition: { duration: 0.18, ease: 'easeOut' as const },
});

/** Свайп влево-вправо на телефоне */
export function useSwipe(onSwipe: (step: 1 | -1) => void) {
  const touch = useRef<{ x: number; y: number } | null>(null);
  return {
    onTouchStart: (e: TouchEvent) => {
      // Два пальца — это масштаб, а не свайп
      touch.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
    },
    onTouchEnd: (e: TouchEvent) => {
      const from = touch.current;
      touch.current = null;
      if (!from) return;
      const dx = e.changedTouches[0].clientX - from.x;
      const dy = e.changedTouches[0].clientY - from.y;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) onSwipe(dx < 0 ? 1 : -1);
    },
  };
}
