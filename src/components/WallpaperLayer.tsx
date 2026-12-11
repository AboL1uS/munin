import React, { useEffect, useRef } from 'react';
import { extractAccent } from '../utils/wallpaper';

interface WallpaperLayerProps {
  /** Адрес картинки, гифки или видео */
  src: string;
  kind: 'image' | 'video';
  /** Затемнение, % */
  dim: number;
  still: boolean;
  /** Нужен ли цвет из кадра (для «Из обоев») */
  wantAccent: boolean;
  onAccent: (hex: string | null) => void;
}

/** Обои на весь экран под всем интерфейсом */
export const WallpaperLayer: React.FC<WallpaperLayerProps> = ({ src, kind, dim, still, wantAccent, onAccent }) => {
  const video = useRef<HTMLVideoElement>(null);
  const image = useRef<HTMLImageElement>(null);

  // Видео играет, только когда окно видно: меньше нагрузки и батареи
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    const sync = () => {
      if (still || document.hidden) v.pause();
      else void v.play().catch(() => {});
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, [still, src, kind]);

  const sampleVideo = () => {
    if (!wantAccent) return;
    // Первый кадр часто тёмный: берём цвет через секунду
    window.setTimeout(() => video.current && onAccent(extractAccent(video.current)), 1000);
  };

  useEffect(() => {
    if (!wantAccent) return;
    if (kind === 'image' && image.current?.complete && image.current.naturalWidth) {
      onAccent(extractAccent(image.current));
    } else if (kind === 'video' && video.current && video.current.readyState >= 2) {
      onAccent(extractAccent(video.current));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantAccent]);

  return (
    <div aria-hidden className="fixed inset-0 -z-10 overflow-hidden pointer-events-none bg-black">
      {kind === 'video' ? (
        <video
          key={src}
          ref={video}
          src={src}
          muted
          loop
          playsInline
          autoPlay={!still}
          preload="auto"
          onLoadedData={sampleVideo}
          className="absolute inset-0 w-full h-full object-cover"
        />
      ) : (
        <img
          key={src}
          ref={image}
          src={src}
          alt=""
          onLoad={() => wantAccent && image.current && onAccent(extractAccent(image.current))}
          className="absolute inset-0 w-full h-full object-cover"
        />
      )}
      <div className="absolute inset-0" style={{ backgroundColor: `rgb(var(--glass) / ${dim / 100})` }} />
    </div>
  );
};
