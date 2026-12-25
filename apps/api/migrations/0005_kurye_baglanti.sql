-- Taşımacı artık plaka ve PIN yerine kendisine gönderilen bağlantıyla girer.
DROP TABLE carrier_pins;

-- davet: WhatsApp'tan gönderilen bağlantı, kısa ömürlü.
-- kurulum: iPhone'da ana ekrana eklenen uygulamanın açılış adresindeki kod; uygulama Safari'nin oturumunu göremez.
CREATE TABLE carrier_links (
  token_hash  text PRIMARY KEY,
  carrier_id  integer NOT NULL REFERENCES carriers(id) ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('davet','kurulum')),
  expires_at  timestamptz NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX carrier_links_carrier_idx ON carrier_links (carrier_id);
