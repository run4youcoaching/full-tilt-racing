# cars_build.py : turns the open licensed source models (see CREDITS in cars_build) into site/cars/<id>.bin
import sys,json,struct,numpy as np,trimesh;sys.path.insert(0,'/home/user/game/tools')
from meshio import load
from PIL import Image
from scipy.sparse import coo_matrix;from scipy.sparse.csgraph import connected_components
R='/home/user/src3p/';SR=R+'stuntrally_stuntrally3/data/cars/';SD=R+'xy008areshsu_speed-dreams-2/data/cars/models/';G=R+'Timo6_vdrift-data/cars/GTV6/'
lin=lambda c:[(int(c[i:i+2],16)/255)**2.2 for i in(1,3,5)]
unit=lambda v:v/np.maximum(np.linalg.norm(v,axis=-1,keepdims=True),1e-12)
class Car:
    def __init__(s,wheels,H):s.t={k:[] for k in('paint','trim','glass','brake')};s.wheels=wheels;s.H=H
    # add triangles (n,3,3); far=False leaves the part out of the low detail version
    def add(s,slot,T,col='#ffffff',rough=.6,metal=0,far=True,crease=38,fine=True):
        T=np.asarray(T,float).reshape(-1,3,3)
        a=np.linalg.norm(np.cross(T[:,1]-T[:,0],T[:,2]-T[:,0]),axis=1);T=T[a>1e-8]
        if len(T):s.t[slot].append(dict(T=T,c=lin(col),r=rough,m=metal,far=far,cr=crease,fine=fine))
        return s
    def box(s,x,y,z,w,h,d,rx=0,ry=0,rz=0,slot='trim',**k):
        m=trimesh.creation.box((w,h,d));M=trimesh.transformations.euler_matrix(rx,ry,rz);M[:3,3]=(x,y,z);m.apply_transform(M);return s.add(slot,m.triangles,**k)
    def both(s,f):f(1);f(-1);return s
    def tube(s,a,b,r,seg=10,slot='trim',**k):
        m=trimesh.creation.cylinder(r,segment=np.array([a,b],float),sections=seg);return s.add(slot,m.triangles,**k)
    def path(s,pts,r,seg=8,n=8,slot='trim',closed=False,**k):
        from scipy.interpolate import CubicSpline
        p=np.array(pts,float);t=np.arange(len(p));c=CubicSpline(t,p);u=np.linspace(0,len(p)-1,(len(p)-1)*n+1);q=c(u);d=unit(c(u,1));up=np.array([0,1.,.01]);A=unit(np.cross(d,up));B=np.cross(A,d);an=np.arange(seg)/seg*2*np.pi
        ring=q[:,None]+r*(np.cos(an)[None,:,None]*A[:,None]+np.sin(an)[None,:,None]*B[:,None]);return s.add(slot,grid(ring,wrap=True),**k)
    def pod(s,x,y,z,w,h,d,**k):
        m=trimesh.creation.uv_sphere(radius=1,count=[12,16]);T=m.triangles.copy();T[...,2]=np.where(T[...,2]<0,T[...,2]*.12,T[...,2]);T=np.sign(T)*np.abs(T)**np.array([.75,.75,1]);return s.add('paint',T*np.array([w,h,d])/2+np.array([x,y,z]),crease=50,**k)
    # wing: aerofoil section swept across the car. prof runs z from leading to trailing edge
    def wing(s,y,z,half,chord,ang,thick=.12,camber=.08,x0=None,bend=None,n=12,slot='trim',**k):
        u=(1-np.cos(np.linspace(0,np.pi,9)))/2;th=thick*(1.48*np.sqrt(u)-.63*u-1.76*u**2+1.42*u**3-.51*u**4)*2.2;cm=-camber*4*u*(1-u)
        pr=np.r_[np.c_[u,cm+th],np.c_[u,cm-th][::-1][1:-1]]*chord;ca,sa=np.cos(ang),np.sin(ang);Z=z-(pr[:,0]*ca-pr[:,1]*sa*0);Y=y+pr[:,1]+pr[:,0]*sa
        xs=np.linspace(-half if x0 is None else x0,half,n);G=np.array([[(x,Yy+(bend(x)[0] if bend else 0),Zz+(bend(x)[1] if bend else 0)) for Yy,Zz in zip(Y,Z)] for x in xs]);s.add(slot,grid(G,wrap=True),**k)
        for g in(G[0],G[-1]):c=g.mean(0);s.add(slot,[(g[i],g[(i+1)%len(g)],c) for i in range(len(g))],**k)
        s.t[slot][-3]['T']=out(s.t[slot][-3]['T']);return s
    # wheel arch flare: strip swept round the arch, meets the body side
    def flare(s,z,y,r,xo,rout,surf,a0=-20,a1=200,lip=.05,slot='paint',curve=.5,**k):
        an=np.radians(np.linspace(a0,a1,26))
        for sd in(1,-1):
            rows=[]
            for a in an:
                f=lambda q:(z+np.cos(a)*q,y+np.sin(a)*q);xb=surf(*f(r+rout));row=[]
                for q,x in((0,xo-lip),(0,xo),(rout*.10,xo+.004),(rout*.35,xo-(xo-xb)*.10),(rout*.62,xo-(xo-xb)*curve*.8),(rout*.85,xo-(xo-xb)*.8),(rout,xb-.006)):
                    zz,yy=f(r+q);row.append((sd*x,yy,zz))
                rows.append(row)
            g=grid(np.array(rows));n=np.cross(g[:,1]-g[:,0],g[:,2]-g[:,0])[:,0].sum()*sd;s.add(slot,g if n>0 else g[:,::-1],crease=50,**k)
        return s
def out(T):
    v=(T[:,0]-T.mean((0,1)))*np.cross(T[:,1]-T[:,0],T[:,2]-T[:,0]);return T if v.sum()>0 else T[:,::-1]
def grid(G,wrap=False):
    a=G[:-1];b=G[1:]
    if wrap:n=lambda q:np.roll(q,-1,1);A,B,C,D=a,b,n(b),n(a)
    else:A,B,C,D=a[:,:-1],b[:,:-1],b[:,1:],a[:,1:]
    f=lambda *q:np.stack(q,2).reshape(-1,3,3);return np.concatenate([f(A,B,C),f(A,C,D)])
def tris(p,ac=False):
    P=p['P'][:,[2,1,0]] if ac else p['P'];F=p['F'][:,::-1] if ac else p['F'];return P[F]
def comps(p):
    _,inv=np.unique(p['P'].round(4),axis=0,return_inverse=True);inv=inv.ravel();f=inv[p['F']];n=inv.max()+1
    k,l=connected_components(coo_matrix((np.ones(len(f)*2),(np.r_[f[:,0],f[:,1]],np.r_[f[:,1],f[:,2]])),(n,n)),directed=False);return l[f[:,0]]
def surf(T,side=1):
    m=trimesh.Trimesh(np.asarray(T).reshape(-1,3),np.arange(len(T)*3).reshape(-1,3),process=False)
    def f(z,y,default=None):
        l,_,_=m.ray.intersects_location([[3,y,z]],[[-1.,0,0]],multiple_hits=False);return float(l[0,0]) if len(l) and l[0,0]>.45*m.vertices[:,0].max()*1.2 else default if default is not None else m.vertices[:,0].max()*.97
    return f
# ---- geometry processing
def normals(T,cr):
    n=np.cross(T[:,1]-T[:,0],T[:,2]-T[:,0]);fn=unit(n);ang=np.zeros(T.shape[:2])
    for i in range(3):a=unit(T[:,(i+1)%3]-T[:,i]);b=unit(T[:,(i+2)%3]-T[:,i]);ang[:,i]=np.arccos(np.clip((a*b).sum(1),-1,1))
    _,vi=np.unique((T.reshape(-1,3)/2e-4).round().astype(int),axis=0,return_inverse=True);vi=vi.ravel();o=np.argsort(vi,kind='stable');st=np.flatnonzero(np.r_[True,np.diff(vi[o])>0]);en=np.r_[st[1:],len(o)]
    w=(np.linalg.norm(n,axis=1)[:,None]*ang).ravel();N=np.zeros((len(vi),3));cc=np.cos(np.radians(cr))
    for a,b in zip(st,en):
        c=o[a:b];f=fn[c//3];d=f@f.T;s=np.where(np.abs(d)>cc[c//3][:,None],np.sign(d),0);N[c]=(s*w[c][None,:])@f
    N=unit(N);bad=np.linalg.norm(N,axis=1)<.5;N[bad]=fn[np.flatnonzero(bad)//3];return N.reshape(-1,3,3)
def subdiv(T,N,A,L):
    e=[(0,1),(1,2),(2,0)];key=(T.reshape(-1,3)/2e-4).round().astype(int);_,vi=np.unique(key,axis=0,return_inverse=True);vi=vi.ravel().reshape(-1,3);nv=vi.max()+1
    mids=np.zeros((len(T),3,3));ek=np.zeros((len(T),3),np.int64);ln=np.zeros((len(T),3))
    for i,(a,b) in enumerate(e):
        p,q=T[:,a],T[:,b];n0,n1=N[:,a],N[:,b];d=q-p;ln[:,i]=np.linalg.norm(d,axis=1);w0=(d*n0).sum(1,keepdims=True);w1=-(d*n1).sum(1,keepdims=True)
        off=-(w0*n0+w1*n1)/8;m=np.linalg.norm(off,axis=1,keepdims=True);off*=np.minimum(1,.06*ln[:,i:i+1]/np.maximum(m,1e-9));mids[:,i]=(p+q)/2+off;lo=np.minimum(vi[:,a],vi[:,b]);hi=np.maximum(vi[:,a],vi[:,b]);ek[:,i]=lo*nv+hi
    _,ei=np.unique(ek,return_inverse=True);ei=ei.ravel();s=np.zeros((ei.max()+1,3));np.add.at(s,ei,mids.reshape(-1,3));cnt=np.bincount(ei)[:,None];mids=(s/cnt)[ei].reshape(-1,3,3);lm=np.zeros(len(cnt));np.maximum.at(lm,ei,ln.ravel());sp=(lm[ei]>L).reshape(-1,3)
    oT,oN,oA=[],[],[]
    for t in range(len(T)):
        P=[*T[t]];Q=[*N[t]];k=sp[t]
        if not k.any():oT.append(P);oN.append(Q);oA.append(A[t]);continue
        for i,(a,b) in enumerate(e):P.append(mids[t,i]);Q.append(Q[a]+Q[b])
        c=k.sum()
        if c==3:f=[(0,3,5),(3,1,4),(5,4,2),(3,4,5)]
        elif c==1:i=int(np.argmax(k));a,b=e[i];o=3-a-b;f=[(a,3+i,o),(3+i,b,o)]
        else:i=int(np.argmin(k));a,b=e[i];o=3-a-b;m1=3+(i+1)%3;m2=3+(i+2)%3;f=[(o,m2,m1),(a,b,m1),(a,m1,m2)]
        for x in f:oT.append([P[j] for j in x]);oN.append([Q[j] for j in x]);oA.append(A[t])
    return np.array(oT),unit(np.array(oN)),np.array(oA)
rng=np.random.default_rng(4)
def ao(P,N,scene,rays=56,far=1.1):
    u=rng.random((len(P),rays));v=(np.arange(rays)+rng.random((len(P),rays)))/rays;r=np.sqrt(v);ph=2*np.pi*u;t=unit(np.cross(N,np.where(np.abs(N[:,:1])>.8,[[0,1.,0]],[[1.,0,0]])));b=np.cross(N,t)
    d=(r*np.cos(ph))[...,None]*t[:,None]+(r*np.sin(ph))[...,None]*b[:,None]+np.sqrt(1-v)[...,None]*N[:,None];o=np.repeat(P+N*.006,rays,0);d=d.reshape(-1,3);acc=np.zeros(len(o))
    for i in range(0,len(o),400000):
        q=slice(i,i+400000);l,ri,_=scene.ray.intersects_location(o[q],d[q],multiple_hits=False);ds=np.linalg.norm(l-o[q][ri],axis=1);w=np.clip(1-ds/far,0,1)**.8;acc[i+ri]=w
    g=np.where(d[:,1]<0,-o[:,1]/np.minimum(d[:,1],-1e-6),9);gr=np.clip(1-g/1.4,0,1)*.7;return 1-np.maximum(acc,gr).reshape(len(P),rays).mean(1)
def finish(car,ident,meta={},L=.11,uvtop=.9):
    occ=[p['T'] for k in('paint','trim','brake') for p in car.t[k]]
    for x,y,z,r,w in car.wheels:
        for s in(1,-1):
            m=trimesh.creation.cylinder(r,w,sections=20);m.apply_transform(trimesh.transformations.rotation_matrix(np.pi/2,[0,1,0]));m.apply_translation((s*x,y,z));occ.append(m.triangles)
    occ=np.concatenate(occ);scene=trimesh.Trimesh(occ.reshape(-1,3),np.arange(len(occ)*3).reshape(-1,3),process=False);blobs=[];head=dict(meta,meshes=[]);off=0
    for lod in(0,1):
        for slot,ps in car.t.items():
            ps=[p for p in ps if p['far'] or not lod]
            if not ps:continue
            T=np.concatenate([p['T'] for p in ps]);cr=np.concatenate([np.full(len(p['T']),p['cr'],float) for p in ps]);A=np.concatenate([np.tile([*p['c'],p['r'],p['m'],p['fine']],(len(p['T']),1)) for p in ps]);N=normals(T,cr)
            if not lod and slot=='paint':
                for _ in range(2):T,N,A=subdiv(T,N,A,L)
            P=T.reshape(-1,3);Q=N.reshape(-1,3);A=np.repeat(A,3,0)
            ku=np.c_[(P/2e-4).round(),(Q*60).round()].astype(int);_,f,inv=np.unique(ku,axis=0,return_index=True,return_inverse=True);inv=inv.ravel();a=ao(P[f],Q[f],scene,56 if not lod else 28)
            if slot!='glass':a=np.maximum(a,ao(P[f],-Q[f],scene,24)*.0)
            a=a[inv]
            if slot=='paint':
                fn=np.repeat(unit(N.sum(1)),3,0);ax,ay,az=np.abs(fn[:,0]),np.where(fn[:,1]>.62,2,0),np.where((np.abs(fn[:,2])>np.abs(fn[:,0])*1.25),1.5,0);LEN=5.9;h=car.H;x,y,z=P.T;v=(1-y/h)*.25
                U=np.where(((ay>ax)&(ay>az))[:,None],np.c_[(LEN/2-z)/LEN,.5-(x+1.25)/2.5*.25],np.where((az>ax)[:,None],np.where((fn[:,2]>0)[:,None],np.c_[(x+1.25)/5,.25-v],np.c_[.5+(1.25-x)/5,.25-v]),np.where((fn[:,0]>0)[:,None],np.c_[(LEN/2-z)/LEN,1-v],np.c_[(z+LEN/2)/LEN,.75-v])));U=(np.clip(U,0,1)*65535).astype('<u2')
            else:U=(np.clip(np.c_[A[:,3],A[:,4]/2],0,1)*65535).astype('<u2')
            V=np.zeros(len(P),dtype=[('p','<i2',3),('_','<i2'),('n','i1',4),('u','<u2',2),('c','u1',4)]);V['p']=(P*6000).round();V['n'][:,:3]=(Q*127).round();V['u']=U;V['c'][:,:3]=(A[:,:3]*255).round();V['c'][:,3]=(a*255).round()
            W,ix=np.unique(V,return_inverse=True);ix=ix.ravel().reshape(-1,3);ix=ix[(ix[:,0]!=ix[:,1])&(ix[:,1]!=ix[:,2])&(ix[:,0]!=ix[:,2])]
            order=np.argsort(ix.min(1));ix=ix[order];vb=W.tobytes();ib=ix.astype('<u4' if len(W)>65535 else '<u2').tobytes();ib+=b'\0'*(-len(ib)%4)
            head['meshes'].append(dict(slot=slot,lod=lod,v=[off,len(W)],i=[off+len(vb),ix.size],w=4 if len(W)>65535 else 2));off+=len(vb)+len(ib);blobs+=[vb,ib];print(ident,'lod',lod,slot,'tris',len(ix),'verts',len(W))
    j=json.dumps(head,separators=(',',':')).encode();j+=b' '*(-len(j)%4);b=b'FTC1'+struct.pack('<I',len(j))+j+b''.join(blobs);open(f'/home/user/game/site/cars/{ident}.bin','wb').write(b);print(ident,len(b)//1024,'KB')
K='#0b0c0d';CARB='#141517';RUB='#08090a'
# ---- V8 supercar
def v8():
    sz=2.83/2.75;tf=lambda T:np.stack([T[...,0]*1.0,T[...,1]+.05,(T[...,2]-1.435)*sz+1.38],-1);c=Car([(.81,.335,1.38,.335,.29),(.81,.335,-1.45,.335,.29)],1.5)
    for p in load(SD+'ls2-bavaria-nb/ls2-bavaria-nb.ac'):
        n=p['name'];T=tf(tris(p,True));P=lambda **k:c.add('paint',T,**k);D=lambda col=K,r=.6,m=0,**k:c.add('trim',T,col,r,m,**k)
        if n.startswith(('niere','kidney','WI_grille','antenna','email_','WI_interieur','WI_sunshade','r_wing','floorpan','trunk_plate')):continue
        if n=='f_bmp':m=T.mean(1);P(far=True) if 0 else c.add('paint',T[~((np.abs(m[:,0])<.36)&(m[:,1]>.40)&(m[:,1]<.60)&(m[:,2]>2.0))])
        elif n.startswith(('body_','hood_p1','hood_aird_top_p2','trunk_p','roofframe','rbmp_p1','rbmp_p3','f_bmp','front_fender','rvmirror_p2','handle','cone_side')):P(far=not n.startswith('handle'))
        elif n in('crease','body_seperator'):D('#050505',.9)
        elif n.startswith('WI_flgt'):c.add('glass',T)
        elif n.startswith('WI_'):c.add('glass',T)
        elif n.startswith('flgt_front'):D('#dfe6ee' if n.endswith('p2') else '#30343a',.12,1)
        elif n=='rlgt':c.add('brake',T)
        elif n.startswith('exhaust') and n!='exhaust_place':D('#8c8f94',.25,1)
        elif n in('DRIVER','DRIVERHAND'):D('#b9bec6',.85,far=False)
        elif n=='head':D('#e9e9e6',.2)
        elif n=='seat':D('#17181b',.8,far=False)
        elif n=='interieur_rollcage':D('#c9ccd0',.45,far=False)
        elif n.startswith('interieur'):D('#17191c' if 'digi' not in n else '#2a4a66',.8,far=n in('interieur_main','interieur_flat'))
        elif n=='rvmirror_p1':D('#aab2ba',.05,1)
        elif n in('wheelhouse','wheel_frame'):D('#060607',.95)
        elif n.startswith(('f_wing','sideskirt','r_diff','r_airdam')):D(CARB,.38,.0)
        elif n.startswith('email'):D(K,.2)
        else:D(K,.55,far='wiper' not in n)
    # plain wide mesh grille with a body colour bar, in place of the original nose badge shapes
    z0=2.215
    for i in range(6):c.box(0,.437+i*.026,z0-.045-i*.006,.70,.008,.03,col='#1d1f22',rough=.5,far=False)
    c.box(0,.505,z0-.085,.76,.20,.03,col='#030303',rough=.95)
    for i in range(13):c.box(-.33+i*.055,.505,z0-.066,.006,.16,.02,rx=-.2,col='#1d1f22',rough=.5,far=False)
    # tall swan-neck rear wing with big end plates, V8 supercar style
    c.wing(1.345,-2.02,.90,.33,-.10,n=9,col=CARB,rough=.32);c.wing(1.40,-2.30,.90,.10,-.55,n=9,col=CARB,rough=.32,far=False)
    def w(s):
        c.box(s*.905,1.31,-2.20,.014,.25,.46,slot='paint');P=[(-1.90,1.0),(-1.96,1.16),(-2.03,1.33),(-2.03,1.405),(-2.12,1.44),(-2.24,1.41),(-2.18,1.32),(-2.12,1.14),(-2.10,.93)]
        for x in(s*.42-.008,s*.42+.008):
            for i in range(1,8):c.add('trim',[[(x,P[j][1],P[j][0]) for j in(0,i,i+1)]],'#1b1d20',.4)
        c.path([(s*.95,.10,-.15),(s*.97,.10,-.30)],.045,n=2,seg=12,col='#7d8085',rough=.25,metal=1)
    c.both(w);c.path([(-.25,1.30,-.55),(-.25,1.45,-.62)],.004,n=2,seg=5,col=K,far=False)
    finish(c,'v8',dict(H=1.5))
# ---- 80s Euro touring car
def touring():
    sz=2.57/2.41;im=np.asarray(Image.open(G+'body00.png').convert('RGB')).astype(int);tf=lambda T:np.stack([T[...,0],(T[...,1]+.47)*1.05+.155,(T[...,2]-1.285)*sz+1.24],-1);c=Car([(.73,.305,1.24,.305,.23),(.73,.305,-1.33,.305,.23)],1.5)
    b=load(G+'body.joe')[0];U=b['U'][b['F']].mean(1);h,w,_=im.shape;px=im[np.clip((U[:,1]%1*h).astype(int),0,h-1),np.clip((U[:,0]%1*w).astype(int),0,w-1)];T=tf(tris(b));r_,g_,b_=px.T
    pd=(U[:,0]>.68)&(U[:,1]%1>.45);tl=(U[:,0]>.30)&(U[:,0]<=.68)&(U[:,1]%1>.77);wh=~pd&~tl;print('paint',wh.sum(),'front lights/grille',pd.sum(),'tail',tl.sum())
    cen=T.mean(1);bump=wh&(cen[:,1]<.40);side=surf(T[wh]);c.add('paint',T[wh])
    hl=pd&(U[:,1]%1<.735)&(r_>120);c.add('trim',T[hl],'#eef3f8',.06,1.6);bk=pd&~hl;sh=bk&(np.abs(T[...,0]).max(1)<.16);zf=T[bk&(np.abs(cen[:,0])<.12)][...,2].max();c.add('trim',T[bk&~sh],K,.45);print('grille z',zf,T[sh][...,1].min() if sh.any() else 0,T[bk][...,1].min(),T[bk][...,1].max());c.box(0,.60,zf-.05,.44,.16,.03,col='#040404',rough=.9)
    red=tl&(r_>140)&(g_<60);amb=tl&(r_>180)&(g_>60)&(b_<60);c.add('brake',T[red]);c.add('trim',T[amb],'#c45a08',.15);c.add('trim',T[tl&~red&~amb],K,.4)
    c.add('trim',tf(tris(load(G+'interior.joe')[0])),'#141517',.85);c.add('glass',tf(tris(load(G+'glass.joe')[0])))
    c.flare(1.24,.305,.345,.880,.105,side,a0=-20,a1=192,curve=.22);c.flare(-1.33,.305,.345,.895,.115,side,a0=-12,a1=200,curve=.22)
    xs=np.linspace(-1,1,25);fr=lambda x,k:2.17-.02*k-.30*abs(x)**3.2;AD=np.array([[(x*(.80+.02*k),yy,fr(x,k)+o) for yy,k,o in((.36,0,-.05),(.33,0,.0),(.235,.5,.012),(.225,.5,-.01),(.13,1,.02),(.10,1,.045))] for x in xs]);c.add('paint',out(grid(AD)),crease=30)
    c.box(0,.27,2.10,.70,.07,.06,col='#040404',rough=.9)
    lp=[[(x*.83,y,(2.235-.30*abs(x)**3.2) if e else 1.75) for e in(0,1)] for y in(.085,.100) for x in xs];n=len(xs);lp=np.array(lp).reshape(2,n,2,3);c.add('trim',np.concatenate([grid(lp[0]),grid(lp[1]),grid(np.stack([lp[0][:,1],lp[1][:,1]],1))]),CARB,.45,crease=20)
    c.wing(1.015,-1.90,.66,.20,.10,n=13,thick=.10,slot='paint',bend=lambda x:(-.05*(abs(x)/.66)**4,.10*(abs(x)/.66)**2))
    def w(s):
        c.box(s*.825,.185,-.05,.035,.09,1.70,slot='paint').box(s*.80,.135,-.05,.10,.02,1.74,col=CARB,rough=.5)
        c.tube((s*.50,.275,2.12),(s*.50,.275,2.165),.050,seg=20,col='#f3e6a8',rough=.08,metal=1.5);c.tube((s*.50,.275,2.11),(s*.50,.275,2.158),.060,seg=20,col=K)
        c.tube((s*.18,.80,1.42),(s*.18,.816,1.42),.016,seg=10,col='#a0a4a8',rough=.2,metal=1,far=False)
        c.pod(s*.83,.985,.49,.15,.10,.20).tube((s*.70,.93,.52),(s*.80,.965,.52),.014,seg=6,col=K).box(s*.82,.985,.475,.085,.07,.004,col='#aab2ba',rough=.05,metal=1,far=False)
        cage=dict(col='#d5d7da',rough=.5,far=False);c.tube((s*.56,.45,-.48),(s*.47,1.20,-.42),.021,**cage).tube((s*.47,1.20,-.42),(s*.50,.62,-1.35),.019,**cage).path([(s*.47,1.20,-.42),(s*.50,1.20,.15),(s*.60,.86,.72),(s*.62,.45,.80)],.019,**cage).tube((s*.62,.55,-.42),(s*.64,.80,.70),.017,**cage)
    c.both(w);c.tube((-.47,1.20,-.42),(.47,1.20,-.42),.021,col='#d5d7da',rough=.5,far=False).tube((-.47,1.18,-.42),(.52,.55,-.45),.018,col='#d5d7da',rough=.5,far=False)
    for i in range(4):c.box(0,.525+i*.026,zf-.012-i*.005,.46,.007,.025,col='#2b2e32',rough=.4,far=False)
    c.tube((.70,.11,-.62),(.88,.105,-.70),.034,seg=14,col='#8a8d92',rough=.25,metal=1);c.path([(-.3,1.27,-.6),(-.3,1.55,-.75)],.0035,n=2,seg=5,col=K,far=False)
    drv(c,(.36,-.03,.04),1.0);finish(c,'touring',dict(H=1.5))
# crash-helmeted driver borrowed from the V8
DR=None
def drv(c,o,s=1,ox=.17,seat=True):
    for p in load(SD+'ls2-bavaria-nb/ls2-bavaria-nb.ac'):
        n=p['name']
        if n in('DRIVER','DRIVERHAND','head','seat'):
            T=tris(p,True);T=np.stack([(T[...,0]+.17)*s+o[0]*1.0,(T[...,1]-.15)*s+.2+o[1],(T[...,2]+.38)*s-.20+o[2]],-1)
            if n=='seat':
                if seat:c.add('trim',T,'#141518',.8,far=False)
            else:c.add('trim',T,'#e9e9e6' if n=='head' else '#b9bec6',.2 if n=='head' else .85,far=n=='head')
# ---- stadium truck
def truck():
    sz=2.80/3.38;fy=lambda y:np.where(y<0,y*.22,y);tf=lambda T:np.stack([T[...,0]*1.02-.02,fy(T[...,1])*.86+.44,(T[...,2]-1.65)*sz+1.40],-1);c=Car([(.96,.47,1.40,.47,.36),(.96,.47,-1.40,.47,.36)],2.0)
    b=load(SR+'MO/MO_body.mesh')[0];T=tf(tris(b));c.add('paint',T);side=surf(T);p=load(SR+'MO/MO_interior.mesh')[0];l=comps(p);raw=tris(p)
    for k in range(l.max()+1):
        t=raw[l==k];lo,hi=t.reshape(-1,3).min(0),t.reshape(-1,3).max(0)
        if k==3:
            q=np.stack([t[...,0]*.94,(t[...,1]+.80)*.62+.47,(t[...,2]+1.80)*sz-1.40],-1);c.add('trim',q,'#3b3e43',.5,.6);continue
        if hi[1]<-.35:continue
        big=len(t)>1000;c.add('trim',tf(t),'#d9dbde' if big else '#24272b',.45,0 if big else .4,far=False)
    c.flare(1.40,.62,.50,1.05,.16,side,a0=2,a1=172,curve=.25,lip=.10);c.flare(-1.40,.62,.50,1.05,.16,side,a0=6,a1=178,curve=.25,lip=.10)
    drv(c,(.38,.53,.18),1.0,seat=False)
    def w(s):
        pipe=dict(col='#d9dbde',rough=.4);y='#e0a800'
        c.tube((s*.34,.60,1.02),(s*.84,.47,1.36),.028,**pipe).tube((s*.34,.60,1.74),(s*.84,.47,1.44),.028,**pipe).tube((s*.40,.86,1.20),(s*.82,.62,1.38),.022,**pipe).tube((s*.40,.86,1.60),(s*.82,.62,1.42),.022,**pipe)
        for z,x in((1.25,.62),(1.55,.62)):c.tube((s*x,.52,z),(s*(x-.08),.98,z),.042,seg=14,col=y,rough=.35).tube((s*x,.50,z),(s*(x-.10),1.20,z),.026,seg=10,col='#b9bdc2',rough=.2,metal=1,far=False)
        c.tube((s*.42,.52,.05),(s*.70,.46,-1.32),.034,**pipe).tube((s*.66,.50,-1.55),(s*.58,1.30,-1.62),.045,seg=14,col=y,rough=.35).tube((s*.66,.47,-1.55),(s*.56,1.42,-1.62),.026,col='#b9bdc2',rough=.2,metal=1,far=False)
        c.tube((s*.55,.50,2.18),(s*.52,.98,2.20),.030,**pipe).box(s*.83,.47,1.40,.05,.26,.16,col='#2a2d31',rough=.5,metal=.5)
        c.path([(s*.95,1.36,.62),(s*1.04,1.40,.60)],.012,n=2,seg=6,col=K).pod(s*1.07,1.42,.57,.13,.17,.13)
    c.both(w);c.box(0,.99,1.95,1.0,.32,.02,col='#050505',rough=.95).box(0,.68,1.93,1.10,.22,.02,col='#050505',rough=.95);P=dict(col='#d9dbde',rough=.4);c.tube((-.55,.50,2.18),(.55,.50,2.18),.034,**P).tube((-.52,.98,2.20),(.52,.98,2.20),.028,**P).tube((-.60,.62,-2.18),(.60,.62,-2.18),.034,**P).box(0,.49,1.98,1.05,.014,.5,rx=.45,col='#b4b8bc',rough=.3,metal=1)
    # light bar, spare wheel
    c.box(0,1.845,.10,1.16,.085,.06,col=K,rough=.4)
    for i in range(6):c.tube((-.47+i*.188,1.845,.125),(-.47+i*.188,1.845,.140),.036,seg=14,col='#fff3cf',rough=.05,metal=1.7)
    m=trimesh.creation.torus(.34,.125,major_sections=28,minor_sections=12);m.apply_transform(trimesh.transformations.rotation_matrix(-np.pi/2-.28,[1,0,0]));m.apply_translation((0,1.36,-1.40));c.add('trim',m.triangles,'#0d0d0e',.9)
    m=trimesh.creation.cylinder(.23,.12,sections=24);m.apply_transform(trimesh.transformations.rotation_matrix(-np.pi/2-.28,[1,0,0]));m.apply_translation((0,1.36,-1.40));c.add('trim',m.triangles,'#c4c7cb',.3,1)
    finish(c,'truck',dict(H=2.0))
# ---- Grand Prix car
def f1():
    sz=3.5/3.06;tf=lambda T,sx=1.13:np.stack([T[...,0]*sx,T[...,1]*1.06+.015,(T[...,2]-1.20)*sz+1.88],-1);c=Car([(.81,.345,1.88,.345,.32),(.81,.345,-1.62,.345,.36)],1.2)
    for p in load(SD+'mp1-vicente/mp1-vicente-src.ac'):
        n=p['name'];sx=1.13
        if 'wing' in n or n.startswith(('Plane','tv.001','mirrors','nose','car_Mat')):continue
        if n in('r_susp','f_susp'):sx=1.10
        if n in('helmet','steering_wheel','driver_body'):sx=1.0
        T=tf(tris(p,True),sx)
        if n=='car_body_0':f=1-.5*np.clip((-.55-T[...,2])/.9,0,1);T[...,1]=np.where(T[...,1]>.70,.70+(T[...,1]-.70)*f,T[...,1]);c.add('paint',T,crease=52)
        elif n in('rear_fin','rear_fin2'):c.add('paint',T,crease=45,far=False)
        elif n=='helmet':c.add('trim',T,'#ffffff',.12);HB=T.reshape(-1,3)
        elif n=='driver_body':c.add('trim',T,'#20242b',.8,far=False)
        elif n=='steering_wheel':c.add('trim',T,'#15171a',.5,far=False)
        elif n.startswith('exhaust'):c.add('trim',T,'#6d655c',.3,1)
        else:c.add('trim',T,CARB,.42)
    a,b=HB.min(0),HB.max(0);m=(a+b)/2;print('helmet',a,b)
    # visor band, halo, mirrors
    v=trimesh.creation.uv_sphere(radius=1,count=[24,24]);q=v.triangles;k=q.mean(1);q=q[(k[:,2]>-.02)&(k[:,1]>.12)&(k[:,1]<.55)];c.add('trim',q*(b-a)/2*1.03+m,'#0a0c10',.04)
    y0=.63;z1=m[2]+.62;c.path([(.36,y0+.02,m[2]-.22),(.345,y0+.13,m[2]+.02),(.27,y0+.20,m[2]+.34),(.13,y0+.215,z1-.04),(0,y0+.215,z1),(-.13,y0+.215,z1-.04),(-.27,y0+.20,m[2]+.34),(-.345,y0+.13,m[2]+.02),(-.36,y0+.02,m[2]-.22)],.030,seg=12,n=6,col='#1a1c1f',rough=.35)
    c.path([(0,y0+.21,z1-.01),(0,y0+.12,z1+.08),(0,y0-.03,z1+.20)],.022,seg=10,col='#1a1c1f',rough=.35)
    # floor and diffuser
    pts=[(.30,1.05),(.62,.92),(.74,.60),(.78,-.2),(.76,-.95),(.52,-1.25),(.50,-1.95)];top=[]
    for i in range(len(pts)-1):
        (x0,za),(x1,zb)=pts[i],pts[i+1]
        for sd in(1,-1):
            for y in(.055,.072):top+=[[(0,y,za),(sd*x0,y,za),(sd*x1,y,zb)],[(0,y,za),(sd*x1,y,zb),(0,y,zb)]]
            top+=[[(sd*x0,.055,za),(sd*x1,.055,zb),(sd*x1,.072,zb)],[(sd*x0,.055,za),(sd*x1,.072,zb),(sd*x0,.072,za)]]
    c.add('trim',top,CARB,.5,crease=20)
    def bend(k):
        def f(x):
            a=abs(x);return (.055*k*max(0,1-a/.32)-.02*k*max(0,(a-.6)/.35), -.10*(a/.95)**2)
        return f
    for i,(y,z,ch,an) in enumerate(((.085,2.98,.17,.02),(.125,2.85,.125,.16),(.165,2.75,.115,.28),(.210,2.665,.105,.40))):
        kw=dict(slot='paint') if i in(1,3) else dict(col=CARB,rough=.35);c.wing(y,z,.93,ch,an,thick=.10,camber=.06,bend=bend(1 if i else .2),n=22 if i<1 else 18,far=True,**kw)
    c.wing(.80,-1.98,.475,.30,.10,thick=.09,camber=.14,n=8,col=CARB,rough=.35).wing(.875,-2.20,.475,.17,.62,thick=.09,camber=.10,n=8,slot='paint').wing(.44,-2.02,.44,.18,.25,n=6,thick=.09,col=CARB,rough=.4)
    def plate(x,o,**k):
        T=[]
        for e in(-.007,.007):T+=[[(x+e,*o[0][::-1]),(x+e,*o[i][::-1]),(x+e,*o[i+1][::-1])] for i in range(1,len(o)-1)]
        for i in range(len(o)):
            a,b=o[i],o[(i+1)%len(o)];T+=[[(x-.007,a[1],a[0]),(x+.007,a[1],a[0]),(x+.007,b[1],b[0])],[(x-.007,a[1],a[0]),(x+.007,b[1],b[0]),(x-.007,b[1],b[0])]]
        T=np.array(T,float);n=np.cross(T[:,1]-T[:,0],T[:,2]-T[:,0]);q=((T.mean(1)-np.r_[x,T.reshape(-1,3).mean(0)[1:]])*n).sum(1)<0;T[q]=T[q][:,::-1];c.add(k.pop('slot','trim'),T,crease=20,**k)
    def w(s):
        plate(s*.94,[(2.92,.05),(2.86,.20),(2.60,.29),(2.42,.27),(2.40,.05)],slot='paint')
        plate(s*.485,[(-1.92,.62),(-1.93,.93),(-1.98,.965),(-2.38,.965),(-2.38,.66),(-2.27,.50),(-2.15,.40),(-2.0,.40)],slot='paint')
        plate(s*.10,[(2.86,.10),(2.86,.27),(2.62,.36),(2.58,.12)],col=CARB,rough=.4)
        c.pod(s*.60,.70,.60,.21,.075,.16).box(s*.60,.70,.582,.165,.05,.004,col='#aab2ba',rough=.04,metal=1,far=False).tube((s*.40,.60,.60),(s*.54,.69,.62),.009,seg=6,col=CARB)
        for i in range(4):plate(s*(.12+i*.12),[(-1.70,.06),(-1.95,.10),(-2.25,.30),(-2.25,.10),(-2.0,.05)],col=CARB,rough=.5,far=False)
        c.box(s*.72,.085,-.2,.012,.05,1.5,col=CARB,rough=.4)
        for i in range(3):plate(s*(.56+i*.05),[(.98-i*.05,.075),(.95-i*.05,.30-i*.03),(.72-i*.05,.33-i*.03),(.55-i*.05,.075)],col=CARB,rough=.4,far=False)
        c.tube((s*.11,.36,-1.62),(s*.66,.34,-1.62),.022,col='#101113')
    c.both(w);c.box(0,.60,-2.10,.022,.42,.16,col=CARB,rough=.4).box(0,.32,-2.33,.10,.10,.10,col=K);c.box(0,.32,-2.385,.075,.09,.012,slot='brake')
    finish(c,'f1',dict(H=1.2,helm=[a.tolist(),b.tolist()]),L=.13)
if __name__=='__main__':
    for n in sys.argv[1:]:globals()[n]()
