// The four car classes: numbers for the physics, and procedurally modelled bodies.
import * as T from '../lib/three.module.min.js';
import {clamp,lerp,canvas} from './util.js';

// m kg, P watts, dims metres. a = front axle to centre of mass, b = rear axle to centre of mass.
export const CARS=[
 {id:'f1',name:'Grand Prix F1',tag:'1,000 hp, huge downforce',m:760,P:745e3,a:1.88,b:1.62,tw:1.62,cg:.29,Iz:1050,mu:1.72,slip:.105,CdA:1.28,ClA:4.3,aero:.45,maxSteer:.30,vmax:94,gears:8,rpm:12500,idle:4500,shift:.035,brake:5.2,bb:.58,k:155e3,c:8200,trav:.06,rad:.345,ww:.34,arb:.6,dirtMu:.45,len:5.4,wid:1.9,hgt:1.0,rwd:1,snd:'v6',cam:[5.6,1.75,.62],hood:[.0,1.02,-.32],coast:.10},
 {id:'v8',name:'V8 Supercar',tag:'650 hp, 1.4 tonnes, rear drive',m:1370,P:485e3,a:1.38,b:1.45,tw:1.62,cg:.45,Iz:2350,mu:1.34,slip:.125,CdA:1.0,ClA:1.15,aero:.42,maxSteer:.38,vmax:82,gears:6,rpm:7500,idle:1500,shift:.07,brake:2.4,bb:.63,k:92e3,c:7200,trav:.09,rad:.335,ww:.29,arb:.5,dirtMu:.5,len:4.95,wid:1.96,hgt:1.36,rwd:1,snd:'v8',cam:[5.9,1.95,.8],hood:[0,1.13,.92],coast:.14},
 {id:'touring',name:"80s Euro Tourer",tag:'300 hp, light, box flares',m:1040,P:226e3,a:1.24,b:1.33,tw:1.46,cg:.47,Iz:1550,mu:1.17,slip:.135,CdA:.74,ClA:.22,aero:.4,maxSteer:.42,vmax:69,gears:5,rpm:8300,idle:1300,shift:.12,brake:1.9,bb:.62,k:58e3,c:4300,trav:.11,rad:.305,ww:.23,arb:.45,dirtMu:.55,len:4.4,wid:1.78,hgt:1.38,rwd:1,snd:'i4',cam:[5.4,1.95,.85],hood:[0,1.17,.80],coast:.12},
 {id:'truck',name:'Stadium Truck',tag:'600 hp, half a metre of suspension',m:1320,P:450e3,a:1.40,b:1.40,tw:1.92,cg:.66,Iz:2700,mu:1.10,slip:.19,CdA:1.55,ClA:.05,aero:.5,maxSteer:.52,vmax:62,gears:4,rpm:7800,idle:1500,shift:.09,brake:1.5,bb:.56,k:31e3,c:3700,trav:.42,rad:.47,ww:.36,arb:.22,dirtMu:.90,len:4.7,wid:2.3,hgt:2.0,rwd:1,snd:'v8',cam:[6.6,2.6,1.1],hood:[0,1.72,1.0],coast:.15},
];

// ---------- mesh helpers ----------
const V=(x,y,z)=>new T.Vector3(x,y,z);
class MB{constructor(){this.p=[];this.n=[];this.u=[];this.c=[]}
 geo(g,m,col='#fff',map){g=g.index?g.toNonIndexed():g;if(m)g.applyMatrix4(m);const c=new T.Color(col),P=g.attributes.position,N=g.attributes.normal;for(let i=0;i<P.count;i++){this.p.push(P.getX(i),P.getY(i),P.getZ(i));this.n.push(N.getX(i),N.getY(i),N.getZ(i));this.c.push(c.r,c.g,c.b);this.u.push(0,0)}return this}
 box(x,y,z,w,h,d,col,rx=0,ry=0,rz=0){return this.geo(new T.BoxGeometry(w,h,d),new T.Matrix4().compose(V(x,y,z),new T.Quaternion().setFromEuler(new T.Euler(rx,ry,rz)),V(1,1,1)),col)}
 both(f){f(1);f(-1);return this}
 tube(a,b,r,col,s=8){a=V(...a);b=V(...b);const d=b.clone().sub(a),l=d.length(),g=new T.CylinderGeometry(r,r,l,s,1);return this.geo(g,new T.Matrix4().compose(a.add(b).multiplyScalar(.5),new T.Quaternion().setFromUnitVectors(V(0,1,0),d.normalize()),V(1,1,1)),col)}
 curve(pts,r,col,seg=24,rs=8,closed=false){return this.geo(new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(p=>V(...p)),closed),seg,r,rs,closed),null,col)}
 build(){const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(this.p,3));g.setAttribute('normal',new T.Float32BufferAttribute(this.n,3));g.setAttribute('uv',new T.Float32BufferAttribute(this.u,2));g.setAttribute('color',new T.Float32BufferAttribute(this.c,3));return g}}

// monotone cubic interpolation over uneven knots
function pchip(xs,ys){const n=xs.length,h=[],d=[],m=[];for(let i=0;i<n-1;i++){h[i]=xs[i+1]-xs[i];d[i]=(ys[i+1]-ys[i])/h[i]}m[0]=d[0];m[n-1]=d[n-2];for(let i=1;i<n-1;i++){if(d[i-1]*d[i]<=0)m[i]=0;else{const a=2*h[i]+h[i-1],b=h[i]+2*h[i-1];m[i]=(a+b)/(a/d[i-1]+b/d[i])}}
 return x=>{let i=0;while(i<n-2&&x>xs[i+1])i++;const t=clamp((x-xs[i])/h[i],0,1),a=t*t,b=a*t;return(2*b-3*a+1)*ys[i]+(b-2*a+t)*h[i]*m[i]+(-2*b+3*a)*ys[i+1]+(b-a)*h[i]*m[i+1]}}

// texture atlas regions, metres -> uv
const LEN=5.9,HL=LEN/2;
const REG=H=>({L:(x,y,z)=>[(HL-z)/LEN,1-(1-y/H)*.25],R:(x,y,z)=>[(z+HL)/LEN,.75-(1-y/H)*.25],T:(x,y,z)=>[(HL-z)/LEN,.5-(x+1.25)/2.5*.25],F:(x,y,z)=>[(x+1.25)/2.5*.5,.25-(1-y/H)*.25],B:(x,y,z)=>[.5+(1.25-x)/2.5*.5,.25-(1-y/H)*.25]});

// loft a symmetric body: st = [z, [[x,y],...]] front to back, sections run sill -> centreline
function loft(mb,H,st,o={}){
 st=[...st].sort((a,b)=>a[0]-b[0]);const zs=st.map(s=>s[0]),M=st[0][1].length,fx=[],fy=[];for(let k=0;k<M;k++){fx.push(pchip(zs,st.map(s=>s[1][k][0])));fy.push(pchip(zs,st.map(s=>s[1][k][1])))}
 const sub=o.sub||4,step=o.step||.07,z0=zs[0],z1=zs[zs.length-1],Z=new Set(zs);for(let z=z0;z<z1;z+=step)Z.add(z);const ar=o.arches||[];
 for(const a of ar){for(let i=0;i<=16;i++)Z.add(a.z-a.r*Math.cos(i/16*Math.PI));Z.add(a.z-a.r-.001);Z.add(a.z+a.r+.001)}
 const zl=[...Z].filter(z=>z>=z0&&z<=z1).sort((a,b)=>a-b).filter((z,i,A)=>!i||z-A[i-1]>.0004);
 const rows=zl.map(z=>{const cp=[];for(let k=0;k<M;k++)cp.push([fx[k](z),fy[k](z)]);const r=[];for(let k=0;k<M-1;k++){const p0=cp[Math.max(0,k-1)],p1=cp[k],p2=cp[k+1],p3=k+2<M?cp[k+2]:[-cp[M-2][0],cp[M-2][1]];const ten=o.ten||.42;for(let s=0;s<sub;s++){const t=s/sub,q=[0,1].map(c=>{const m1=(p2[c]-p0[c])*ten,m2=(p3[c]-p1[c])*ten,a=t*t,b=a*t;return(2*b-3*a+1)*p1[c]+(b-2*a+t)*m1+(-2*b+3*a)*p2[c]+(b-a)*m2});r.push(q)}}r.push([0,cp[M-1][1]]);
  const yb=r[0][1],kS=(o.side||3)*sub,ys=r[kS][1];for(const a of ar){const d=z-a.z;if(Math.abs(d)<=a.r){const h=a.y+Math.sqrt(Math.max(0,a.r*a.r-d*d));for(let k=0;k<=kS;k++){const f=(r[k][1]-yb)/(ys-yb);r[k][1]=h+(ys-h)*f}}
   const R=Math.hypot(d,0);if(a.flare)for(let k=0;k<=kS+sub;k++){const e=Math.hypot(d,r[k][1]-a.y)-a.r;const f=a.flare*(1-clamp(e/(a.fw||.16),0,1)**2);if(Math.abs(d)<a.r+(a.fw||.16)&&f>0)r[k][0]+=f}}
  return r});
 const nr=rows.length,nk=rows[0].length;const pt=(i,k,s)=>[rows[i][k][0]*s,rows[i][k][1],zl[i]];
 const nm=[];for(let i=0;i<nr;i++)for(let k=0;k<nk;k++){const a=pt(Math.max(0,i-1),k,1),b=pt(Math.min(nr-1,i+1),k,1),c=pt(i,Math.max(0,k-1),1),d=k<nk-1?pt(i,k+1,1):[-rows[i][k-1][0],rows[i][k-1][1],zl[i]];const u=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],v=[d[0]-c[0],d[1]-c[1],d[2]-c[2]];let n=[v[1]*u[2]-v[2]*u[1],v[2]*u[0]-v[0]*u[2],v[0]*u[1]-v[1]*u[0]];const l=Math.hypot(...n)||1;nm.push(n.map(q=>q/l))}
 const G=REG(H),off=o.off||[0,0,0],mir=o.mirror!==false;
 const tri=(s,ids)=>{const P=ids.map(([i,k])=>{const p=pt(i,k,s);return[p[0]+off[0]*(o.offMir?s:1),p[1]+off[1],p[2]+off[2]]}),N=ids.map(([i,k])=>{const n=nm[i*nk+k];return[n[0]*s,n[1],n[2]]});const a=[0,1,2].map(c=>(N[0][c]+N[1][c]+N[2][c])/3);const ax=Math.abs(a[0]),ay=a[1]*(o.topBias||.9),az=Math.abs(a[2])*(o.fBias||.95);const kc=(ids[0][1]+ids[1][1]+ids[2][1])/3,zc=(zl[ids[0][0]]+zl[ids[1][0]]+zl[ids[2][0]])/3;const R=o.reg||(o.sk?(zc>(o.zF??9)?'F':zc<(o.zB??-9)?'B':kc>o.sk*sub?'T':s>0?'L':'R'):null)||(ay>ax&&ay>az?'T':az>ax?(a[2]>0?'F':'B'):a[0]>0?'L':'R');
  for(let j=0;j<3;j++){mb.p.push(...P[j]);mb.n.push(...N[j]);mb.u.push(...G[R](...P[j]));mb.c.push(1,1,1)}};
 for(const s of mir?[1,-1]:[1])for(let i=0;i<nr-1;i++)for(let k=0;k<nk-1;k++){const a=[i,k],b=[i+1,k],c=[i+1,k+1],d=[i,k+1];if(s>0){tri(s,[a,d,b]);tri(s,[b,d,c])}else{tri(s,[a,b,d]);tri(s,[b,c,d])}}
 // end caps
 for(const e of[0,nr-1]){const nz=e?1:-1,cy=(rows[e][0][1]+rows[e][nk-1][1])/2;for(const s of[1,-1])for(let k=-1;k<nk-1;k++){const A=k<0?[0,rows[e][0][1],zl[e]]:pt(e,k,s),B=pt(e,k+1,s),C=[0,cy,zl[e]];const o3=(s*nz>0)?[A,B,C]:[B,A,C];for(const p of o3){const q=[p[0]+off[0],p[1]+off[1],p[2]+off[2]];mb.p.push(...q);mb.n.push(0,0,nz);mb.u.push(...G[nz>0?'F':'B'](...q));mb.c.push(1,1,1)}}}
}
const sec=(w,yb,ys,yt,cr,bx=.96)=>[[w*bx,yb],[w*.995,lerp(yb,ys,.3)],[w,lerp(yb,ys,.68)],[w*.982,ys],[w*.90,lerp(ys,yt,.8)],[w*.62,yt+cr*.6],[w*.3,yt+cr*.9],[0,yt+cr]];
const box=(w,yb,ys,yt,cr)=>[[w*.97,yb],[w*.995,lerp(yb,ys,.35)],[w,lerp(yb,ys,.75)],[w*.985,ys],[w*.945,yt-.005],[w*.62,yt+cr*.7],[w*.3,yt+cr*.95],[0,yt+cr]];
const house=(wb,yb,wt,yt,cr=.02)=>[[wb,yb-.06],[wb*.99,lerp(yb,yt,.3)],[lerp(wb,wt,.72),lerp(yb,yt,.72)],[wt*1.02,lerp(yb,yt,.955)],[wt*.88,yt],[wt*.45,yt+cr*.8],[0,yt+cr]];

// ---------- paint ----------
const FONT='"Saira Condensed","Arial Narrow",Arial,sans-serif';
function livery(S,H,fn){return canvas(S,S,g=>{const q=S/4;
 const view=(x,y,w,h,mx,ox,sx,flip)=>f=>{g.save();g.beginPath();g.rect(x,y,w,h);g.clip();g.translate(x,y);g.scale(w/mx,h/(sx||H));f(g);g.restore()};
 // coordinates handed to the painter: sides (z,y), top (z,x), front/back (x,y), always in metres
 const mk=(X,Y,Wd,Hd,span,vspan,toU,toV,tf)=>({fill(c){g.fillStyle=c;g.fillRect(X,Y,Wd,Hd)},pt:(a,b)=>[X+toU(a)/span*Wd,Y+toV(b)/vspan*Hd],
  poly(c,p){g.beginPath();p.forEach((q,i)=>{const[a,b]=this.pt(q[0],q[1]);i?g.lineTo(a,b):g.moveTo(a,b)});g.closePath();g.fillStyle=c;g.fill();return this},
  line(c,w,p,cl){g.beginPath();p.forEach((q,i)=>{const[a,b]=this.pt(q[0],q[1]);i?g.lineTo(a,b):g.moveTo(a,b)});if(cl)g.closePath();g.strokeStyle=c;g.lineWidth=w*Wd/span;g.lineJoin='round';g.stroke();return this},
  oval(c,a,b,ra,rb){const[x,y]=this.pt(a,b);g.beginPath();g.ellipse(x,y,ra/span*Wd,(rb||ra)/vspan*Hd,0,0,7);g.fillStyle=c;g.fill();return this},
  text(t,a,b,h,c,o={}){const[x,y]=this.pt(a,b);g.save();g.translate(x,y);g.scale(Wd/span/100,Hd/vspan/100);if(o.rot)g.rotate(o.rot);g.font=`${o.it?'italic ':''}${o.wt||800} ${h*100}px ${FONT}`;g.textAlign='center';g.textBaseline='middle';g.fillStyle=c;if(o.st){g.strokeStyle=o.st;g.lineWidth=h*14;g.lineJoin='round';g.strokeText(t,0,0)}g.fillText(t,0,0);g.restore();return this}});
 const v={L:mk(0,0,S,q,LEN,H,z=>HL-z,y=>H-y),R:mk(0,q,S,q,LEN,H,z=>z+HL,y=>H-y),T:mk(0,2*q,S,q,LEN,2.5,z=>HL-z,x=>x+1.25),F:mk(0,3*q,S/2,q,2.5,H,x=>x+1.25,y=>H-y),B:mk(S/2,3*q,S/2,q,2.5,H,x=>1.25-x,y=>H-y),sides(f){f(v.L);f(v.R)},all(c){g.fillStyle=c;g.fillRect(0,0,S,S)}};fn(v,g)})}
const GLASS='#0b0f13',SHUT='rgba(0,0,0,.55)';

const TEAMS={
 f1:[['#c5101a','#f4f4f2','#111'],['#0f7f78','#0a0c10','#e9e9e9'],['#f07f13','#20242b','#5fc3e8'],['#14306e','#d8222a','#ffd12b'],['#f2f3f4','#d0121b','#15171b'],['#1b5fd0','#eef2f6','#0d1830'],['#0c5a3e','#d6ff3b','#0c0d0f'],['#23262c','#f3d200','#f3d200']],
 v8:[['#0b3fa8','#f5f6f7','#f2c400'],['#c8131b','#f5f5f3','#15171b'],['#17191d','#7ed321','#e9ebee'],['#f4f5f6','#1b57c9','#d9141c'],['#f26a12','#121418','#fff'],['#f4c400','#141414','#c8131b'],['#0c8a5a','#f4f4f2','#0d1b16'],['#5b1fa0','#ffd21a','#f4f4f4']],
 touring:[['#f5f5f2','#0a57a8','#d0141c'],['#f2c800','#14161a','#d5141b'],['#1a1c20','#c9a449','#c9a449'],['#c3121a','#f5f5f2','#f5f5f2'],['#f5f5f2','#e8541a','#1a1c20'],['#1757a6','#f2f3f3','#f2c800'],['#0a6a45','#f4f4f0','#e8c21a'],['#d7dade','#0f2f66','#e33a1c']],
 truck:[['#e8380d','#111317','#fff'],['#1565d8','#f3f5f7','#ffcf1f'],['#111317','#38d430','#fff'],['#f6c800','#111317','#d8141a'],['#f3f5f7','#d8141a','#111317'],['#6a1fb0','#ff8a14','#fff'],['#0d7d6d','#f3f5f7','#ffcf1f'],['#c4121a','#ffcf1f','#fff']]};
export const teamCount=8,teamColor=(id,i)=>TEAMS[id][i%8];
const NUM=[8,17,55,23,97,3,31,64];
const SPON=['REDGUM','VELOCE','ARDEN','WARATAH','KOOKABURRA','NULLARBOR','APEX','CONTOUR'];

const PAINT={
 v8(v,[a,b,c],n,s){v.all(a);
  v.sides(p=>{p.poly(b,[[2.6,.1],[2.6,.36],[.5,.42],[-.7,.72],[-1.5,1.1],[-2.7,1.1],[-2.7,.1]]);p.poly(c,[[2.6,.36],[2.6,.41],[.52,.47],[-.68,.77],[-1.48,1.15],[-1.62,1.15],[-.72,.70],[.5,.42]]);
   p.poly('#0c0d0f',[[2.5,.0],[2.5,.17],[-2.5,.17],[-2.5,0]]);
   p.poly(GLASS,[[.80,.93],[.22,1.235],[-.42,1.265],[-.42,.94]]);p.poly(GLASS,[[-.50,.94],[-.50,1.262],[-.98,1.215],[-1.42,1.0],[-1.36,.96]]);
   p.line(SHUT,.012,[[.92,.86],[.86,.24],[-.46,.24],[-.47,.92]]);p.line(SHUT,.012,[[-.47,.24],[-1.04,.30],[-1.1,.62],[-1.0,.92]]);
   p.poly('#15171a',[[-.30,.80],[-.42,.80],[-.42,.83],[-.30,.83]]);
   p.poly('#f6f6f4',[[.70,.36],[.70,.80],[.05,.80],[.05,.36]]);p.text(String(n),.375,.565,.40,'#111');
   p.text(SPON[s],-.79,.42,.115,a);p.text(SPON[(s+3)%8],1.98,.50,.105,c);p.text('SOUTHERN CROSS',.2,.285,.075,c)});
  v.T.poly(b,[[2.6,-.16],[2.6,.16],[-2.6,.16],[-2.6,-.16]]).poly(c,[[2.6,.16],[2.6,.21],[-2.6,.21],[-2.6,.16]]).poly(c,[[2.6,-.16],[2.6,-.21],[-2.6,-.21],[-2.6,-.16]]);
  v.T.poly(GLASS,[[1.03,-.72],[1.03,.72],[.34,.57],[.34,-.57]]).poly(a,[[.52,-.62],[.52,.62],[.30,.56],[.30,-.56]]).text(SPON[s],.43,0,.13,'#fff',{rot:-Math.PI/2});
  v.T.poly(GLASS,[[-.98,-.52],[-.98,.52],[-1.66,.62],[-1.66,-.62]]);v.T.text(String(n),-.28,0,.62,'#fff',{rot:-Math.PI/2,st:'#111'});
  v.T.poly('#0c0d0f',[[1.72,.28],[1.72,.62],[1.42,.58],[1.42,.30]]).poly('#0c0d0f',[[1.72,-.28],[1.72,-.62],[1.42,-.58],[1.42,-.30]]).line(SHUT,.012,[[2.2,-.84],[1.0,-.86],[1.0,.86],[2.2,.84]]).line(SHUT,.012,[[-1.75,-.78],[-1.75,.78]]);
  v.F.fill(a);v.F.poly('#0b0c0e',[[-.62,.18],[.62,.18],[.70,.44],[-.70,.44]]).poly('#0b0c0e',[[-.50,.52],[.50,.52],[.46,.60],[-.46,.60]]);for(let i=0;i<5;i++)v.F.line('#2a2d31',.012,[[-.66,.21+i*.05],[.66,.21+i*.05]]);
  v.F.both=0;for(const q of[1,-1]){v.F.poly('#dfe8f0',[[q*.60,.55],[q*.90,.60],[q*.90,.67],[q*.58,.62]]);v.F.oval('#fff',q*.72,.60,.045);v.F.oval('#0b0c0e',q*.80,.30,.08,.07)}v.F.text(SPON[s],0,.48,.07,'#fff');
  v.B.fill(a);v.B.poly('#0b0c0e',[[-.9,.1],[.9,.1],[.82,.46],[-.82,.46]]).poly('#17191c',[[-.84,.70],[.84,.70],[.86,.84],[-.86,.84]]);for(const q of[1,-1])v.B.poly('#a80f12',[[q*.42,.72],[q*.86,.72],[q*.87,.83],[q*.42,.80]]);v.B.text(SPON[s],0,.58,.12,'#fff')},
 touring(v,[a,b,c],n,s){v.all(a);
  v.sides(p=>{p.poly(b,[[2.4,.52],[2.4,.62],[-2.4,.80],[-2.4,.60]]);p.poly(c,[[2.4,.45],[2.4,.505],[-2.4,.575],[-2.4,.46]]);p.poly('#141619',[[2.4,.0],[2.4,.24],[-2.4,.24],[-2.4,0]]);p.poly('#1b1d21',[[2.4,.415],[2.4,.45],[-2.4,.45],[-2.4,.415]]);
   p.poly(GLASS,[[.74,.93],[.28,1.29],[-.36,1.31],[-.36,.93]]);p.poly(GLASS,[[-.44,.93],[-.44,1.31],[-.98,1.27],[-1.28,.97],[-1.26,.93]]);p.line('#0c0d0f',.03,[[.80,.905],[-1.30,.905]]);
   p.line(SHUT,.012,[[.78,.9],[.76,.27],[-.40,.27],[-.40,.93]]);p.line(SHUT,.010,[[-.9,.27],[-1.22,.6],[-1.24,.9]]);p.poly('#0e0f11',[[-.22,.80],[-.36,.80],[-.36,.835],[-.22,.835]]);
   p.poly('#f7f7f5',[[.60,.30],[.60,.82],[-.02,.82],[-.02,.30]]);p.line('#111',.012,[[.60,.30],[.60,.82],[-.02,.82],[-.02,.30]],1);p.text(String(n),.29,.55,.42,'#111');
   p.text(SPON[s],-.62,.69,.13,'#fff',{it:1,st:'rgba(0,0,0,.35)'});p.text(SPON[(s+2)%8],1.72,.63,.075,'#fff',{it:1,st:'rgba(0,0,0,.35)'})});
  v.T.poly(b,[[2.5,.18],[2.5,.42],[-2.5,.42],[-2.5,.18]]).poly(c,[[2.5,.10],[2.5,.16],[-2.5,.16],[-2.5,.10]]);
  v.T.poly(GLASS,[[.93,-.66],[.93,.66],[.38,.55],[.38,-.55]]).poly(b,[[.55,-.60],[.55,.60],[.36,.55],[.36,-.55]]).text(SPON[s],.455,0,.115,'#fff',{rot:-Math.PI/2}).poly(GLASS,[[-1.02,-.54],[-1.02,.54],[-1.40,.61],[-1.40,-.61]]).text(String(n),-.3,0,.55,'#111',{rot:-Math.PI/2,st:'#fff'});
  v.T.line(SHUT,.012,[[2.0,-.72],[.98,-.74],[.98,.74],[2.0,.72]]).line(SHUT,.012,[[-1.46,-.70],[-1.46,.70]]);
  v.F.fill(a);v.F.poly('#0d0e10',[[-.76,.60],[.76,.60],[.76,.80],[-.76,.80]]).poly('#0d0e10',[[-.55,.22],[.55,.22],[.55,.36],[-.55,.36]]).poly('#1b1d21',[[-.9,.40],[.9,.40],[.9,.52],[-.9,.52]]);for(const q of[1,-1]){for(const x of[.42,.63]){v.F.oval('#cfd6dc',q*x,.70,.088);v.F.oval('#f4f8fb',q*x,.70,.075);v.F.oval('#aab4bd',q*x,.69,.04)}v.F.oval('#ffe27a',q*.68,.29,.07);v.F.poly('#e0811a',[[q*.72,.52],[q*.88,.52],[q*.88,.57],[q*.72,.57]])}
  v.F.poly('#b9bec4',[[-.10,.61],[.10,.61],[.10,.79],[-.10,.79]]).poly('#0d0e10',[[-.085,.625],[-.01,.625],[-.01,.775],[-.085,.775]]).poly('#0d0e10',[[.085,.625],[.01,.625],[.01,.775],[.085,.775]]);
  v.B.fill(a);v.B.poly('#1b1d21',[[-.9,.36],[.9,.36],[.9,.50],[-.9,.50]]).poly('#0d0e10',[[-.8,.1],[.8,.1],[.8,.26],[-.8,.26]]);for(const q of[1,-1]){v.B.poly('#a51216',[[q*.40,.64],[q*.80,.64],[q*.80,.82],[q*.40,.82]]);v.B.poly('#d98a1e',[[q*.68,.64],[q*.80,.64],[q*.80,.82],[q*.68,.82]]);v.B.line('#0d0e10',.01,[[q*.40,.73],[q*.80,.73]])}v.B.poly('#f2f2ee',[[-.26,.66],[.26,.66],[.26,.78],[-.26,.78]]).text('RP·'+n,0,.717,.10,'#111')},
 truck(v,[a,b,c],n,s){v.all(a);
  v.sides(p=>{p.poly(b,[[-2.6,.5],[-2.6,1.5],[-.7,1.5],[-.1,.5]]);p.poly(c,[[-.1,.5],[-.7,1.5],[-.82,1.5],[-.22,.5]]);p.poly('#0e0f12',[[2.5,.3],[2.5,.62],[-2.5,.62],[-2.5,.3]]);
   p.poly(GLASS,[[.86,1.30],[.42,1.74],[-.26,1.76],[-.26,1.30]]);p.line(SHUT,.014,[[.90,1.26],[.80,.66],[-.32,.66],[-.32,1.30]]);
   p.poly('#f6f6f4',[[.68,.70],[.68,1.20],[-.12,1.20],[-.12,.70]]);p.text(String(n),.28,.945,.50,'#111');p.text(SPON[s],-1.42,1.20,.22,'#fff',{it:1,st:'rgba(0,0,0,.5)'});p.text(SPON[(s+4)%8],1.62,1.20,.10,c,{it:1})});
  v.T.poly(b,[[2.5,-.3],[2.5,.3],[.9,.55],[.9,-.55]]).text(String(n),1.62,0,.55,'#fff',{rot:-Math.PI/2,st:'#111'}).poly(GLASS,[[.96,-.74],[.96,.74],[.44,.64],[.44,-.64]]).poly(a,[[.58,-.66],[.58,.66],[.42,.62],[.42,-.62]]).text(SPON[s],.50,0,.12,'#fff',{rot:-Math.PI/2});
  v.T.poly('#0c0d0f',[[-.5,-.80],[-.5,.80],[-2.6,.80],[-2.6,-.80]]);
  v.F.fill(a);v.F.poly('#0c0d0f',[[-.62,.78],[.62,.78],[.62,1.10],[-.62,1.10]]).poly('#0e0f12',[[-1,.3],[1,.3],[1,.70],[-1,.70]]);for(let i=0;i<4;i++)v.F.line('#33373c',.016,[[-.6,.83+i*.075],[.6,.83+i*.075]]);for(const q of[1,-1]){v.F.poly('#dfe8f0',[[q*.66,.86],[q*.88,.88],[q*.88,1.06],[q*.66,1.06]]);v.F.oval('#fff',q*.77,.97,.06)}v.F.text(SPON[s],0,.945,.14,'#fff');
  v.B.fill(b);v.B.poly('#0e0f12',[[-1,.3],[1,.3],[1,.72],[-1,.72]]);for(const q of[1,-1])v.B.poly('#a81014',[[q*.74,.84],[q*.88,.84],[q*.88,1.16],[q*.74,1.16]]);v.B.text(String(n),0,1.0,.36,'#fff',{st:'#111'})},
 f1(v,[a,b,c],n,s){v.all(a);
  v.sides(p=>{p.poly(b,[[.6,0],[.9,.34],[-.4,.50],[-1.9,.98],[-3,.98],[-3,0]]);p.poly(c,[[.9,.34],[.9,.37],[-.4,.53],[-1.9,1.02],[-1.9,.96],[-.4,.49]]);p.poly('#0b0c0e',[[2.9,0],[2.9,.10],[-2.9,.10],[-2.9,0]]);p.text(SPON[s],-.35,.33,.17,'#fff',{it:1,st:'rgba(0,0,0,.3)'});p.text(String(n),-1.35,.74,.26,'#fff',{it:1,st:'#111'});p.text(SPON[(s+3)%8],1.35,.47,.085,'#fff')});
  v.T.poly(b,[[-.5,-1.25],[-.5,1.25],[-3,1.25],[-3,-1.25]]).poly(c,[[-.46,-1.25],[-.46,1.25],[-.5,1.25],[-.5,-1.25]]).poly(b,[[3,-.05],[3,.05],[.9,.12],[.9,-.12]]).text(String(n),2.12,0,.22,'#fff',{rot:-Math.PI/2,st:'#111'});v.F.fill(b);v.B.fill('#0b0c0e')}
};

// ---------- wheels ----------
const wheelCache={};
function wheelGeo(c,lod){const key=c.id+lod;if(wheelCache[key])return wheelCache[key];const R=c.rad,W=c.ww/2,seg=lod?18:36;
 const rr={f1:.235,v8:.232,touring:.205,truck:.225}[c.id],tm=new MB(),rm=new MB(),prof=[];
 const add=(x,y)=>prof.push(new T.Vector2(y,x));const sh=c.id==='truck'?.05:.022;add(-W*.92,rr);add(-W*1.0,rr+(R-rr)*.45);add(-W*.97,R-sh);add(-W*.86,R-sh*.25);add(-W*.6,R);add(0,R);add(W*.6,R);add(W*.86,R-sh*.25);add(W*.97,R-sh);add(W*1.0,rr+(R-rr)*.45);add(W*.92,rr);
 const rot=new T.Matrix4().makeRotationZ(-Math.PI/2);const lg=new T.LatheGeometry(prof.reverse(),seg);lg.computeVertexNormals();tm.geo(lg,rot,c.id==='truck'?'#191714':'#17181a');
 if(c.id==='truck'&&!lod){for(let i=0;i<26;i++){const a=i/26*Math.PI*2;for(const s of[1,-1]){const an=a+(s>0?.12:0);tm.geo(new T.BoxGeometry(W*.8,.035,.062),new T.Matrix4().makeRotationX(an).multiply(new T.Matrix4().makeTranslation(s*W*.55,R+.004,0)),'#1d1a17')}}}
 if(c.id==='f1'&&!lod)for(const s of[1,-1])tm.geo(new T.RingGeometry(rr+.050,rr+.064,40).rotateY(s*Math.PI/2),new T.Matrix4().makeTranslation(s*(W*1.0+.003),0,0),'#e8c400');
 // rim: barrel, spokes and disc on the outer (+x) face
 const met={f1:'#2a2c30',v8:'#b9bcc0',touring:'#d9d4c6',truck:'#d9dcdf'}[c.id];rm.geo(new T.CylinderGeometry(rr,rr,W*1.8,seg,1,true),new T.Matrix4().makeRotationZ(Math.PI/2),'#3a3d42');rm.geo(new T.CylinderGeometry(rr*.99,rr*.99,.01,seg),new T.Matrix4().makeRotationZ(Math.PI/2).setPosition(-W*.4,0,0),'#111214');
 rm.geo(new T.CylinderGeometry(rr*.74,rr*.74,.03,seg),new T.Matrix4().makeRotationZ(Math.PI/2).setPosition(W*.12,0,0),'#6d6a66');
 rm.geo(new T.TorusGeometry(rr*.965,.013,6,seg),new T.Matrix4().makeRotationY(Math.PI/2).setPosition(W*.9,0,0),met);
 const ns={f1:0,v8:10,touring:16,truck:8}[c.id],X=W*.78;
 if(c.id==='f1'){const g=new T.ConeGeometry(rr*.97,.05,seg,1,true);rm.geo(g,new T.Matrix4().makeRotationZ(-Math.PI/2).setPosition(W*.88,0,0),'#26282c');for(let i=0;i<9;i++)rm.geo(new T.BoxGeometry(.006,rr*.55,.012),new T.Matrix4().makeRotationX(i/9*Math.PI*2).multiply(new T.Matrix4().makeTranslation(W*.94,rr*.6,0)),'#6a6d72')}
 for(let i=0;i<ns;i++){const a=i/ns*Math.PI*2,m=new T.Matrix4().makeRotationX(a);if(c.id==='touring'){for(const t of[.42,-.42])rm.geo(new T.BoxGeometry(.018,rr*.98,.011),m.clone().multiply(new T.Matrix4().makeTranslation(X,rr*.52,0)).multiply(new T.Matrix4().makeRotationX(t)),met)}else if(c.id==='truck')rm.geo(new T.BoxGeometry(.03,rr*.8,.055),m.multiply(new T.Matrix4().makeTranslation(W*.55,rr*.55,0)),met);else rm.geo(new T.BoxGeometry(.035,rr*.86,.030),m.multiply(new T.Matrix4().makeTranslation(X,rr*.54,0)),met)}
 rm.geo(new T.CylinderGeometry(.055,.062,.06,14),new T.Matrix4().makeRotationZ(Math.PI/2).setPosition(X,0,0),c.id==='f1'?'#b01818':'#54575c');
 if(lod){for(const k of['p','n','u','c'])tm[k]=tm[k].concat(rm[k]);return wheelCache[key]={tyre:tm.build(),rim:null}}
 return wheelCache[key]={tyre:tm.build(),rim:rm.build()}}
let RUB,RIM;

// ---------- bodies ----------
const BODY={
 v8(b,d,o){const H=1.45,ar=[{z:1.38,y:.335,r:.385,flare:.028,fw:.13},{z:-1.45,y:.335,r:.39,flare:.03,fw:.14}];
  loft(b,H,[[2.47,sec(.70,.16,.44,.52,.02)],[2.43,sec(.83,.125,.54,.61,.03)],[2.28,sec(.915,.115,.62,.685,.045)],[1.95,sec(.945,.11,.68,.755,.055)],[1.38,sec(.955,.11,.74,.83,.06)],[.95,sec(.945,.11,.79,.885,.05)],[0,sec(.935,.11,.83,.92,.03)],[-.9,sec(.945,.11,.87,.945,.03)],[-1.45,sec(.96,.11,.90,.985,.03)],[-1.95,sec(.945,.14,.92,1.01,.02)],[-2.33,sec(.905,.24,.92,1.00,.02)],[-2.44,sec(.86,.24,.88,.95,.01)],[-2.47,sec(.80,.27,.82,.88,.01)]],{arches:ar,...o,sk:4,zF:2.29,zB:-2.35});
  loft(b,H,[[1.12,house(.80,.88,.72,.885,.01)],[.36,house(.845,.89,.60,1.235)],[.05,house(.86,.90,.585,1.30)],[-.45,house(.865,.91,.575,1.325)],[-.98,house(.85,.92,.56,1.25)],[-1.72,house(.78,.95,.62,1.005,.01)]],{...o,sk:3});
  const K='#0d0e10';d.box(0,.105,2.40,1.72,.022,.34,K).box(0,.10,-.05,1.82,.03,2.0,K).box(0,.17,-2.36,1.5,.16,.22,K,.35).both(s=>{d.box(s*.945,.145,-.03,.05,.07,2.02,K).box(s*1.01,.975,.70,.19,.10,.09,'#16181b').box(s*.90,.955,.72,.10,.02,.03,K);for(const x of[.25,.5,.72])d.box(s*x,.16,-2.42,.012,.15,.22,K)});
  // rear wing on tall mounts
  loft(d,H,[[-2.10,[[.80,1.36],[.80,1.372],[.80,1.374],[.80,1.376],[.6,1.378],[.3,1.378],[.1,1.378],[0,1.378]]],[-2.22,[[.80,1.345],[.80,1.37],[.80,1.385],[.80,1.396],[.6,1.398],[.3,1.398],[.1,1.398],[0,1.398]]],[-2.42,[[.80,1.385],[.80,1.392],[.80,1.40],[.80,1.408],[.6,1.41],[.3,1.41],[.1,1.41],[0,1.41]]]],{sub:1,step:.05,reg:'B'});
  d.both(s=>{d.box(s*.81,1.36,-2.26,.014,.20,.42,K).box(s*.42,1.17,-2.16,.016,.40,.10,'#1a1c1f',.18)});d.box(0,1.375,-2.25,1.60,.018,.28,K,-.12);
  d.both(s=>d.tube([s*.86,.17,-.55],[s*.99,.17,-.62],.045,'#8a8d92',12));d.tube([0,1.32,-.8],[0,1.52,-.92],.004,K,5)},
 touring(b,d,o){const H=1.45,ar=[{z:1.24,y:.305,r:.345,flare:.075,fw:.10},{z:-1.33,y:.305,r:.345,flare:.08,fw:.11}];
  loft(b,H,[[2.13,box(.74,.20,.56,.62,.01)],[2.10,box(.795,.17,.78,.825,.01)],[1.95,box(.81,.17,.80,.855,.015)],[1.24,box(.82,.17,.835,.90,.02)],[.85,box(.825,.17,.86,.925,.015)],[0,box(.83,.17,.875,.935,.01)],[-.9,box(.83,.17,.88,.945,.01)],[-1.33,box(.825,.17,.885,.95,.015)],[-1.95,box(.81,.20,.88,.945,.015)],[-2.16,box(.79,.26,.86,.925,.01)],[-2.21,box(.75,.34,.80,.86,.01)]],{arches:ar,...o,sk:4,zF:1.99,zB:-2.05});
  loft(b,H,[[.98,house(.72,.91,.68,.93,.01)],[.40,house(.765,.92,.59,1.305)],[.10,house(.775,.92,.585,1.352)],[-.45,house(.78,.92,.58,1.365)],[-1.0,house(.77,.93,.565,1.31)],[-1.44,house(.72,.935,.64,.965,.01)]],{...o,sk:3});
  const K='#121417';d.box(0,.155,2.08,1.56,.10,.16,K).box(0,.105,2.14,1.60,.018,.22,K).box(0,.14,-.05,1.60,.05,1.6,K).both(s=>{d.box(s*.92,.955,.62,.15,.10,.10,K).box(s*.74,.98,-1.95,.03,.10,.16,K);d.box(s*.86,.18,-.05,.07,.08,1.75,K)});d.box(0,.945,2.0,.01,.01,.01,K);
  d.box(0,1.045,-2.02,1.50,.022,.24,K,-.10).box(0,1.00,-2.12,1.46,.05,.03,K);d.both(s=>d.box(s*.755,1.02,-2.02,.016,.11,.26,K));d.tube([.42,.20,-2.10],[.42,.20,-2.28],.038,'#7f8287',12);d.tube([-.3,1.36,-.6],[-.3,1.62,-.74],.005,K,5);
  d.both(s=>d.tube([s*.18,.948,1.15],[s*.52,1.0,.88],.006,K,5))},
 truck(b,d,o){const H=2.0,ar=[{z:1.40,y:.60,r:.60,flare:.10,fw:.15},{z:-1.40,y:.60,r:.60,flare:.10,fw:.15}];
  loft(b,H,[[2.16,box(.80,.74,1.02,1.08,.01)],[2.10,box(.90,.68,1.10,1.16,.02)],[1.9,box(.93,.66,1.16,1.215,.03)],[1.40,box(.945,.66,1.215,1.265,.035)],[.95,box(.945,.62,1.24,1.30,.03)],[0,box(.945,.60,1.25,1.31,.01)],[-.42,box(.945,.60,1.25,1.31,.01)],[-.55,box(.945,.62,1.25,1.31,.01)],[-1.4,box(.95,.66,1.25,1.31,.0)],[-2.1,box(.94,.72,1.25,1.31,.0)],[-2.2,box(.92,.78,1.22,1.28,0)]],{arches:ar,...o,sk:4,zF:1.95,zB:-2.11});
  loft(b,H,[[1.0,house(.80,1.29,.76,1.30,.01)],[.46,house(.85,1.30,.69,1.76)],[.18,house(.86,1.30,.68,1.82)],[-.26,house(.86,1.30,.68,1.825)],[-.36,house(.85,1.30,.67,1.80)],[-.40,house(.84,1.28,.70,1.32,.01)]],{...o,sk:3});
  const K='#15171a',S='#c9ccd0';d.box(0,.60,0,1.5,.10,3.9,K).box(0,.68,2.12,1.2,.05,.2,S,.6);
  d.both(s=>{d.tube([s*.72,1.33,-.50],[s*.72,1.92,-.50],.035,K);d.tube([s*.72,1.92,-.50],[s*.60,1.33,-2.0],.035,K);d.tube([s*.72,1.90,-.5],[-s*.72,1.36,-.52],.024,K);
   d.tube([s*.55,.52,2.30],[s*.55,1.02,2.28],.032,K);d.tube([s*.30,.45,1.15],[s*.86,.47,1.40],.032,'#8f9399');d.tube([s*.30,.62,1.6],[s*.86,.50,1.42],.026,'#8f9399');d.tube([s*.62,1.18,1.46],[s*.74,.50,1.42],.045,'#e0b400');d.tube([s*.46,.62,.0],[s*.80,.47,-1.36],.038,'#8f9399');d.tube([s*.62,1.30,-1.62],[s*.74,.50,-1.42],.045,'#e0b400');d.box(s*1.02,1.42,.74,.20,.16,.10,K)});
  d.tube([-.72,1.92,-.5],[.72,1.92,-.5],.035,K).tube([-.86,.47,-1.40],[.86,.47,-1.40],.075,K).tube([-.66,1.02,2.28],[.66,1.02,2.28],.032,K).tube([-.66,.54,2.32],[.66,.54,2.32],.036,K).tube([-.66,.62,-2.26],[.66,.62,-2.26],.036,K);d.geo(new T.SphereGeometry(.17,14,10),new T.Matrix4().makeTranslation(0,.47,-1.40),K);
  d.geo(new T.TorusGeometry(.33,.13,10,22),new T.Matrix4().makeRotationX(-1.15).setPosition(0,1.50,-1.32),'#1b1916');d.box(0,1.93,.02,1.15,.09,.08,K);for(let i=0;i<5;i++)d.geo(new T.CylinderGeometry(.05,.05,.02,12),new T.Matrix4().makeRotationX(Math.PI/2).setPosition(-.44+i*.22,1.93,.07),'#fff6d8')},
 f1(b,d,o){const H=1.15,sq=(w,y0,y1,r=.8)=>[[w*.62,y0],[w*.96,lerp(y0,y1,.18)],[w,lerp(y0,y1,.45)],[w*.97,lerp(y0,y1,.72)],[w*r,lerp(y0,y1,.92)],[w*.45,y1],[w*.2,y1+.004],[0,y1+.006]];
  // nose and tub
  loft(b,H,[[2.72,sq(.07,.17,.24)],[2.66,sq(.12,.145,.27)],[2.3,sq(.155,.155,.36)],[1.88,sq(.20,.16,.48)],[1.3,sq(.27,.13,.60)],[.72,sq(.34,.09,.665)],[.35,sq(.37,.07,.68)],[0,sq(.38,.06,.665)],[-.45,sq(.38,.06,.62)]],o);
  // engine cover and airbox
  loft(b,H,[[-.18,sq(.17,.60,.985,.75)],[-.24,sq(.20,.45,1.0,.75)],[-.6,sq(.26,.20,.985,.55)],[-1.1,sq(.22,.15,.86,.42)],[-1.7,sq(.15,.17,.62,.4)],[-2.15,sq(.09,.2,.44,.5)]],o);
  // sidepods
  for(const s of[1,-1]){const pod=(x,w,y0,y1)=>[[x+w*.80,y0],[x+w*.97,lerp(y0,y1,.3)],[x+w,lerp(y0,y1,.6)],[x+w*.95,lerp(y0,y1,.85)],[x+w*.75,y1],[x+w*.4,y1+.01],[x,y1+.01],[0,y1+.01]];
   if(s>0)loft(b,H,[[.42,pod(.30,.38,.32,.53)],[.36,pod(.30,.41,.27,.55)],[0,pod(.30,.43,.20,.56)],[-.6,pod(.26,.40,.13,.48)],[-1.2,pod(.18,.27,.10,.34)],[-1.62,pod(.10,.12,.09,.22)]],o)}
  const K='#101114';
  d.box(0,.05,-.45,1.36,.022,2.6,K).box(0,.055,.92,.62,.02,.5,K).both(s=>{d.box(s*.74,.075,-.45,.02,.06,2.3,K).box(s*.60,.42,.41,.30,.17,.02,'#050506').box(s*.42,.24,.95,.012,.30,.5,K,0,s*.28);
   for(let i=0;i<4;i++)d.box(s*(.18+i*.14),.15,-1.98,.01,.22,.5,K);
   // front wing
   for(let i=0;i<4;i++)d.box(s*.50,.085+i*.045,2.62-i*.105,.88,.012,.15,i%2?'#1b1d20':K,.16+i*.12,0,s*(.035-i*.012));d.box(s*.945,.17,2.46,.014,.24,.50,K,0,s*-.05).box(s*.10,.17,2.52,.016,.16,.16,K);
   // mirrors, halo legs, rear wing plates
   d.box(s*.54,.66,.52,.17,.065,.06,'#1c1e22').tube([s*.36,.60,.42],[s*.50,.64,.50],.010,K,6);d.box(s*.475,.66,-2.13,.014,.62,.40,K);
   const arm=(a,q)=>d.tube(a,q,.014,'#17181b',6),xW=.62;
   arm([s*.18,.42,2.10],[s*xW,.44,1.90]);arm([s*.20,.44,1.58],[s*xW,.44,1.86]);arm([s*.18,.20,2.10],[s*xW,.22,1.90]);arm([s*.22,.20,1.56],[s*xW,.22,1.86]);arm([s*.20,.24,1.86],[s*xW,.40,1.88]);
   arm([s*.14,.44,-1.25],[s*xW,.44,-1.60]);arm([s*.10,.42,-1.95],[s*xW,.44,-1.64]);arm([s*.14,.18,-1.25],[s*xW,.22,-1.60]);arm([s*.10,.2,-1.95],[s*xW,.22,-1.64]);d.tube([s*.08,.30,-1.62],[s*xW,.33,-1.62],.02,'#17181b',8)});
  d.box(0,.905,-2.09,.94,.02,.24,K,-.20).box(0,.955,-2.27,.94,.016,.13,'#1c1e22',-.75).box(0,.42,-2.17,.92,.014,.16,K,-.3).box(0,.62,-2.12,.02,.55,.14,K).box(0,.33,-2.36,.07,.09,.03,'#c01015');
  // halo, cockpit, driver
  d.curve([[.37,.67,-.16],[.355,.79,.12],[.27,.845,.42],[.0,.86,.66],[-.27,.845,.42],[-.355,.79,.12],[-.37,.67,-.16]],.030,'#141518',36,8);d.tube([0,.85,.655],[0,.655,.86],.022,'#141518');
  d.geo(new T.SphereGeometry(1,24,10,0,6.283,0,Math.PI/2),new T.Matrix4().makeScale(.255,.012,.42).setPosition(0,.672,.22),'#050506');d.box(0,.72,-.12,.50,.12,.16,'#17181b');
  d.geo(new T.SphereGeometry(.135,20,14),new T.Matrix4().makeScale(.95,1.05,1.12).setPosition(0,.775,.08),o.helm||'#f2f2f2');d.geo(new T.SphereGeometry(.137,20,8,0,6.283,1.25,.52),new T.Matrix4().makeScale(.95,1.02,1.13).setPosition(0,.777,.084),'#0b0d10');d.box(0,1.03,-.28,.05,.05,.13,'#e8c400').box(0,.86,-.176,.22,.19,.01,'#040405');
  d.geo(new T.TorusGeometry(.10,.018,6,16),new T.Matrix4().makeRotationX(-.4).setPosition(0,.68,.50),'#0c0d0f')}
};
const HGT={v8:1.45,touring:1.45,truck:2.0,f1:1.15};

// Build one car. Returns {group, body, wheels[FL,FR,RL,RR], brake lights}
export function makeCar(c,team=0,{lod=0,ghost=false}={}){
 RUB=RUB||new T.MeshStandardMaterial({vertexColors:true,roughness:.92});RIM=RIM||new T.MeshStandardMaterial({vertexColors:true,roughness:.32,metalness:.75});
 const col=TEAMS[c.id][team%8],b=new MB(),d=new MB(),o=lod?{sub:2,step:.16,helm:col[2]}:{sub:4,step:.07,helm:col[2]};BODY[c.id](b,d,o);
 const lt=new T.CanvasTexture(livery(lod?1024:2048,HGT[c.id],v=>PAINT[c.id](v,col,NUM[team%8],team%8)));lt.colorSpace=T.SRGBColorSpace;lt.anisotropy=lod?4:8;
 const pm=ghost?new T.MeshBasicMaterial({color:'#9fd8ff',transparent:true,opacity:.28,depthWrite:false}):new T.MeshPhysicalMaterial({map:lt,roughness:.42,metalness:.12,clearcoat:lod?0:1,clearcoatRoughness:.06,envMapIntensity:1.1});if(lod&&!ghost){pm.roughness=.22}
 const dm=ghost?pm:new T.MeshStandardMaterial({vertexColors:true,roughness:.42,metalness:.25});
 const group=new T.Group(),body=new T.Group();group.add(body);const bm=new T.Mesh(b.build(),pm),dt=new T.Mesh(d.build(),dm);for(const m of[bm,dt]){m.castShadow=!ghost;m.receiveShadow=!ghost;body.add(m)}
 const own=[bm.geometry,dt.geometry,pm,dm,lt];
 // brake lights
 const bl=new T.MeshStandardMaterial({color:'#400',emissive:'#ff1408',emissiveIntensity:.25,roughness:.3});own.push(bl);if(!ghost){const g=new MB();if(c.id==='f1')g.box(0,.33,-2.385,.075,.10,.02,'#fff');else if(c.id==='v8')g.both(s=>g.box(s*.64,.79,-2.465,.34,.045,.03,'#fff',0,s*.10));else if(c.id==='touring')g.both(s=>g.box(s*.54,.73,-2.205,.24,.13,.03,'#fff'));else g.both(s=>g.box(s*.81,1.0,-2.2,.12,.28,.03,'#fff'));const m=new T.Mesh(g.build(),bl);own.push(m.geometry);body.add(m)}
 // dark wheel wells so you never see through the car
 if(c.id!=='f1'&&!ghost){const w=new MB();for(const z of[c.a,-c.b])w.box(0,c.rad+.12,z,(c.wid-.2)*.92,c.rad*1.35,c.rad*2.05,'#050506');const m=new T.Mesh(w.build(),new T.MeshBasicMaterial({color:'#050506'}));own.push(m.geometry,m.material);m.scale.x=.78;body.add(m)}
 const wg=wheelGeo(c,lod),wheels=[];for(let i=0;i<4;i++){const s=i%2?-1:1,h=new T.Group(),sp=new T.Group(),t=new T.Mesh(wg.tyre,ghost?pm:RUB);t.castShadow=!ghost&&(!lod||c.id==='f1'||c.id==='truck');sp.add(t);if(wg.rim)sp.add(new T.Mesh(wg.rim,ghost?pm:RIM));if(s<0)sp.rotation.y=Math.PI;const q=new T.Group();q.add(sp);h.add(q);h.position.set(s*c.tw/2,c.rad,i<2?c.a:-c.b);group.add(h);wheels.push({hub:h,spin:q,side:s})}
 return{group,body,wheels,brake:bl,dispose(){own.forEach(x=>x.dispose())}}}
