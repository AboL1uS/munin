import React from 'react';
import { DayResult, percentColor } from '../../utils/schedule';

const R = 15;
const LENGTH = 2 * Math.PI * R;

/** Число месяца в кольце: кольцо заполняется по доле выполненных дел, цвет от красного к зелёному. */
export const DayRing: React.FC<{ day: number; result: DayResult }> = ({ day, result }) => {
  const filled = result.tracked && result.done > 0 ? (LENGTH * result.percent) / 100 : 0;
  return (
    <svg viewBox="0 0 36 36" className="w-9 h-9 sm:w-10 sm:h-10 mx-auto my-1" aria-hidden="true">
      <circle cx="18" cy="18" r={R} fill="none" strokeWidth="3" stroke="var(--bg-track)" opacity={result.tracked ? 1 : 0.55} />
      <circle
        cx="18" cy="18" r={R} fill="none" strokeWidth="3" strokeLinecap="round"
        stroke={percentColor(result.percent)} transform="rotate(-90 18 18)"
        strokeDasharray={`${filled} ${LENGTH}`}
        opacity={filled ? 1 : 0}
        style={{ transition: 'stroke-dasharray 0.5s ease, stroke 0.5s ease, opacity 0.3s ease' }}
      />
      <text x="18" y="22.2" textAnchor="middle" fontSize="12.5" fontWeight="500" fill="currentColor">{day}</text>
    </svg>
  );
};
