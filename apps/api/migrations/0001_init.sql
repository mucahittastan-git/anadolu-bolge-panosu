-- Coğrafi referans verisi
CREATE TABLE districts (
  id          serial PRIMARY KEY,
  name        text NOT NULL UNIQUE,
  color       text NOT NULL,
  label_lat   double precision NOT NULL,
  label_lon   double precision NOT NULL,
  geom        jsonb NOT NULL
);

CREATE TABLE neighborhoods (
  id            serial PRIMARY KEY,
  district_id   integer NOT NULL REFERENCES districts(id) ON DELETE CASCADE,
  name          text NOT NULL,
  street_count  integer NOT NULL DEFAULT 0,
  avenue_count  integer NOT NULL DEFAULT 0,
  road_km       real NOT NULL DEFAULT 0,
  area_km2      real NOT NULL DEFAULT 0,
  lat           double precision NOT NULL,
  lon           double precision NOT NULL,
  geom          jsonb,
  UNIQUE (district_id, name)
);

CREATE TABLE roads (
  id                serial PRIMARY KEY,
  district_id       integer NOT NULL REFERENCES districts(id) ON DELETE CASCADE,
  name              text NOT NULL,
  type              text NOT NULL CHECK (type IN ('bulvar','cadde','sokak','yol')),
  length_m          integer NOT NULL DEFAULT 0,
  neighborhood_ids  integer[] NOT NULL DEFAULT '{}'
);
CREATE INDEX roads_district_idx ON roads (district_id);
CREATE INDEX roads_type_idx ON roads (type);
CREATE INDEX roads_nb_idx ON roads USING gin (neighborhood_ids);

CREATE TABLE neighborhood_adjacency (
  a_id      integer NOT NULL REFERENCES neighborhoods(id) ON DELETE CASCADE,
  b_id      integer NOT NULL REFERENCES neighborhoods(id) ON DELETE CASCADE,
  shared_m  integer NOT NULL,
  PRIMARY KEY (a_id, b_id),
  CHECK (a_id < b_id)
);

-- Harita için ek katmanlar (komşu ilçeler, ana yollar, su)
CREATE TABLE map_layers (
  name     text PRIMARY KEY,
  geojson  jsonb NOT NULL
);

-- Operasyon verisi
CREATE TABLE regions (
  id          serial PRIMARY KEY,
  name        text NOT NULL,
  color       text NOT NULL,
  position    integer NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE carriers (
  id          serial PRIMARY KEY,
  full_name   text NOT NULL,
  plate       text,
  phone       text,
  color       text NOT NULL,
  active      boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- Taşımacının bir vardiyadaki görevi. Bir taşımacı her vardiyada en fazla bir bölgede olur.
CREATE TABLE assignments (
  id          serial PRIMARY KEY,
  carrier_id  integer NOT NULL REFERENCES carriers(id) ON DELETE CASCADE,
  region_id   integer NOT NULL REFERENCES regions(id) ON DELETE CASCADE,
  shift       text NOT NULL CHECK (shift IN ('sabah','aksam')),
  position    integer NOT NULL DEFAULT 0,
  UNIQUE (carrier_id, shift)
);

-- Mahalle sahipliği: her vardiyada bir mahalle en fazla bir göreve aittir.
CREATE TABLE assignment_neighborhoods (
  assignment_id    integer NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  neighborhood_id  integer NOT NULL REFERENCES neighborhoods(id) ON DELETE CASCADE,
  shift            text NOT NULL CHECK (shift IN ('sabah','aksam')),
  PRIMARY KEY (neighborhood_id, shift)
);
CREATE INDEX an_assignment_idx ON assignment_neighborhoods (assignment_id);

CREATE TABLE activity_log (
  id       bigserial PRIMARY KEY,
  at       timestamptz NOT NULL DEFAULT now(),
  action   text NOT NULL,
  summary  text NOT NULL,
  payload  jsonb
);
