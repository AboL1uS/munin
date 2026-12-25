export interface TaskItem {
  id: string;
  title: string;
  completed: boolean;
  createdAt: number;
  /** Когда отметили пройденным (у старых записей может не быть) */
  completedAt?: number;
}

export interface TopicGroup {
  id: string;
  title: string;
  tasks: TaskItem[];
  isCollapsed?: boolean;
}

export interface LearningTrack {
  id: string;
  title: string;
  category: string;
  description: string;
  topics: TopicGroup[];
  createdAt: number;
  updatedAt?: number;
}

export interface UserProfile {
  name: string;
  role: string;
  avatar: string | null;
  joinedAt: number;
}

export type AppView = 'schedule' | 'tracks' | 'track_detail' | 'theme' | 'profile';

export type FilterType = 'all' | 'in_progress' | 'completed';

export type ThemeId = 'dark' | 'light' | 'rose' | 'navy' | 'beige';

export type PomodoroMode = 'focus' | 'short_break' | 'long_break';

/** Дата (ГГГГ-ММ-ДД) → число */
export type DayCounts = Record<string, number>;
