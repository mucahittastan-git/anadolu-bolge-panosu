-- Başlangıç verisi 25 Aralık'ta değişti; daha önce kurulan sunucu o günkü akşam ekibini burada alır.
-- Yalnızca eski ekip olduğu gibi duruyorsa çalışır: panelden elle yapılmış değişikliğin üstüne yazmaz.
DO $$
DECLARE
  bolge_id jsonb;
BEGIN
  IF (SELECT count(*) FROM carriers WHERE plate IN ('34 BRE 565', '34 GLN 952')) <> 2
     OR EXISTS (SELECT 1 FROM carriers WHERE plate IN ('34 ETH 604', '06 CMD 556', '34 GAD 071')) THEN
    RETURN;
  END IF;
  SELECT jsonb_object_agg(name, id) INTO bolge_id FROM regions;
  IF NOT bolge_id ?& ARRAY['Üsküdar Bölgesi', 'Kadıköy Bölgesi', 'Ümraniye Bölgesi', 'Ataşehir Bölgesi', 'Çekmeköy Bölgesi', 'Maltepe Bölgesi'] THEN
    RETURN;
  END IF;

  DELETE FROM carriers WHERE plate IN ('34 BRE 565', '34 GLN 952');

  WITH yeni AS (
    INSERT INTO carriers (full_name, plate, color) VALUES
      ('Yusuf Çakır', '06 CMD 556', '#00a862'), ('Barış Ünsal', '34 ETH 604', '#562898'), ('Çağrı', '34 GAD 071', '#e67700')
    RETURNING id, plate
  )
  INSERT INTO assignments (carrier_id, region_id, shift, position)
  SELECT y.id, (bolge_id ->> v.bolge)::int, 'aksam', v.sira
  FROM yeni y JOIN (VALUES ('06 CMD 556', 'Üsküdar Bölgesi', 0), ('34 ETH 604', 'Kadıköy Bölgesi', 0), ('34 GAD 071', 'Kadıköy Bölgesi', 1)) v(plaka, bolge, sira) ON v.plaka = y.plate;

  UPDATE assignments a SET region_id = (bolge_id ->> v.yeni)::int, position = 2
  FROM carriers c JOIN (VALUES
    ('35 CSZ 699', 'Ümraniye Bölgesi', 'Kadıköy Bölgesi'), ('34 DNZ 494', 'Kartal Bölgesi', 'Ümraniye Bölgesi'),
    ('34 SV 4062', 'Kadıköy Bölgesi', 'Ataşehir Bölgesi'), ('34 KOE 626', 'Sancaktepe Bölgesi', 'Çekmeköy Bölgesi')
  ) v(plaka, eski, yeni) ON v.plaka = c.plate
  WHERE a.carrier_id = c.id AND a.shift = 'aksam' AND a.region_id = (bolge_id ->> v.eski)::int;

  INSERT INTO assignments (carrier_id, region_id, shift, position)
  SELECT id, (bolge_id ->> 'Maltepe Bölgesi')::int, 'aksam', 2 FROM carriers WHERE plate = '35 CSZ 699'
  ON CONFLICT DO NOTHING;

  INSERT INTO assignment_neighborhoods (assignment_id, neighborhood_id, shift)
  SELECT a.id, n.id, 'aksam'
  FROM assignments a JOIN carriers c ON c.id = a.carrier_id AND c.plate = '34 KOE 626'
  JOIN neighborhoods n ON n.name = 'Taşdelen' JOIN districts d ON d.id = n.district_id AND d.name = 'Çekmeköy'
  WHERE a.shift = 'aksam' AND a.region_id = (bolge_id ->> 'Çekmeköy Bölgesi')::int
  ON CONFLICT DO NOTHING;

  INSERT INTO activity_log (action, summary) VALUES ('carrier.update', 'Akşam ekibi 25 Aralık listesine göre güncellendi');
END $$;
