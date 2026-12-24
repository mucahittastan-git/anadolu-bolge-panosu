"""3D mahalle verisi ve net sınırlar.

Önce: ov.py ile areas/bld/seg/lu/land/inf/water parquet dosyaları, ardından build_areas.py (areas.pkl).
Çalıştırma: python build_3d.py <iş klasörü> <repo kökü>

Çıktı:
  apps/web/src/data/mahalle3d/<slug>.json   mahalle başına bina, yol, yeşil alan, ağaç, su (desimetre, mahalle merkezine göre)
  apps/web/src/data/net_sinirlar.json       ortak kenarları birebir çakışan mahalle ve ilçe sınırları (~2 m hassasiyet)
Kaynak: Overture Maps (OpenStreetMap, Microsoft, Google bina izleri).
"""
import collections, json, math, os, pickle, re, sys
import numpy as np, pyarrow.parquet as pq, shapely
from shapely import STRtree
from shapely.geometry import mapping

W, REPO = sys.argv[1], sys.argv[2]
ILCE = ["Beykoz", "Üsküdar", "Kadıköy", "Ümraniye", "Ataşehir", "Çekmeköy", "Sancaktepe", "Sultanbeyli", "Maltepe", "Kartal", "Pendik", "Tuzla"]
OUT = f'{REPO}/apps/web/src/data'
MY = 111_132.0
TR = str.maketrans('çğıöşüâîûÇĞİÖŞÜI', 'cgiosuaiucgiosui')
slug = lambda *p: re.sub(r'[^a-z0-9]+', '-', ' '.join(p).translate(TR).lower()).strip('-')
RC = {'motorway': 0, 'trunk': 1, 'primary': 2, 'secondary': 3, 'tertiary': 4, 'residential': 5, 'unclassified': 5, 'living_street': 5, 'unknown': 5, 'pedestrian': 6, 'service': 6}
GREEN = {'park': 0, 'grass': 0, 'garden': 0, 'recreation_ground': 0, 'playground': 0, 'forest': 1, 'wood': 1, 'scrub': 1, 'orchard': 1, 'cemetery': 2, 'pitch': 3, 'track': 3}
# Yükseklik verisi olmayan binalarda ilçeye göre tipik kat sayısı
TYP = {'Beykoz': 3, 'Üsküdar': 5, 'Kadıköy': 6, 'Ümraniye': 5, 'Ataşehir': 6, 'Çekmeköy': 4, 'Sancaktepe': 4, 'Sultanbeyli': 4, 'Maltepe': 5, 'Kartal': 5, 'Pendik': 5, 'Tuzla': 4}


def kind(c):
    if c == 'mosque': return 3
    if c in ('school', 'university', 'kindergarten', 'hospital', 'college'): return 2
    if c in ('industrial', 'commercial', 'warehouse', 'retail', 'office', 'supermarket', 'factory', 'manufacture'): return 1
    if c in ('shed', 'greenhouse', 'roof', 'garage', 'garages', 'hut', 'carport', 'cabin'): return 4
    return 0


def main():
    out, _ = pickle.load(open(f'{W}/areas.pkl', 'rb'))
    mah = [(il, n.replace(' Mahallesi', '').replace(' Mahalesi', ''), g) for il in ILCE for n, g, *_ in out[il]]
    geoms = np.array([m[2] for m in mah], dtype=object)
    os.makedirs(f'{OUT}/mahalle3d', exist_ok=True)

    print('coverage geçerli:', shapely.coverage_is_valid(geoms))
    # Komşu mahalleler aynı kenarı paylaşsın diye topoloji korunarak sadeleştirilir
    net = shapely.set_precision(shapely.coverage_simplify(geoms, 0.00003), 1e-6)
    fc = lambda rows: {'type': 'FeatureCollection', 'features': [{'type': 'Feature', 'properties': p, 'geometry': mapping(g)} for p, g in rows]}
    ilce = [({'ilce': il}, shapely.union_all([net[i] for i in range(len(mah)) if mah[i][0] == il], grid_size=1e-6)) for il in ILCE]
    json.dump({'mahalle': fc([({'ilce': m[0], 'mahalle': m[1]}, net[i]) for i, m in enumerate(mah)]), 'ilce': fc(ilce)},
              open(f'{OUT}/net_sinirlar.json', 'w'), ensure_ascii=False, separators=(',', ':'))

    tree = STRtree(geoms)
    rd = lambda f, cols: pq.read_table(f'{W}/ov/{f}.parquet', columns=cols + ['geometry'])
    geo = lambda t: shapely.from_wkb(t['geometry'].to_numpy(zero_copy_only=False))
    col = lambda t, c: t[c].to_pylist()

    b = rd('bld', ['height', 'num_floors', 'class']); bg = geo(b); bc = shapely.centroid(bg)
    H, F, C = col(b, 'height'), col(b, 'num_floors'), col(b, 'class')
    known = np.array([i for i in range(len(H)) if (F[i] and 0 < F[i] < 70) or H[i]])
    kval = np.array([F[i] if F[i] else H[i] / 3.1 for i in known], float)
    ktree = STRtree(bc[known])
    q = tree.query(bc, predicate='within')
    byb = collections.defaultdict(list)
    for i, m in zip(*q): byb[m].append(i)

    s = rd('seg', ['names', 'subtype', 'class']); sg = geo(s)
    SN, SS, SC = col(s, 'names'), col(s, 'subtype'), col(s, 'class')
    layers = []
    for f in ('lu', 'land'):
        t = rd(f, ['class']); layers.append((geo(t), col(t, 'class')))
    lg = np.concatenate([x[0] for x in layers]); lc = sum((x[1] for x in layers), [])
    w = rd('water', ['subtype']); wg = geo(w)
    inf = rd('inf', ['class']); ig = geo(inf); ic = col(inf, 'class')
    T = {k: STRtree(g) for k, g in dict(s=sg, l=lg, w=wg, i=ig).items()}
    seen, total = set(), 0

    for mi, (il, ad, g) in enumerate(mah):
        o = g.representative_point(); ox, oy = round(o.x, 6), round(o.y, 6)
        kx = 111_320 * math.cos(math.radians(oy))
        loc = lambda gg: shapely.transform(gg, lambda c: (c - [ox, oy]) * [kx, MY])
        gl = loc(g)

        def flat(c):
            p = np.rint(np.asarray(c)[:, :2] * 10).astype(int)
            d = np.vstack([p[:1], np.diff(p, axis=0)])
            return d.ravel().tolist()
        polys = lambda x: [p for p in shapely.get_parts(x) if p.geom_type == 'Polygon' and p.area > 20]
        lines = lambda x: [p for p in shapely.get_parts(shapely.line_merge(x) if x.geom_type == 'MultiLineString' else x) if p.geom_type == 'LineString' and p.length > 4]

        B = []
        for i in byb[mi]:
            for p in shapely.get_parts(loc(bg[i])):
                if p.area < 18: continue
                p = p.simplify(0.4)
                k = kind(C[i]); est = 0
                if H[i]: h = H[i]
                elif F[i] and F[i] < 70: h = F[i] * 3.1
                elif k == 3: h, est = 11, 1
                elif k == 4 or p.area < 45: h, est = 3, 1
                elif k == 1: h, est = 9, 1
                else:
                    near = ktree.query(bc[i].buffer(0.0016))
                    base = float(np.median(kval[near])) if len(near) >= 4 else TYP[il]
                    if p.area < 90: base = min(base, 3)
                    r = ((int(abs(bc[i].x * 1e6)) * 73856093) ^ (int(abs(bc[i].y * 1e6)) * 19349663)) % 1000 / 1000
                    h, est = max(1, round(base + (r - .5) * 2.4)) * 3.1, 1
                B.append([round(h * 10), k, est] + flat(p.exterior.coords[:-1]))
        R = []
        clip = g.buffer(0.00012)
        for i in T['s'].query(clip, predicate='intersects'):
            if SS[i] != 'road' or SC[i] not in RC: continue
            nm = (SN[i] or {}).get('primary') if SN[i] else None
            for ln in lines(loc(shapely.intersection(sg[i], clip)).simplify(0.5)):
                R.append([RC[SC[i]], nm or '', flat(ln.coords)])
        G, TR_ = [], []
        for i in T['l'].query(g, predicate='intersects'):
            c = lc[i]
            if c == 'tree': TR_ += [round(v * 10) for v in shapely.get_coordinates(loc(lg[i]))[0]]
            elif c in GREEN:
                for p in polys(loc(shapely.intersection(shapely.make_valid(lg[i]), g)).simplify(1.5)):
                    G.append([GREEN[c]] + flat(p.exterior.coords[:-1]))
        WA = [flat(p.exterior.coords[:-1]) for i in T['w'].query(g, predicate='intersects') for p in polys(loc(shapely.intersection(shapely.make_valid(wg[i]), g)).simplify(1.5))]
        P = {'traffic_signals': [], 'bus_stop': []}
        for i in T['i'].query(g, predicate='intersects'):
            if ic[i] in P: P[ic[i]] += [round(v * 10) for v in shapely.get_coordinates(loc(ig[i]))[0]]
        sl = slug(il, ad); assert sl not in seen, sl; seen.add(sl)
        S = [flat(p.exterior.coords[:-1]) for p in shapely.get_parts(gl.simplify(0.7))]
        d = dict(ilce=il, ad=ad, o=[ox, oy], s=S, b=B, r=R, g=G, t=TR_, w=WA, l=P['traffic_signals'], d=P['bus_stop'])
        txt = json.dumps(d, ensure_ascii=False, separators=(',', ':')); total += len(txt)
        open(f'{OUT}/mahalle3d/{sl}.json', 'w').write(txt)
    print(len(seen), 'mahalle', round(total / 1e6, 1), 'MB', sum(len(v) for v in byb.values()), 'bina', len(known), 'bilinen kat')


main()
