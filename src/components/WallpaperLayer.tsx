import React, { useEffect, useRef } from 'react';
import { extractAccent } from '../utils/wallpaper';

interface Props {
  /** Адрес картинки, гифки или видео */
  src: string;
  kind: 'image' | 'video';
  /** Затемнение, % */
  dim: number;
  still: boolean;
  /** Нужен ли цвет из кадра (для «Из обоев») */
  wantAccent: boolean;
  onAccent: (hex: string | null) => void;
  onError: () => void;
}

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

/** Обои на весь экран под всем интерфейсом */
export const WallpaperLayer: React.FC<Props> = ({ src, kind, dim, still, wantAccent, onAccent, onError }) => {
  const media = useRef<HTMLVideoElement & HTMLImageElement>(null);

  // Видео играет, только когда окно видно: меньше нагрузки и батареи
  useEffect(() => {
    if (kind !== 'video') return;
    const sync = () => {
      const v = media.current;
      if (!v) return;
      if (still || document.hidden || reducedMotion.matches) v.pause();
      else void v.play().catch(() => {});
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    reducedMotion.addEventListener('change', sync);
    return () => {
      document.removeEventListener('visibilitychange', sync);
      reducedMotion.removeEventListener('change', sync);
    };
  }, [still, src, kind]);

  // Цвет берём, когда кадр уже есть. У видео первый кадр часто тёмный: ждём секунду
  useEffect(() => {
    const el = media.current;
    if (!wantAccent || !el) return;
    let timer = 0;
    const event = kind === 'video' ? 'loadeddata' : 'load';
    const sample = () => {
      timer = window.setTimeout(() => onAccent(extractAccent(el)), kind === 'video' ? 1000 : 0);
    };
    if (kind === 'video' ? el.readyState >= 2 : el.complete && el.naturalWidth) sample();
    else el.addEventListener(event, sample);
    return () => {
      window.clearTimeout(timer);
      el.removeEventListener(event, sample);
    };
  }, [wantAccent, src, kind, onAccent]);

  const className = 'absolute inset-0 w-full h-full object-cover';
  return (
    <div aria-hidden className="fixed inset-0 -z-10 overflow-hidden pointer-events-none bg-black">
      {kind === 'video'
        ? <video key={src} ref={media} src={src} muted loop playsInline preload="auto" onError={onError} className={className} />
        : <img key={src} ref={media} src={src} alt="" onError={onError} className={className} />}
      <div className="absolute inset-0" style={{ backgroundColor: `rgb(var(--glass) / ${dim / 100})` }} />
    </div>
  );
};
