-- 0006'da eski bölgesi yanlış yazıldığı için iki akşam taşımacısı yerinde kalmıştı.
-- Yalnızca eski bölgesinde duranı taşır: panelden elle yapılmış değişikliğin üstüne yazmaz.
WITH hedef AS (
  SELECT a.id, yeni.id AS region_id,
    (SELECT coalesce(max(x.position), -1) + 1 FROM assignments x WHERE x.region_id = yeni.id AND x.shift = 'aksam') AS position
  FROM (VALUES
    ('34 DNZ 494', 'Çekmeköy Bölgesi', 'Ümraniye Bölgesi'),
    ('34 KOE 626', 'Ataşehir Bölgesi', 'Çekmeköy Bölgesi')
  ) v(plaka, eski, yeni)
  JOIN carriers c ON c.plate = v.plaka
  JOIN regions eski ON eski.name = v.eski
  JOIN regions yeni ON yeni.name = v.yeni
  JOIN assignments a ON a.carrier_id = c.id AND a.region_id = eski.id AND a.shift = 'aksam'
  WHERE NOT EXISTS (SELECT 1 FROM assignments x WHERE x.carrier_id = c.id AND x.region_id = yeni.id AND x.shift = 'aksam')
), tasinan AS (
  UPDATE assignments a SET region_id = h.region_id, position = h.position FROM hedef h WHERE a.id = h.id
  RETURNING a.id, a.carrier_id
), mahalle AS (
  INSERT INTO assignment_neighborhoods (assignment_id, neighborhood_id, shift)
  SELECT t.id, n.id, 'aksam'
  FROM tasinan t JOIN carriers c ON c.id = t.carrier_id AND c.plate = '34 KOE 626'
  JOIN neighborhoods n ON n.name = 'Taşdelen' JOIN districts d ON d.id = n.district_id AND d.name = 'Çekmeköy'
  ON CONFLICT DO NOTHING
)
INSERT INTO activity_log (action, summary)
SELECT 'assignment.move', 'Akşam bölgeleri 25 Aralık listesine göre tamamlandı' WHERE EXISTS (SELECT 1 FROM tasinan);
