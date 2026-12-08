import { LearningTrack } from '../types';

const make = (
  id: string, title: string, category: string, description: string, topics: [string, string[]][]
): LearningTrack => ({
  id, title, category, description, createdAt: Date.now(),
  topics: topics.map(([name, tasks], i) => ({
    id: `${id}-${i}`,
    title: name,
    tasks: tasks.map((t, j) => ({
      id: `${id}-${i}-${j}`, title: t, completed: false, createdAt: Date.now(),
    })),
  })),
});

/** Примеры веток для новых людей: можно взять при знакомстве и потом удалить */
export const createStarterTracks = (): LearningTrack[] => [
  make('starter-java', 'Java: основы', 'Java', 'От синтаксиса до коллекций, по шагу за раз', [
    ['1. Синтаксис', [
      'Переменные, типы, условия и циклы',
      'Методы и параметры',
      'Строки и массивы',
    ]],
    ['2. ООП', [
      'Классы, объекты, конструкторы, геттеры и сеттеры',
      'Наследование и полиморфизм',
      'Абстрактные классы и интерфейсы',
      'Исключения: try/catch и свои исключения',
    ]],
    ['3. Дальше', [
      'Коллекции: List, Set, Map',
      'Comparable и Comparator',
      'Маленький проект на 200–300 строк',
    ]],
  ]),
  make('starter-frontend', 'Frontend с нуля', 'Frontend', 'HTML, CSS, JavaScript и React до первого проекта', [
    ['1. Вёрстка', [
      'HTML: структура страницы и семантика',
      'CSS: flex, grid, адаптив',
      'Сверстать одну страницу с нуля',
    ]],
    ['2. JavaScript', [
      'Функции, массивы, объекты',
      'Замыкания, this, промисы и async/await',
      'Работа с DOM и событиями',
    ]],
    ['3. React и TypeScript', [
      'TypeScript: типы, интерфейсы, дженерики',
      'React: компоненты, useState, useEffect',
      'Сделать маленькое приложение и выложить его',
    ]],
  ]),
];

/** Для старых данных без флага: добавляет недостающие примеры веток, убирает нетронутую старую ветку. */
export const mergeStarterTracks = (tracks: LearningTrack[]): LearningTrack[] => [
  ...dropOldStarter(tracks),
  ...createStarterTracks().filter((s) => !tracks.some((t) => t.id === s.id)),
];

const dropOldStarter = (tracks: LearningTrack[]) =>
  tracks.filter(
    (t) =>
      t.id !== 'starter-camunda' || t.topics.some((topic) => topic.tasks.some((x) => x.completed))
  );
