# Rail scan (Pavel, 2026-11-20: "use a tool to measure the location of the gap from the models before placing"): casts vertical rays down a glTF hull at side offset X and
# prints the highest surface per 0.1 m along the length (z = the bow axis the game's `bow` uses). A run where the height drops to the deck is a gap in the rail: a gun spot.
# Usage: python3 -I tools/rail-scan.py public/assets/models/ship-small.glb 2.1 -4 4.5   (model, x, z from, z to; '-' = no hull there)
import json,struct,sys
def tris(path):
    b=open(path,'rb').read(); n=struct.unpack('<I',b[12:16])[0]; j=json.loads(b[20:20+n]); bo=20+n+8
    mesh=j['meshes'][j['nodes'][0]['mesh']]; out=[]
    def acc(i,fmt,size):
        a=j['accessors'][i]; bv=j['bufferViews'][a['bufferView']]; off=bo+bv.get('byteOffset',0)+a.get('byteOffset',0); st=bv.get('byteStride',size)
        return [struct.unpack(fmt,b[off+k*st:off+k*st+size]) for k in range(a['count'])]
    for p in mesh['primitives']:
        P=acc(p['attributes']['POSITION'],'<fff',12)
        ct=j['accessors'][p['indices']]['componentType']
        I=[x[0] for x in acc(p['indices'],'<H' if ct==5123 else '<I',2 if ct==5123 else 4)]
        out+=[(P[I[k]],P[I[k+1]],P[I[k+2]]) for k in range(0,len(I),3)]
    return out
def hit(T,x,z):
    best=None
    for a,b,c in T:
        # barycentric in xz
        d=(b[2]-c[2])*(a[0]-c[0])+(c[0]-b[0])*(a[2]-c[2])
        if abs(d)<1e-9: continue
        l1=((b[2]-c[2])*(x-c[0])+(c[0]-b[0])*(z-c[2]))/d; l2=((c[2]-a[2])*(x-c[0])+(a[0]-c[0])*(z-c[2]))/d; l3=1-l1-l2
        if min(l1,l2,l3)<-1e-6: continue
        y=l1*a[1]+l2*b[1]+l3*c[1]
        if best is None or y>best: best=y
    return best
T=tris(sys.argv[1]); x=float(sys.argv[2])
for k in range(int(float(sys.argv[3])*10),int(float(sys.argv[4])*10)+1):
    z=k/10; y=hit(T,x,z); print(f"{z:+.1f} {'-' if y is None else f'{y:.2f}'}")
