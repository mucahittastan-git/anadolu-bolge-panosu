import pyarrow.parquet as pq, json, collections
from shapely import wkb
from shapely.geometry import mapping
ILCE=["Beykoz","Üsküdar","Kadıköy","Ümraniye","Ataşehir","Çekmeköy","Sancaktepe","Sultanbeyli","Maltepe","Kartal","Pendik","Tuzla"]
t=pq.read_table('/home/user/work/ov/areas.parquet').to_pylist()
counties={}
for r in t:
    if r['subtype']=='county': counties[r['names']['primary']]=wkb.loads(r['geometry'])
print(sorted(counties))
out=collections.defaultdict(list); seen=set()
for r in t:
    if r['subtype'] not in ('macrohood','neighborhood'): continue
    g=wkb.loads(r['geometry']); p=g.representative_point()
    hit=[k for k,v in counties.items() if v.contains(p)]
    c=hit[0] if hit else '?'
    key=(c,r['names']['primary'],round(g.area,8))
    if key in seen: continue
    seen.add(key)
    out[c].append((r['names']['primary'],g,r['id'],r['class']))
for k in ILCE: print(k,len(out[k]))
import pickle; pickle.dump((dict(out),{k:counties[k] for k in counties}),open('/home/user/work/areas.pkl','wb'))
