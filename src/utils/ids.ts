let counter = 0;

/** Уникальный id: время, счётчик и случайный хвост, чтобы два устройства не выдали одинаковый */
export const newId = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}-${(counter++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;
