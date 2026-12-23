import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { writeJson } from '../utils/storage';

export interface Store<T> {
  value: T;
  /** Самое свежее значение, даже если экран ещё не перерисовался */
  get: () => T;
  /** Меняет значение и сразу возвращает новое. Та же ссылка = ничего не изменилось. */
  update: (fn: (prev: T) => T) => T;
  /** Поместилось ли последнее значение в хранилище */
  isSaved: () => boolean;
}

/** Состояние, которое само сохраняется в localStorage */
export function useStore<T>(key: string, load: () => T): Store<T> {
  const [value, setValue] = useState(load);
  const ref = useRef(value);
  const saved = useRef(true);

  const get = useCallback(() => ref.current, []);
  const isSaved = useCallback(() => saved.current, []);
  const update = useCallback((fn: (prev: T) => T) => {
    const next = fn(ref.current);
    if (!Object.is(next, ref.current)) {
      ref.current = next;
      saved.current = writeJson(key, next);
      setValue(next);
    }
    return next;
  }, [key]);

  // При чтении старые записи могли обновиться до нового вида
  useEffect(() => {
    saved.current = writeJson(key, ref.current);
  }, [key]);

  return useMemo(() => ({ value, get, update, isSaved }), [value, get, update, isSaved]);
}
