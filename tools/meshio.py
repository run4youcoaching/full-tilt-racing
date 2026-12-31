# Readers for Ogre .mesh and AC3D .ac/.acc, both -> list of parts {name,mat,P(n,3),N(n,3)|None,U(n,2),F(m,3)}
import struct,numpy as np,re
def ogre2(b):
    # Ogre-Next v2.1: half-float positions, normals packed as QTangents
    parts=[];o=b.index(b'\n',2)+1+6;o=b.index(b'\n',o)+1+1;N=[]
    while o<len(b)-6:
        i,l=struct.unpack_from('<HI',b,o)
        if i!=0x4000:break
        e=o+l;q=b.index(b'\n',o+6);m=b[o+6:q].decode('latin1');q+=3
        ii,ll=struct.unpack_from('<HI',b,q);assert ii==0x4300,hex(ii)
        n,w=struct.unpack_from('<IB',b,q+6);r=q+11;f=np.frombuffer(b,'<u4' if w else '<u2',n,r).astype(int);r+=n*(4 if w else 2)
        r+=6;vc,ns=struct.unpack_from('<IB',b,r);r+=5;dl,=struct.unpack_from('<I',b,r+2);k=b[r+6];el=[(b[r+7+2*j],b[r+8+2*j]) for j in range(k)];r+=dl
        dl,=struct.unpack_from('<I',b,r+2);st=b[r+7];d=np.frombuffer(b,np.uint8,vc*st,r+8).reshape(vc,st);off=0;g={}
        for ty,sem in el:
            sz={0x24:8,0x20:8,0x23:4,2:12,1:8,3:16}.get(ty,4);c=d[:,off:off+sz].copy();off+=sz
            g.setdefault(sem,(c.view('<f2') if ty in(0x24,0x23) else c.view('<i2')/32767. if ty==0x20 else c.view('<f4')).astype(float))
        P=g[1][:,:3];Q=g.get(4);nn=None
        if Q is not None and Q.shape[1]==4:
            x,y,z,ww=Q.T;nn=np.stack([1-2*(y*y+z*z),2*(x*y+ww*z),2*(x*z-ww*y)],1)
        parts.append(dict(name='',mat=m,P=P,N=nn,U=g.get(7,np.zeros((vc,2)))[:,:2],F=f.reshape(-1,3)));o=e
    return parts
def ogre(path):
    b=open(path,'rb').read();parts=[];names={}
    if b[:30].find(b'v2.')>0:return ogre2(b)
    def s(o):
        e=b.index(b'\n',o);return b[o:e].decode('latin1'),e+1
    def geo(o,end):
        n,=struct.unpack_from('<I',b,o);o+=4;el=[];buf={}
        while o<end:
            i,l=struct.unpack_from('<HI',b,o);e=o+l;q=o+6
            if i==0x5100:
                while q<e:
                    ii,ll=struct.unpack_from('<HI',b,q);el.append(struct.unpack_from('<5H',b,q+6));q+=ll
            elif i==0x5200:
                bi,vs=struct.unpack_from('<2H',b,q);buf[bi]=(np.frombuffer(b,np.uint8,n*vs,q+4+6).reshape(n,vs))
            else:break
            o=e
        r={}
        for src,ty,sem,off,idx in el:
            c={0:1,1:2,2:3,3:4}.get(ty)
            if c:r[(sem,idx)]=buf[src][:,off:off+4*c].copy().view('<f4').astype(float)
        return r
    def walk(o,end,shared):
        while o<end-5:
            i,l=struct.unpack_from('<HI',b,o);e=o+l;q=o+6
            if i==0x3000:walk(q+1,e,shared)
            elif i==0x5000:shared.update(geo(q,e))
            elif i==0x4000:
                m,q=s(q);sh=b[q];cnt,=struct.unpack_from('<I',b,q+1);w=b[q+5];q+=6
                f=np.frombuffer(b,'<u4' if w else '<u2',cnt,q).astype(int);q+=cnt*(4 if w else 2)
                g=shared
                if not sh:
                    ii,ll=struct.unpack_from('<HI',b,q);g=geo(q+6,q+ll)
                P=g[(1,0)];parts.append(dict(name='',mat=m,P=P,N=g.get((4,0)),U=g.get((7,0),np.zeros((len(P),2)))[:,:2],F=f.reshape(-1,3)))
            elif i==0xA000:
                while q<e:
                    ii,ll=struct.unpack_from('<HI',b,q);k,=struct.unpack_from('<H',b,q+6);names[k],_=s(q+8);q+=ll
            if l<6:break
            o=e
    _,o=s(2);walk(o,len(b),{})
    for k,v in names.items():
        if k<len(parts):parts[k]['name']=v
    return parts
def ac(path):
    L=open(path,encoding='latin1').read().split('\n');i=0;parts=[];mats=[]
    def obj(i,off,rot):
        name='';tex='';V=[];S=[];loc=np.zeros(3);R=np.eye(3);kids=0
        while i<len(L):
            t=L[i].split();i+=1
            if not t:continue
            k=t[0]
            if k=='name':name=L[i-1].split(' ',1)[1].strip('" \r')
            elif k=='data':
                n=int(t[1]);c=0
                while c<n+1 and i<len(L):c+=len(L[i])+1;i+=1
            elif k=='texture' and not tex:tex=t[1].strip('"')
            elif k=='loc':loc=np.array(list(map(float,t[1:4])))
            elif k=='rot':R=np.array(list(map(float,t[1:10]))).reshape(3,3)
            elif k=='numvert':
                n=int(t[1]);V=[list(map(float,L[i+j].split()[:3])) for j in range(n)];i+=n
            elif k=='numsurf':
                for _ in range(int(t[1])):
                    fl=0;mt=0
                    while True:
                        u=L[i].split();i+=1
                        if u[0]=='SURF':fl=int(u[1],16)
                        elif u[0]=='mat':mt=int(u[1])
                        elif u[0]=='refs':
                            n=int(u[1]);r=[L[i+j].split() for j in range(n)];i+=n;S.append((fl,mt,[(int(a[0]),float(a[1]),float(a[2])) for a in r]));break
            elif k=='kids':kids=int(t[1]);break
        M=R.T@np.eye(3);
        W=(np.array(V)@R if len(V) else np.zeros((0,3)))
        W=(W+loc)@rot+off if len(V) else W
        by={}
        for fl,mt,r in S:
            typ=fl&15
            if typ not in(0,4):continue
            T=[(r[0],r[a],r[a+1]) for a in range(1,len(r)-1)] if typ==0 else [(r[a],r[a+1],r[a+2]) if a%2==0 else (r[a+1],r[a],r[a+2]) for a in range(len(r)-2)]
            by.setdefault(mt,[]).extend(T)
        for mt,T in by.items():
            idx={};P=[];U=[];F=[]
            for tri in T:
                f=[]
                for a in tri:
                    if a not in idx:idx[a]=len(P);P.append(W[a[0]]);U.append(a[1:])
                    f.append(idx[a])
                F.append(f)
            parts.append(dict(name=name,mat=f'{mats[mt] if mt<len(mats) else mt}|{tex}',P=np.array(P),N=None,U=np.array(U),F=np.array(F)))
        for _ in range(kids):
            while i<len(L) and not L[i].startswith('OBJECT'):i+=1
            i=obj(i+1,(loc@rot)+off,R@rot)
        return i
    while i<len(L):
        if L[i].startswith('MATERIAL'):mats.append(L[i].split('"')[1] if '"' in L[i] else str(len(mats)))
        if L[i].startswith('OBJECT'):i=obj(i+1,np.zeros(3),np.eye(3));continue
        i+=1
    return parts
def joe(path):
    b=open(path,'rb').read();_,_,nf,_=struct.unpack_from('<4I',b,0);f=np.frombuffer(b,'<u2',nf*9,16).reshape(nf,3,3).astype(int);o=16+nf*18
    nv,nt,nn=struct.unpack_from('<3I',b,o);o+=12;v=np.frombuffer(b,'<f4',nv*3,o).reshape(-1,3);o+=nv*12;n=np.frombuffer(b,'<f4',nn*3,o).reshape(-1,3);o+=nn*12;t=np.frombuffer(b,'<f4',nt*2,o).reshape(-1,2)
    k=np.stack([f[:,0].ravel(),f[:,1].ravel(),f[:,2].ravel()],1);u,inv=np.unique(k,axis=0,return_inverse=True)
    ax=lambda q:np.stack([-q[:,0],q[:,2],q[:,1]],1).astype(float)
    return [dict(name='',mat='',P=ax(v[u[:,0]]),N=ax(n[u[:,1]]),U=t[u[:,2]].astype(float),F=inv.reshape(-1,3)[:,::-1])]
def load(p):return ogre(p) if p.endswith('.mesh') else joe(p) if p.endswith('.joe') else ac(p)
if __name__=='__main__':
    import sys
    for p in sys.argv[1:]:
        q=load(p);print('##',p.split('/')[-1],'tris',sum(len(a['F']) for a in q))
        A=np.vstack([a['P'] for a in q if len(a['P'])]);print('  box',A.min(0).round(2),A.max(0).round(2))
        for a in q:print('  ',a['name'][:26],'|',a['mat'][:50],len(a['F']),'c',((a['P'].min(0)+a['P'].max(0))/2).round(2),'s',(a['P'].max(0)-a['P'].min(0)).round(2))
