-- Bir taşımacı aynı vardiyada birden çok bölgeye bakabilir; aynı bölgede iki kez yer alamaz.
ALTER TABLE assignments DROP CONSTRAINT assignments_carrier_id_shift_key;
ALTER TABLE assignments ADD CONSTRAINT assignments_carrier_id_region_id_shift_key UNIQUE (carrier_id, region_id, shift);
