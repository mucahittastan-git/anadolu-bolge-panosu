import pickle,json,csv,collections
from shapely import STRtree
ILCE=["Beykoz","Üsküdar","Kadıköy","Ümraniye","Ataşehir","Çekmeköy","Sancaktepe","Sultanbeyli","Maltepe","Kartal","Pendik","Tuzla"]
out,_=pickle.load(open('/home/user/work/areas.pkl','rb'))
mah=[]
for il in ILCE:
    for n,g,i,cl in out[il]:
        mah.append((il,n.replace(' Mahallesi','').replace(' Mahalesi',''),g))
geo=[m[2] for m in mah];tree=STRtree(geo)
K=111000*0.87  # approx m/deg mixed
pairs=[]
for i,(il,n,g) in enumerate(mah):
    gb=g.buffer(0.00025)
    for j in tree.query(gb,predicate='intersects'):
        if j<=i or mah[j][0]==il: continue
        L=geo[j].boundary.intersection(gb).length*K
        if L>=80: pairs.append((il,n,mah[j][0],mah[j][1],round(L)))
pairs.sort(key=lambda p:(ILCE.index(p[0]),p[1],ILCE.index(p[2]),p[3]))
D='/mnt/project-files/bolge-dagilim/veri'
with open(f'{D}/ilceler_arasi_komsu_mahalleler.csv','w',newline='',encoding='utf-8-sig') as f:
    w=csv.writer(f);w.writerow(['ilce_1','mahalle_1','ilce_2','mahalle_2','ortak_sinir_m']);w.writerows(pairs)
adj=collections.defaultdict(list)
for a,b,c,d,L in pairs: adj[a+'|'+b].append([c+'|'+d,L]); adj[c+'|'+d].append([a+'|'+b,L])
json.dump(adj,open('/home/user/site/data/komsuluk.json','w'),ensure_ascii=False,separators=(',',':'))
il=collections.defaultdict(lambda:[0,0])
for a,b,c,d,L in pairs:
    k=tuple(sorted([a,c],key=ILCE.index)); il[k][0]+=1; il[k][1]+=L
for k,v in sorted(il.items(),key=lambda x:(ILCE.index(x[0][0]),ILCE.index(x[0][1]))): print(k[0],'—',k[1],v[0],'çift',round(v[1]/1000,1),'km')
print(len(pairs))
