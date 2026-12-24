-- Taşımacının KM kayıtları. Taşımacı silinse de kayıt kalır; ad ve plaka o günkü hâliyle saklanır.
CREATE TABLE km_records (
  id          serial PRIMARY KEY,
  carrier_id  integer REFERENCES carriers(id) ON DELETE SET NULL,
  who         text NOT NULL,
  plate_key   text NOT NULL,
  date        text NOT NULL,
  data        jsonb NOT NULL,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (carrier_id, date)
);
CREATE INDEX km_records_plate_idx ON km_records (plate_key, date);
CREATE INDEX km_records_date_idx ON km_records (date);

-- Gösterge fotoğrafları ayrı durur: süresi dolunca kayıt kalır, fotoğraf silinir.
CREATE TABLE km_photos (
  record_id  integer NOT NULL REFERENCES km_records(id) ON DELETE CASCADE,
  phase      text NOT NULL CHECK (phase IN ('start','end')),
  jpeg       bytea NOT NULL,
  at         timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (record_id, phase)
);

-- Taşımacı girişi: plaka + kişisel PIN
CREATE TABLE carrier_pins (
  carrier_id  integer PRIMARY KEY REFERENCES carriers(id) ON DELETE CASCADE,
  pin_hash    text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE carrier_sessions (
  token_hash  text PRIMARY KEY,
  carrier_id  integer NOT NULL REFERENCES carriers(id) ON DELETE CASCADE,
  expires_at  timestamptz NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX carrier_sessions_carrier_idx ON carrier_sessions (carrier_id);

-- Telefon bildirimi abonelikleri ve gönderilen hatırlatmalar
CREATE TABLE push_subscriptions (
  endpoint    text PRIMARY KEY,
  carrier_id  integer NOT NULL REFERENCES carriers(id) ON DELETE CASCADE,
  keys        jsonb NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE reminders_sent (
  carrier_id  integer NOT NULL REFERENCES carriers(id) ON DELETE CASCADE,
  date        text NOT NULL,
  phase       text NOT NULL CHECK (phase IN ('start','end')),
  at          timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (carrier_id, date, phase)
);

CREATE TABLE app_settings (
  key    text PRIMARY KEY,
  value  jsonb NOT NULL
);
