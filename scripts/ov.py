import sys, pyarrow.fs as fs, pyarrow.parquet as pq, pyarrow as pa, concurrent.futures as cf
theme,typ,out=sys.argv[1],sys.argv[2],sys.argv[3]
cols=sys.argv[4].split(',')
import os
X0,X1,Y0,Y1=map(float,os.environ.get("BB","28.98,29.50,40.78,41.26").split(","))
s3=fs.S3FileSystem(anonymous=True,region='us-west-2')
base=f'overturemaps-us-west-2/release/2026-11-18.0/theme={theme}/type={typ}'
files=[i.path for i in s3.get_file_info(fs.FileSelector(base)) if i.path.endswith('.parquet') or 'part' in i.path]
def rgs(p):
    f=pq.ParquetFile(p,filesystem=s3); md=f.metadata; names=f.schema_arrow.names
    sel=[]
    for r in range(md.num_row_groups):
        rg=md.row_group(r); st={}
        for c in range(rg.num_columns):
            col=rg.column(c); pth=col.path_in_schema
            if pth.startswith('bbox.') and col.statistics and col.statistics.has_min_max:
                st[pth]=(col.statistics.min,col.statistics.max)
        if not st: sel.append(r); continue
        if st['bbox.xmin'][0]>X1 or st['bbox.xmax'][1]<X0 or st['bbox.ymin'][0]>Y1 or st['bbox.ymax'][1]<Y0: continue
        sel.append(r)
    return p,sel
tabs=[]
with cf.ThreadPoolExecutor(16) as ex:
    res=list(ex.map(rgs,files))
tot=sum(len(s) for p,s in res); print('rowgroups',tot,file=sys.stderr)
def rd(arg):
    p,r=arg
    f=pq.ParquetFile(p,filesystem=s3)
    t=f.read_row_group(r,columns=cols+['bbox'])
    b=t.column('bbox').combine_chunks()
    import pyarrow.compute as pc
    m=pc.and_(pc.and_(pc.less_equal(b.field('xmin'),X1),pc.greater_equal(b.field('xmax'),X0)),pc.and_(pc.less_equal(b.field('ymin'),Y1),pc.greater_equal(b.field('ymax'),Y0)))
    return t.filter(m)
with cf.ThreadPoolExecutor(16) as ex:
    tabs=list(ex.map(rd,[(p,r) for p,s in res for r in s]))
t=pa.concat_tables(tabs); print('rows',t.num_rows,file=sys.stderr)
pq.write_table(t,out)
