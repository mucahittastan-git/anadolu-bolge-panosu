"""Harita zemini: tek PMTiles dosyası (kara, yeşil alan, su, bütün yollar, demiryolu, binalar, önemli yerler).

Önce ov.py ile seg2/inf/lu/land/water/places parquet, BB=28.3,30.3,40.45,41.65 ile wareas/wseg/wland/wlu/wwater (çevre iller), build_areas.py ve build_3d.py; `pip install tippecanoe`.
Çalıştırma: python build_zemin.py <iş klasörü> <repo kökü>
Çıktı: apps/web/src/data/zemin.pmtiles, apps/web/src/data/yer_ozet.json (mahalle başına yer sayıları)
"""
import collections, glob, json, math, os, re, subprocess, sys
import numpy as np, pyarrow.parquet as pq, shapely
from shapely import STRtree
from shapely.geometry import mapping, shape, box

W, REPO = sys.argv[1], sys.argv[2]
OUT = f'{REPO}/apps/web/src/data'; T = f'{W}/zemin'; os.makedirs(T, exist_ok=True)
BB = box(28.98, 40.78, 29.50, 41.26)
rd = lambda f, c: pq.read_table(f'{W}/ov/{f}.parquet', columns=c + ['geometry'])
geo = lambda t: shapely.from_wkb(t['geometry'].to_numpy(zero_copy_only=False))
name = lambda n: (n or {}).get('primary') or ''


def write(layer, rows):
    with open(f'{T}/{layer}.geojsonl', 'w') as f:
        for p, g, z in rows:
            if g.is_empty: continue
            f.write(json.dumps({'type': 'Feature', 'tippecanoe': z, 'properties': p, 'geometry': mapping(g)}, ensure_ascii=False) + '\n')


net = json.load(open(f'{OUT}/net_sinirlar.json'))['mahalle']['features']
mg = [shape(f['geometry']) for f in net]; mt = STRtree(mg)
mk = [f"{f['properties']['ilce']}|{f['properties']['mahalle']}" for f in net]
out = lambda g: not g.intersects(BB)  # geniş çevreden yalnızca iri alanlar ve ana yollar alınır
t = rd('wareas', ['subtype', 'class'])
write('kara', [({}, shapely.make_valid(g), {'minzoom': 6}) for g, s, c in zip(geo(t), t['subtype'].to_pylist(), t['class'].to_pylist()) if s == 'county' and c == 'land'])

GREEN = {'park': 0, 'grass': 0, 'garden': 0, 'recreation_ground': 0, 'playground': 0, 'forest': 1, 'wood': 1, 'scrub': 1, 'orchard': 1, 'cemetery': 2, 'pitch': 3}
rows = []
for f in ('lu', 'land', 'wlu', 'wland'):
    t = rd(f, ['class', 'names'])
    for g, c, n in zip(geo(t), t['class'].to_pylist(), t['names'].to_pylist()):
        if c in GREEN and g.geom_type.endswith('Polygon'):
            a = g.area * 8.4e9
            if f[0] == 'w' and (a < 2e5 or not out(g)): continue
            if a > 150: rows.append(({'k': GREEN[c], **({'n': name(n)} if name(n) and a > 8000 else {})}, g, {'minzoom': 6 if a > 3e5 else 11 if a > 2e4 else 13}))
write('yesil', rows)
su = []
for f in ('water', 'wwater'):
    t = rd(f, ['subtype'])
    su += [(g, s) for g, s in zip(geo(t), t['subtype'].to_pylist()) if f == 'water' or (g.area * 8.4e9 > 1e5 and out(g))]
write('su', [({}, g, {'minzoom': 6 if g.area * 8.4e9 > 1e5 else 12}) for g, s in su if g.geom_type.endswith('Polygon') and s != 'ocean'])

RC = {'motorway': 0, 'trunk': 1, 'primary': 2, 'secondary': 3, 'tertiary': 4, 'residential': 5, 'unclassified': 5, 'living_street': 5, 'unknown': 5, 'pedestrian': 6, 'service': 6}
MZ = [6, 6, 9, 10, 11, 12, 13]
SHORT = [(r'\bCaddesi\b', 'Cad.'), (r'\bSokağı\b', 'Sok.'), (r'\bSokak\b', 'Sok.'), (r'\bBulvarı\b', 'Blv.')]
roads, rail = [], []
for f in ('seg2', 'wseg'):
    t = rd(f, ['names', 'subtype', 'class', 'routes'])
    for g, n, s, c, r in zip(geo(t), *(t[k].to_pylist() for k in ('names', 'subtype', 'class', 'routes'))):
        if f == 'wseg' and (RC.get(c, 9) > 2 or not out(g)): continue
        if s == 'rail': rail.append(({'k': c or ''}, g, {'minzoom': 10})); continue
        if s != 'road' or c not in RC: continue
        p = {'c': RC[c]}; nm = name(n)
        for a, b in SHORT: nm = re.sub(a, b, nm)
        if nm: p['n'] = nm
        ref = next((x.get('ref') for x in (r or []) if x.get('ref') and re.match(r'^(O-|D[- ]?\d)', x['ref'])), None)
        if ref and RC[c] < 3: p['r'] = ref.split(';')[0]
        roads.append((p, g, {'minzoom': MZ[RC[c]]}))
write('yol', roads); write('ray', rail)

rows = []
for f in glob.glob(f'{OUT}/mahalle3d/*.json'):
    d = json.load(open(f)); ox, oy = d['o']; kx = 1 / (111_320 * math.cos(math.radians(oy)) * 10); ky = 1 / 1_111_320
    for b in d['b']:
        p = np.cumsum(np.array(b[3:]).reshape(-1, 2), axis=0) * [kx, ky] + [ox, oy]
        if len(p) > 2: rows.append(({'h': round(b[0] / 10), 'k': b[1]}, shapely.Polygon(p), {'minzoom': 14}))
write('bina', rows)

# Önemli yerler: kurye için işe yarayanlar önce görünür
CAT = {'hospital': 'hastane', 'shopping_mall': 'avm', 'gas_station': 'akaryakit', 'pharmacy_and_drug_store': 'eczane', 'shipping_or_delivery_service': 'kargo',
       'police_station': 'polis', 'elementary_school': 'okul', 'middle_school': 'okul', 'high_school': 'okul', 'college_university': 'okul', 'muslim_place_of_worship': 'cami',
       'restaurant': 'yemek', 'casual_eatery': 'yemek', 'fast_food_restaurant': 'yemek', 'cafe': 'kafe', 'coffee_shop': 'kafe', 'food_and_beverage_store': 'market', 'convenience_store': 'market',
       'bank_or_credit_union': 'banka', 'parking': 'otopark', 'automotive_service': 'oto', 'vehicle_service': 'oto', 'hotel': 'otel'}
MIN = {'hastane': .75, 'avm': .8, 'akaryakit': .6, 'eczane': .7, 'kargo': .6, 'polis': .7, 'okul': .75, 'cami': .7, 'otopark': .6, 'oto': .8}
PZ = {'ulasim': 12, 'avm': 13, 'hastane': 13, 'okul': 14, 'akaryakit': 14, 'polis': 14}
BAD = re.compile(r'polikli|klinik|estetik|diş|dr\.|doktor|uzm|prof', re.I)
P = []
t = rd('places', ['names', 'basic_category', 'confidence', 'operating_status'])
for g, n, c, q, o in zip(geo(t), *(t[k].to_pylist() for k in ('names', 'basic_category', 'confidence', 'operating_status'))):
    k = CAT.get(c); nm = name(n).strip()
    if not k or not nm or len(nm) > 48 or o == 'permanently_closed' or (q or 0) < MIN.get(k, .85): continue
    if k == 'hastane' and (BAD.search(nm) or not re.search(r'hastane|hospital|medical|tıp', nm, re.I)): continue
    P.append([k, nm, g, q])
t = rd('inf', ['names', 'class'])
for g, n, c in zip(geo(t), t['names'].to_pylist(), t['class'].to_pylist()):
    if c in ('subway_station', 'railway_station', 'ferry_terminal', 'bus_station') and name(n): P.append(['ulasim', name(n), shapely.centroid(g), 1])
P.sort(key=lambda x: -x[3])
seen, rows, cnt = {}, [], {k: collections.Counter() for k in mk}
for k, nm, g, q in P:
    key = (k, re.sub(r'\W', '', nm.lower())[:14])
    if any(g.distance(o) < 0.002 for o in seen.get(key, [])): continue
    seen.setdefault(key, []).append(g)
    hit = mt.query(g, predicate='within'); p = {'k': k, 'n': nm}
    if len(hit): p['m'] = mk[hit[0]]; cnt[mk[hit[0]]][k] += 1
    rows.append((p, g, {'minzoom': PZ.get(k, 14)}))
write('yer', rows)
json.dump(cnt, open(f'{OUT}/yer_ozet.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print(collections.Counter(r[0]['k'] for r in rows))

L = ['kara', 'yesil', 'su', 'yol', 'ray', 'bina', 'yer']
subprocess.run([f'{os.path.dirname(sys.executable)}/tippecanoe', '-q', '-f', '-o', f'{OUT}/zemin.pmtiles', '-Z6', '-z14', '--clip-bounding-box=28.3,40.45,30.3,41.65', '-r1', '--no-feature-limit', '--no-tile-size-limit',
                '--simplification=4', '--no-simplification-of-shared-nodes', '--no-tiny-polygon-reduction', '-y', 'k', '-y', 'c', '-y', 'n', '-y', 'r', '-y', 'h', '-y', 'm'] + sum((['-L', f'{x}:{T}/{x}.geojsonl'] for x in L), []), check=True)
print(round(os.path.getsize(f'{OUT}/zemin.pmtiles') / 1e6, 1), 'MB')
