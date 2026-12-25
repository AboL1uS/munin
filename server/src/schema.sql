-- Выполняется при каждом запуске сервера, поэтому везде IF NOT EXISTS

CREATE TABLE IF NOT EXISTS users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  login         text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  -- Номер последнего изменения. Растёт на единицу с каждой принятой записью.
  seq           bigint NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- Вход с одного устройства. Сам ключ не храним, только его хеш.
CREATE TABLE IF NOT EXISTS sessions (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  device     text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  seen_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id);

-- Одна запись = одна ветка, один шаг, одно дело или одна галочка
CREATE TABLE IF NOT EXISTS records (
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  key     text NOT NULL,
  -- NULL: запись удалили. Строку оставляем, чтобы об этом узнали другие устройства.
  value   json,
  -- Когда запись поменяли на устройстве, в миллисекундах. Побеждает более поздняя правка.
  time    bigint NOT NULL,
  -- Каким по счёту изменением она пришла на сервер
  seq     bigint NOT NULL,
  PRIMARY KEY (user_id, key)
);
CREATE INDEX IF NOT EXISTS records_seq ON records (user_id, seq);
