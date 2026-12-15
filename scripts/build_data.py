import pickle, json, csv, collections, os
import pyarrow.parquet as pq
from shapely import wkb, STRtree
from shapely.geometry import mapping
from shapely.ops import unary_union
ILCE=["Beykoz","Üsküdar","Kadıköy","Ümraniye","Ataşehir","Çekmeköy","Sancaktepe","Sultanbeyli","Maltepe","Kartal","Pendik","Tuzla"]
out,counties=pickle.load(open('/home/user/work/areas.pkl','rb'))
mah=[]
for il in ILCE:
    for n,g,i,cl in out[il]:
        short=n.replace(' Mahallesi','').replace(' Mahalesi','')
        if short=='Yeni Mahalle': short='Yeni Mahalle'
        mah.append(dict(ilce=il,ad=short,tam=n,g=g,id=f"{il}|{short}"))
geoms=[m['g'] for m in mah]; tree=STRtree(geoms)
t=pq.read_table('/home/user/work/ov/seg.parquet',columns=['names','subtype','class','geometry']).to_pylist()
import re
def norm(n):
    n=' '.join(n.strip().split())
    for a,b in [(r'\bSokağı$','Sokak'),(r'\bSk\.?$','Sokak'),(r'\bSok\.?$','Sokak'),(r'\bCaddesi$','Cadde'),(r'\bCd\.?$','Cadde'),(r'\bCad\.?$','Cadde'),(r'\bBulvarı$','Bulvar'),(r'\bBlv\.?$','Bulvar')]:
        n=re.sub(a,b,n)
    return n
SKIP={'footway','path','steps','cycleway','bridleway','track','sidewalk','crosswalk'}
streets=collections.defaultdict(lambda: collections.defaultdict(lambda:[0.0,set()]))
M_PER_DEG=111000*0.76
for r in t:
    if r['subtype']!='road' or not r['names'] or not r['names'].get('primary'): continue
    nm=norm(r['names']['primary']); cl=r['class']
    if cl in SKIP and not any(w in nm for w in ('Sokak','Sk','Cadde','Cd','Bulvar')): continue
    if cl in ('motorway',): continue
    g=wkb.loads(r['geometry'])
    for idx in tree.query(g,predicate='intersects'):
        L=g.intersection(geoms[idx]).length*M_PER_DEG
        if L<15 and g.length*M_PER_DEG>30: continue
        s=streets[idx][nm]; s[0]+=L; s[1].add(cl)
os.makedirs('/mnt/project-files/bolge-dagilim/veri',exist_ok=True)
D='/mnt/project-files/bolge-dagilim/veri'
def kind(n):
    l=n.lower()
    for k,ws in [('Bulvar',('bulvar',)),('Cadde',('cadde','cd.',' cd')),('Sokak',('sokak','sk.',' sk','sokağı'))]:
        if any(w in l for w in ws): return k
    return 'Diğer'
rows=[];summary=[]
for idx,m in enumerate(mah):
    ss=streets.get(idx,{})
    names=sorted(ss, key=lambda x: x.lower())
    for n in names: rows.append([m['ilce'],m['ad'],n,kind(n),round(ss[n][0]),'/'.join(sorted(ss[n][1]))])
    c=m['g'].representative_point()
    summary.append(dict(ilce=m['ilce'],mahalle=m['ad'],sokak_sayisi=len(names),
        cadde=sum(1 for n in names if kind(n)=='Cadde'),sokak=sum(1 for n in names if kind(n)=='Sokak'),
        yol_km=round(sum(v[0] for v in ss.values())/1000,1),alan_km2=round(m['g'].area*(111.0*111.0*0.76),2),lat=round(c.y,5),lon=round(c.x,5)))
    m['n']=len(names); m['names']=names
with open(f'{D}/sokaklar.csv','w',newline='',encoding='utf-8-sig') as f:
    w=csv.writer(f); w.writerow(['ilce','mahalle','sokak_cadde','tur','uzunluk_m','osm_sinif']); w.writerows(rows)
with open(f'{D}/mahalleler.csv','w',newline='',encoding='utf-8-sig') as f:
    w=csv.DictWriter(f,fieldnames=list(summary[0])); w.writeheader(); w.writerows(summary)
# geojson simplified
def simp(g,tol): return mapping(g.simplify(tol,preserve_topology=True))
fc={'type':'FeatureCollection','features':[{'type':'Feature','properties':{'ilce':m['ilce'],'mahalle':m['ad'],'sokak':m['n']},'geometry':simp(m['g'],0.00012)} for m in mah]}
json.dump(fc,open(f'{D}/mahalle_sinirlari.geojson','w'),ensure_ascii=False,separators=(',',':'))
fi={'type':'FeatureCollection','features':[{'type':'Feature','properties':{'ilce':k},'geometry':simp(counties[k],0.0003)} for k in ILCE]}
json.dump(fi,open(f'{D}/ilce_sinirlari.geojson','w'),ensure_ascii=False,separators=(',',':'))
nb=[k for k in counties if k not in ILCE]
fn={'type':'FeatureCollection','features':[{'type':'Feature','properties':{'ilce':k},'geometry':simp(counties[k],0.0006)} for k in nb]}
json.dump(fn,open(f'{D}/komsu_ilceler.geojson','w'),ensure_ascii=False,separators=(',',':'))
json.dump({m['id']:m['names'] for m in mah},open(f'{D}/sokaklar_by_mahalle.json','w'),ensure_ascii=False,separators=(',',':'))
for il in ILCE:
    ms=[s for s in summary if s['ilce']==il]; print(il,len(ms),'mahalle',sum(s['sokak_sayisi'] for s in ms),'sokak-kayıt')
print(len(rows))
