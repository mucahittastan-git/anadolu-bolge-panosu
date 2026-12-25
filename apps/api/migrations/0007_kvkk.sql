-- Aydınlatmanın okunduğu ve konum rızasının verildiği ya da geri alındığı anlar; ispat için hiçbir satır değişmez.
CREATE TABLE carrier_consents (
  id          bigserial PRIMARY KEY,
  carrier_id  integer REFERENCES carriers(id) ON DELETE SET NULL,
  who         text NOT NULL,
  kind        text NOT NULL CHECK (kind IN ('aydinlatma','konum')),
  granted     boolean NOT NULL,
  version     text NOT NULL,
  at          timestamptz NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (carrier_id, kind, at)
);
