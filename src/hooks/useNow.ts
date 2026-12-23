import { useEffect, useState } from 'react';

/** Текущее время. Обновляется ровно в начале минуты и сразу после сна или возврата в окно. */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer = 0;
    const tick = () => {
      window.clearTimeout(timer);
      const current = new Date();
      setNow(current);
      timer = window.setTimeout(tick, 60_000 - (current.getTime() % 60_000) + 20);
    };
    const onVisible = () => document.visibilityState === 'visible' && tick();
    tick();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', tick);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', tick);
    };
  }, []);
  return now;
}

/** Перерисовывает компонент раз в секунду, пока active */
export function useSecond(active: boolean): number {
  const [at, setAt] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    setAt(Date.now());
    const timer = window.setInterval(() => setAt(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [active]);
  return at;
}
