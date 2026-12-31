// The four car classes: numbers for the physics, and procedurally modelled bodies.
import * as T from '../lib/three.module.min.js';
import {clamp,lerp,canvas} from './util.js';

// m kg, P watts, dims metres. a = front axle to centre of mass, b = rear axle to centre of mass.
export const CARS=[
 {id:'f1',name:'Grand Prix F1',tag:'1,000 hp, huge downforce',m:760,P:745e3,a:1.88,b:1.62,tw:1.62,cg:.29,Iz:1050,mu:1.72,slip:.105,CdA:1.28,ClA:4.3,aero:.45,maxSteer:.30,vmax:94,gears:8,rpm:12500,idle:4500,shift:.035,brake:5.2,bb:.58,k:155e3,c:8200,trav:.06,rad:.345,ww:.34,arb:.6,dirtMu:.45,len:5.4,wid:1.9,hgt:1.0,rwd:1,snd:'v6',cam:[5.6,1.75,.62],hood:[.0,1.0,.06],coast:.10},
 {id:'v8',name:'V8 Supercar',tag:'650 hp, 1.4 tonnes, rear drive',m:1370,P:485e3,a:1.38,b:1.45,tw:1.62,cg:.45,Iz:2350,mu:1.34,slip:.125,CdA:1.0,ClA:1.15,aero:.42,maxSteer:.38,vmax:82,gears:6,rpm:7500,idle:1500,shift:.07,brake:2.4,bb:.63,k:92e3,c:7200,trav:.09,rad:.335,ww:.29,arb:.5,dirtMu:.5,len:4.95,wid:1.96,hgt:1.36,rwd:1,snd:'v8',cam:[5.9,1.95,.8],hood:[0,1.13,.92],coast:.14},
 {id:'touring',name:"80s Euro Tourer",tag:'300 hp, light, box flares',m:1040,P:226e3,a:1.24,b:1.33,tw:1.46,cg:.47,Iz:1550,mu:1.17,slip:.135,CdA:.74,ClA:.22,aero:.4,maxSteer:.42,vmax:69,gears:5,rpm:8300,idle:1300,shift:.12,brake:1.9,bb:.62,k:58e3,c:4300,trav:.11,rad:.305,ww:.23,arb:.45,dirtMu:.55,len:4.4,wid:1.78,hgt:1.38,rwd:1,snd:'i4',cam:[5.4,1.95,.85],hood:[0,1.17,.80],coast:.12},
 {id:'truck',name:'Stadium Truck',tag:'600 hp, half a metre of suspension',m:1320,P:450e3,a:1.40,b:1.40,tw:1.92,cg:.66,Iz:2700,mu:1.10,slip:.19,CdA:1.55,ClA:.05,aero:.5,maxSteer:.52,vmax:62,gears:4,rpm:7800,idle:1500,shift:.09,brake:1.5,bb:.56,k:31e3,c:3700,trav:.42,rad:.47,ww:.36,arb:.22,dirtMu:.90,len:4.7,wid:2.3,hgt:2.0,rwd:1,snd:'v8',cam:[6.6,2.6,1.1],hood:[0,1.72,1.0],coast:.15},
];

// ---------- mesh helpers ----------
const V=(x,y,z)=>new T.Vector3(x,y,z);
class MB{constructor(){this.p=[];this.n=[];this.u=[];this.c=[]}
 geo(g,m,col='#fff',uv){g=g.index?g.toNonIndexed():g;if(m)g.applyMatrix4(m);const c=new T.Color(col),P=g.attributes.position,N=g.attributes.normal;for(let i=0;i<P.count;i++){this.p.push(P.getX(i),P.getY(i),P.getZ(i));this.n.push(N.getX(i),N.getY(i),N.getZ(i));this.c.push(c.r,c.g,c.b);uv?this.u.push(uv.length?uv[0]:g.attributes.uv.getX(i),uv.length?uv[1]:g.attributes.uv.getY(i)):this.u.push(0,0)}return this}
 box(x,y,z,w,h,d,col,rx=0,ry=0,rz=0){return this.geo(new T.BoxGeometry(w,h,d),new T.Matrix4().compose(V(x,y,z),new T.Quaternion().setFromEuler(new T.Euler(rx,ry,rz)),V(1,1,1)),col)}
 both(f){f(1);f(-1);return this}
 tube(a,b,r,col,s=8){a=V(...a);b=V(...b);const d=b.clone().sub(a),l=d.length(),g=new T.CylinderGeometry(r,r,l,s,1);return this.geo(g,new T.Matrix4().compose(a.add(b).multiplyScalar(.5),new T.Quaternion().setFromUnitVectors(V(0,1,0),d.normalize()),V(1,1,1)),col)}
 curve(pts,r,col,seg=24,rs=8,closed=false){return this.geo(new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(p=>V(...p)),closed),seg,r,rs,closed),null,col)}
 build(){const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(this.p,3));g.setAttribute('normal',new T.Float32BufferAttribute(this.n,3));g.setAttribute('uv',new T.Float32BufferAttribute(this.u,2));g.setAttribute('color',new T.Float32BufferAttribute(this.c,3));return g}}

const LEN=5.9,HL=LEN/2;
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
const SHUT='rgba(0,0,0,.55)';

const TEAMS={
 f1:[['#c5101a','#f4f4f2','#111'],['#0f7f78','#0a0c10','#e9e9e9'],['#f07f13','#20242b','#5fc3e8'],['#14306e','#d8222a','#ffd12b'],['#f2f3f4','#d0121b','#15171b'],['#1b5fd0','#eef2f6','#0d1830'],['#0c5a3e','#d6ff3b','#0c0d0f'],['#23262c','#f3d200','#f3d200']],
 v8:[['#0b3fa8','#f5f6f7','#f2c400'],['#c8131b','#f5f5f3','#15171b'],['#17191d','#7ed321','#e9ebee'],['#f4f5f6','#1b57c9','#d9141c'],['#f26a12','#121418','#fff'],['#f4c400','#141414','#c8131b'],['#0c8a5a','#f4f4f2','#0d1b16'],['#5b1fa0','#ffd21a','#f4f4f4']],
 touring:[['#f5f5f2','#0a57a8','#d0141c'],['#f2c800','#14161a','#d5141b'],['#1a1c20','#c9a449','#c9a449'],['#c3121a','#f5f5f2','#f5f5f2'],['#f5f5f2','#e8541a','#1a1c20'],['#1757a6','#f2f3f3','#f2c800'],['#0a6a45','#f4f4f0','#e8c21a'],['#d7dade','#0f2f66','#e33a1c']],
 truck:[['#e8380d','#111317','#fff'],['#1565d8','#f3f5f7','#ffcf1f'],['#111317','#38d430','#fff'],['#f6c800','#111317','#d8141a'],['#f3f5f7','#d8141a','#111317'],['#6a1fb0','#ff8a14','#fff'],['#0d7d6d','#f3f5f7','#ffcf1f'],['#c4121a','#ffcf1f','#fff']]};
export const teamCount=8,teamColor=(id,i)=>TEAMS[id][i%8];
const NUM=[8,17,55,23,97,3,31,64];
const SPON=['REDGUM','VELOCE','ARDEN','WARATAH','KOOKABURRA','NULLARBOR','APEX','CONTOUR'];

const plate=(p,z,y,w,h,n,ink='#111',bg='#f6f6f4')=>{p.poly(bg,[[z+w/2,y-h/2],[z+w/2,y+h/2],[z-w/2,y+h/2],[z-w/2,y-h/2]]);p.text(String(n),z,y+.012,h*.86,ink)};
const topNum=(v,n,z,h,ink,st)=>v.T.text(String(n),z,0,h,ink,{rot:-Math.PI/2,st});
const lum=c=>{const q=new T.Color(c);return q.r*.3+q.g*.59+q.b*.11},ink=(c,o={})=>lum(c)>.42?{c:'#14161a',o}:{c:'#fff',o};
const PAINT={
 // side colours meet the top colours along the shoulder, so stripes run over the edge cleanly
 v8(v,[a,b,c],n,s){v.all(a);const k=s%3;
  if(k===0){v.sides(p=>{p.poly(b,[[2.9,0],[2.9,.30],[.9,.36],[-.5,.62],[-1.25,1.5],[-2.9,1.5],[-2.9,0]]);p.poly(c,[[2.9,.30],[2.9,.35],[.9,.41],[-.53,.67],[-1.17,1.42],[-1.17,1.5],[-1.27,1.5],[-1.27,1.42],[-.50,.61],[.9,.355]])});v.T.poly(b,[[-1.25,-1.3],[-1.25,1.3],[-2.9,1.3],[-2.9,-1.3]]).poly(c,[[-1.17,-1.3],[-1.17,1.3],[-1.25,1.3],[-1.25,-1.3]]);v.B.fill(b)}
  if(k===1){v.sides(p=>{p.poly(b,[[2.9,0],[2.9,.40],[-2.9,.62],[-2.9,0]]);p.poly(c,[[2.9,.40],[2.9,.43],[-2.9,.67],[-2.9,.62]])});v.B.poly(b,[[-1.2,0],[1.2,0],[1.2,.60],[-1.2,.60]]);v.F.poly(b,[[-1.2,0],[1.2,0],[1.2,.41],[-1.2,.41]]);for(const q of[1,-1])v.T.poly(b,[[2.9,q*.10],[2.9,q*.34],[-2.9,q*.34],[-2.9,q*.10]]).poly(c,[[2.9,q*.36],[2.9,q*.39],[-2.9,q*.39],[-2.9,q*.36]])}
  if(k===2){v.sides(p=>{p.poly(b,[[2.9,0],[2.9,1.5],[1.25,1.5],[.55,.0]]);p.poly(c,[[1.25,1.5],[.55,0],[.42,0],[1.12,1.5]]);p.poly(b,[[-1.3,0],[-.95,.62],[-2.9,.62],[-2.9,0]])});v.T.poly(b,[[2.9,-1.3],[2.9,1.3],[1.0,1.3],[1.25,0],[1.0,-1.3]]).poly(c,[[1.0,-1.3],[1.25,0],[1.0,1.3],[.90,1.3],[1.15,0],[.90,-1.3]]);v.F.fill(b);v.B.poly(b,[[-1.2,0],[1.2,0],[1.2,.62],[-1.2,.62]])}
  v.sides(p=>{plate(p,.36,.53,.56,.38,n);p.text(SPON[s],-.52,.38,.105,ink(k===2?a:b).c);p.text('SOUTHERN CROSS',.36,.285,.07,ink(k===2?a:b).c);p.text(SPON[(s+3)%8],1.98,.61,.075,ink(k===2?b:a).c);p.text(SPON[(s+5)%8],-2.20,1.31,.10,'#fff',{st:'#111'})});
  topNum(v,n,-.42,.60,'#fff','#111');v.T.text(SPON[s],1.88,0,.17,k===1?'#fff':ink(k===2?b:a).c,{rot:Math.PI/2,st:k===1?'#111':undefined});v.B.text(SPON[s],0,.90,.08,ink(k===0?b:a).c)},
 touring(v,[a,b,c],n,s){v.all(a);const k=s%2;
  if(k===0){v.sides(p=>{p.poly(b,[[2.9,.50],[2.9,.62],[-2.9,.74],[-2.9,.50]]);p.poly(c,[[2.9,.44],[2.9,.485],[-2.9,.485],[-2.9,.44]]);p.poly(c,[[2.9,.635],[2.9,.655],[-2.9,.785],[-2.9,.765]])});v.T.poly(b,[[2.9,.16],[2.9,.42],[-2.9,.42],[-2.9,.16]]).poly(c,[[2.9,.09],[2.9,.14],[-2.9,.14],[-2.9,.09]])}
  else{v.sides(p=>{p.poly(b,[[2.9,0],[2.9,.52],[.2,.52],[-1.0,1.5],[-2.9,1.5],[-2.9,0]]);p.poly(c,[[2.9,.52],[2.9,.57],[.24,.57],[-.90,1.5],[-1.02,1.5],[.2,.52]])});v.T.poly(b,[[-.85,-1.3],[-.85,1.3],[-2.9,1.3],[-2.9,-1.3]]).poly(c,[[-.77,-1.3],[-.77,1.3],[-.85,1.3],[-.85,-1.3]]);v.B.fill(b);v.F.poly(b,[[-1.2,0],[1.2,0],[1.2,.52],[-1.2,.52]])}
  v.sides(p=>{p.line(SHUT,.010,[[.72,.82],[.70,.27],[-.36,.27],[-.44,.84]]);p.line(SHUT,.006,[[1.98,.70],[1.0,.80],[.80,.84]]);p.poly('#0d0e10',[[-.24,.735],[-.38,.735],[-.38,.765],[-.24,.765]]);
   plate(p,.20,.545,.54,.44,n);p.line('#111',.010,[[.47,.325],[.47,.765],[-.07,.765],[-.07,.325]],1);p.text(SPON[s],-.72,.60,.105,ink(b).c,{it:1});p.text(SPON[(s+2)%8],1.86,.57,.07,ink(k?a:b).c,{it:1})});
  v.T.line(SHUT,.010,[[1.95,-.66],[.92,-.70],[.92,.70],[1.95,.66]]);topNum(v,n,-.20,.50,'#111','#fff');v.T.text(SPON[s],1.55,k?0:-.34,.11,k?ink(a).c:ink(a).c,{rot:Math.PI/2,});v.B.text('RP·'+n,0,.62,.10,'#fff',{st:'#111'})},
 truck(v,[a,b,c],n,s){v.all(a);const k=s%2;
  if(k===0){v.sides(p=>{p.poly(b,[[-3,0],[-3,2],[-.95,2],[.05,0]]);p.poly(c,[[.05,0],[-.95,2],[-1.10,2],[-.10,0]])});v.T.poly(b,[[-.72,-1.3],[-.72,1.3],[-3,1.3],[-3,-1.3]]).poly(b,[[3,-.34],[3,.34],[.7,.62],[.7,-.62]]).poly(c,[[3,.34],[3,.40],[.7,.70],[.7,.62]]).poly(c,[[3,-.34],[3,-.40],[.7,-.70],[.7,-.62]]);v.B.fill(b)}
  else{v.sides(p=>{p.poly(b,[[3,0],[3,1.12],[1.2,1.10],[.2,.86],[-.9,.90],[-1.6,1.20],[-3,1.25],[-3,0]]);p.poly(c,[[3,1.12],[3,1.18],[1.2,1.16],[.2,.92],[-.9,.96],[-1.6,1.26],[-3,1.31],[-3,1.25],[-1.6,1.20],[-.9,.90],[.2,.86],[1.2,1.10]])});v.F.poly(b,[[-1.2,0],[1.2,0],[1.2,1.11],[-1.2,1.11]]);v.B.poly(b,[[-1.2,0],[1.2,0],[1.2,1.25],[-1.2,1.25]]);v.T.poly(b,[[3,-.10],[3,.10],[.7,.26],[.7,-.26]]).poly(c,[[3,.10],[3,.15],[.7,.33],[.7,.26]]).poly(c,[[3,-.10],[3,-.15],[.7,-.33],[.7,-.26]])}
  v.sides(p=>{p.line(SHUT,.012,[[.78,1.30],[.72,.70],[-.42,.70],[-.42,1.72]]);plate(p,.16,.99,.72,.50,n);p.text(SPON[s],-.36,1.50,.10,ink(a).c,{it:1});p.text(SPON[(s+4)%8],1.40,1.20,.08,ink(a).c,{it:1})});
  v.T.text(String(n),1.45,0,.50,'#fff',{rot:Math.PI/2,st:'#111'});v.T.text(SPON[s],.10,0,.17,'#fff',{rot:-Math.PI/2,st:'#111'});v.B.text(String(n),0,1.02,.36,'#fff',{st:'#111'});
  v.F.poly('#0b0c0e',[[-.50,.86],[.50,.86],[.56,1.18],[-.56,1.18]]).poly('#0b0c0e',[[-.62,.56],[.62,.56],[.66,.76],[-.66,.76]]);for(const q of[1,-1]){v.F.poly('#0f1114',[[q*.60,.93],[q*.95,.98],[q*.95,1.17],[q*.60,1.17]]).poly('#59626b',[[q*.62,.955],[q*.93,1.0],[q*.93,1.15],[q*.62,1.15]]).oval('#dfe7ee',q*.71,1.06,.062).oval('#6f7a85',q*.71,1.06,.040).oval('#f4f8fb',q*.71,1.06,.018).oval('#b9c3cc',q*.86,1.075,.042)}},
 f1(v,[a,b,c],n,s){v.all(a);const k=s%2;
  v.sides(p=>{if(k===0){p.poly(b,[[1.0,0],[.75,.36],[-.5,.44],[-1.1,1.2],[-3,1.2],[-3,0]]);p.poly(c,[[1.0,.36],[.75,.39],[-.5,.47],[-1.05,1.2],[-1.13,1.2],[-.55,.42],[.75,.355]])}else{p.poly(b,[[3,0],[3,.22],[.4,.30],[-3,.42],[-3,0]]);p.poly(c,[[3,.22],[3,.24],[.4,.325],[-3,.45],[-3,.42],[.4,.30]])}
   p.text(SPON[s],-.42,.30,.13,ink(k?a:b).c,{it:1});p.text(String(n),-1.0,.80,.17,'#fff',{it:1,st:'#111'});p.text(SPON[(s+3)%8],1.40,.47,.075,ink(a).c);p.text(SPON[(s+2)%8],-2.15,.80,.066,'#fff',{st:'#111'})});
  if(k===0)v.T.poly(b,[[-.62,-1.3],[-.62,1.3],[-3,1.3],[-3,-1.3]]);v.T.poly(k?c:b,[[3,-.05],[3,.05],[1.0,.10],[1.0,-.10]]).text(String(n),2.35,0,.17,'#fff',{rot:Math.PI/2,st:'#111'});v.F.fill(a);v.B.fill(k?a:b);v.B.text(SPON[s],0,.90,.12,'#fff',{st:'#111'});v.F.text(SPON[s],0,.90,.12,'#fff',{st:'#111'})}
};

// ---------- wheels ----------
const wheelCache={},TYRE={};
// tyre skin: lathe u runs round the wheel, v across the section (0 inner bead, 1 outer bead)
function tyreMat(id){if(TYRE[id])return TYRE[id];const t=new T.CanvasTexture(canvas(1024,512,(g,w,h)=>{g.fillStyle=id==='truck'?'#1a1816':'#151617';g.fillRect(0,0,w,h);const r=(y0,y1,c)=>{g.fillStyle=c;g.fillRect(0,y0*h,w,(y1-y0)*h)};
  r(.42,.58,id==='truck'?'#211d19':id==='touring'?'#1c1d1e':'#202122');for(let i=0;i<900;i++){g.fillStyle=`rgba(${i%2?'0,0,0':'120,115,108'},.05)`;g.fillRect(Math.random()*w,(.40+Math.random()*.2)*h,20+Math.random()*90,1)}
  g.fillStyle=id==='f1'?'#f2c800':'#c9c6bd';g.textAlign='center';g.textBaseline='middle';for(const [y,f] of[[.785,1],[.215,-1]]){for(let k=0;k<2;k++)for(const[tx,o]of[[id==='f1'?'CONTOUR':'CONTOUR',.14],[id==='f1'?'CONTOUR':'R SPORT',.39]]){g.save();g.translate((k*.5+o)*w,y*h);g.scale(id==='truck'?-.68:-.60,f*(id==='truck'?1.25:1.4));g.font='italic 800 58px '+FONT;if(id!=='touring')g.fillText(tx,0,0);g.restore()}
   if(id==='f1')for(const q of[.045,-.05])r(y+q-.004,y+q+.006,'#f2c800')}}));t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;t.wrapS=T.RepeatWrapping;return TYRE[id]=new T.MeshStandardMaterial({map:t,vertexColors:true,roughness:id==='truck'?.95:.82})}
function wheelGeo(c,lod){const key=c.id+lod;if(wheelCache[key])return wheelCache[key];const R=c.rad,W=c.ww/2,id=c.id,seg=lod?20:44,rr={f1:.236,v8:.236,touring:.208,truck:.222}[id],h=R-rr,tm=new MB(),rm=new MB();
 const side=[[.84,0],[.95,.06],[1.0,.30],[.985,.72],[.93,.88],[.80,.965],[.45,.997]],pr=[...side.map(([x,y])=>[-x,y]),[0,1],...side.map(([x,y])=>[x,y]).reverse()],vv=[0,.04,.13,.30,.35,.38,.42,.5,.58,.62,.65,.70,.87,.96,1];
 const lg=new T.LatheGeometry(pr.map(([x,y])=>new T.Vector2(rr+y*h,x*W)),seg),rot=new T.Matrix4().makeRotationZ(-Math.PI/2),uv=lg.attributes.uv;for(let i=0;i<uv.count;i++)uv.setY(i,vv[i%pr.length]);lg.computeVertexNormals();
 {const n=lg.attributes.normal,p=pr.length;for(let j=0;j<p;j++){const a=j,b=seg*p+j;const x=n.getX(a)+n.getX(b),y=n.getY(a)+n.getY(b),z=n.getZ(a)+n.getZ(b),l=Math.hypot(x,y,z)||1;n.setXYZ(a,x/l,y/l,z/l);n.setXYZ(b,x/l,y/l,z/l)}}tm.geo(lg,rot,'#fff',true);
 const D=[.02,.5];if(id==='truck'){const N=lod?15:24;for(let i=0;i<N;i++)for(const s of[1,-1]){const m=new T.Matrix4().makeRotationX(i/N*6.2832+(s>0?.13:0));tm.geo(new T.BoxGeometry(W*.80,.034,.070),m.clone().multiply(new T.Matrix4().makeTranslation(s*W*.50,R+.004,0)).multiply(new T.Matrix4().makeRotationY(s*.22)),'#e8e2da',D);if(!lod)tm.geo(new T.BoxGeometry(.030,.085,.060),m.multiply(new T.Matrix4().makeTranslation(s*W*.955,R-.040,0)),'#d8d2ca',D)}}
 const cyl=(r0,r1,w,x,col,open)=>rm.geo(new T.CylinderGeometry(r1,r0,w,seg,1,open),new T.Matrix4().makeRotationZ(-Math.PI/2).setPosition(x,0,0),col);
 const met={f1:'#26282b',v8:'#c3c6ca',touring:'#d8cfae',truck:'#d9dcdf'}[id],dk={f1:'#0c0d0e',v8:'#3d4044',touring:'#4b473b',truck:'#55585c'}[id];
 // barrel seen from outside: a dark well that brightens toward the lip
 {const pts=[[rr*.90,W*.02],[rr*.90,W*.55],[rr*.93,W*.80],[rr*.985,W*.90],[rr*1.02,W*.90]],g=new T.LatheGeometry(pts.map(p=>new T.Vector2(...p)),seg),q=new MB();q.geo(g,rot,'#fff');for(let i=0;i<q.p.length;i+=3){const f=clamp((q.p[i]/W-.02)/.86,0,1)**2,A=new T.Color('#08090a').lerp(new T.Color(met),f);q.c[i]=A.r;q.c[i+1]=A.g;q.c[i+2]=A.b;q.n[i]=Math.abs(q.n[i])}for(const k of['p','n','u','c'])rm[k]=rm[k].concat(q[k])}
 cyl(rr*.92,rr*.92,.006,W*.02,'#070808');cyl(rr*.70,rr*.70,.024,W*.16,'#77736d');cyl(rr*.40,rr*.40,.05,W*.18,'#1a1b1d');if(!lod)rm.box(W*.20,rr*.52,rr*.30,.06,.09,.13,id==='truck'?'#8c1a14':'#b3221a',-.5);
 // one spoke: tapered blade from the hub (deep) to the rim (shallow)
 const spoke=(a,w0,w1,x0,x1,th,col,lean=0)=>{const r0=rr*.16,r1=rr*.93,ca=Math.cos(a),sa=Math.sin(a),pt=(r,z,x)=>[x,r*ca-z*sa,r*sa+z*ca],n=3,row=[];for(let i=0;i<=n;i++){const t=i/n,r=lerp(r0,r1,t),x=lerp(x0,x1,t*t*(3-2*t)),w=lerp(w0,w1,t)/2,z=lean*Math.sin(t*Math.PI/2);row.push([pt(r,z-w,x-th),pt(r,z-w*.8,x),pt(r,z+w*.8,x),pt(r,z+w,x-th)])}
  const P=[];for(let i=0;i<n;i++)for(let k=0;k<3;k++){const A=row[i][k],B=row[i+1][k],C=row[i+1][k+1],E=row[i][k+1];P.push(...A,...C,...B,...A,...E,...C)}const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.computeVertexNormals();const nn=g.attributes.normal;let s=0;for(let i=0;i<nn.count;i++)s+=nn.getX(i);if(s<0){for(let i=0;i<P.length;i+=9)for(let j=0;j<3;j++){const t=P[i+3+j];P[i+3+j]=P[i+6+j];P[i+6+j]=t}g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.computeVertexNormals()}rm.geo(g,null,col)};
 const T2=Math.PI*2;
 if(id==='f1'){for(let i=0;i<10;i++)spoke(i/10*T2,.030,.020,W*.55,W*.80,.03,met);cyl(rr*.94,rr*.80,.012,W*.86,'#1b1c1f',true)}
 else if(id==='v8')for(let i=0;i<5;i++)for(const s of[1,-1])spoke(i/5*T2+s*.17,.034,.030,W*.50,W*.82,.05,met,s*.018);
 else if(id==='touring')for(let i=0;i<(lod?10:18);i++)for(const s of[1,-1])spoke(i/(lod?10:18)*T2,.011,.009,W*.62,W*.84,.012,met,s*rr*.32);
 else{const N=8;for(let i=0;i<N;i++)spoke(i/N*T2,.060,.075,W*.34,W*.62,.03,met);for(let i=0;i<(lod?0:20);i++){const a=i/20*T2;rm.geo(new T.CylinderGeometry(.006,.006,.012,6),new T.Matrix4().makeRotationZ(Math.PI/2).setPosition(W*.915,Math.cos(a)*rr*.965,Math.sin(a)*rr*.965),'#8b8e92')}}
 const hx={f1:.72,v8:.52,touring:.66,truck:.40}[id];cyl(rr*.27,rr*.22,.03,W*hx,id==='touring'?met:dk);cyl(rr*.13,rr*.12,.05,W*hx+.012,id==='f1'?'#b01818':id==='v8'?'#b4202a':'#8d9095');if(id==='truck'&&!lod)for(let i=0;i<5;i++){const a=i/5*T2;rm.geo(new T.CylinderGeometry(.009,.009,.03,6),new T.Matrix4().makeRotationZ(Math.PI/2).setPosition(W*hx+.02,Math.cos(a)*rr*.2,Math.sin(a)*rr*.2),'#b9bcc0')}
 rm.geo(new T.TorusGeometry(rr*.985,.008,6,seg),new T.Matrix4().makeRotationY(Math.PI/2).setPosition(W*.90,0,0),met);cyl(rr*.92,rr*.92,.006,-W*.6,'#0a0a0b');
 return wheelCache[key]={tyre:tm.build(),rim:rm.build()}}
let RIM;

// ---------- car models, prepared by tools/cars_build.py ----------
const MODEL={},GEO={},ORDER=['v8','touring','truck','f1'];
export async function loadCars(bar){let n=0;await Promise.all(CARS.map(async c=>{const r=await fetch(`./cars/${c.id}.bin`);if(!r.ok)throw new Error('car data '+r.status);const b=await r.arrayBuffer(),l=new DataView(b).getUint32(4,true);MODEL[c.id]={h:JSON.parse(new TextDecoder().decode(new Uint8Array(b,8,l))),b,o:8+l};bar&&bar(++n/CARS.length)}))}
function geos(id,lod){const k=id+lod;if(GEO[k])return GEO[k];const M=MODEL[id],out={};for(const m of M.h.meshes){if(m.lod!==lod)continue;const n=m.v[1],at=M.o+m.v[0],ib=new T.InterleavedBuffer(new Int16Array(M.b,at,n*10),10),g=new T.BufferGeometry();
  // position 3 x int16, spare, normal 4 x int8, uv 2 x uint16, colour and occlusion 4 x uint8
  const S=20,pos=new Float32Array(n*3),dv=new DataView(M.b,at,n*S);for(let i=0;i<n;i++)for(let j=0;j<3;j++)pos[i*3+j]=dv.getInt16(i*S+j*2,true)/6000;
  const pick=(A,off,cnt,sz)=>{const o=new A(n*cnt);for(let i=0;i<n;i++)for(let j=0;j<cnt;j++)o[i*cnt+j]=sz===2?dv.getUint16(i*S+off+j*2,true):A===Int8Array?dv.getInt8(i*S+off+j):dv.getUint8(i*S+off+j);return o};
  g.setAttribute('position',new T.BufferAttribute(pos,3));g.setAttribute('normal',new T.BufferAttribute(pick(Int8Array,8,4,1),4,true));g.setAttribute('uv',new T.BufferAttribute(pick(Uint16Array,12,2,2),2,true));g.setAttribute('color',new T.BufferAttribute(pick(Uint8Array,16,4,1),4,true));
  g.setIndex(new T.BufferAttribute(m.w===4?new Uint32Array(M.b,M.o+m.i[0],m.i[1]):new Uint16Array(M.b,M.o+m.i[0],m.i[1]),1));out[m.slot]=g}
 return GEO[k]=out}
// baked occlusion darkens ambient light and reflections; trim carries roughness and metalness per vertex
const AO=`#include <aomap_fragment>
 {float ao=vColor.a;float so=clamp(ao*1.25-.12,0.,1.);reflectedLight.indirectDiffuse*=ao;reflectedLight.indirectSpecular*=so;
 #ifdef USE_CLEARCOAT
 clearcoatSpecularIndirect*=so;
 #endif
 }`;
function patch(m,kind,H){m.vertexColors=true;m.customProgramCacheKey=()=>'car-'+kind;m.onBeforeCompile=s=>{s.fragmentShader=s.fragmentShader.replace('#include <aomap_fragment>',AO);
  if(kind==='paint'||kind==='far'){s.uniforms.uH={value:H};s.uniforms.uF={value:H>1.9?1.86:99};s.vertexShader=s.vertexShader.replace('void main() {','varying vec3 vP,vN;\nvoid main() {vP=position;vN=normal;');s.fragmentShader=s.fragmentShader.replace('void main() {',PROJ).replace('#include <map_fragment>','diffuseColor*=livery();')}
  if(kind==='trim'){s.vertexShader=s.vertexShader.replace('void main() {','varying vec2 vRM;\nvoid main() {vRM=uv;');s.fragmentShader=s.fragmentShader.replace('void main() {','varying vec2 vRM;\nvoid main() {').replace('#include <roughnessmap_fragment>','float roughnessFactor=vRM.x;').replace('#include <metalnessmap_fragment>','float metalnessFactor=min(1.,vRM.y*2.);').replace('#include <emissivemap_fragment>','totalEmissiveRadiance+=diffuseColor.rgb*max(0.,vRM.y*2.-1.)*1.6;')}
  if(kind==='glass')s.fragmentShader=s.fragmentShader.replace('#include <premultiplied_alpha_fragment>','');
  if(kind!=='glass'&&kind!=='trim')s.fragmentShader=s.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\n if(!gl_FrontFacing)diffuseColor.rgb=vec3(.012);');
  if(kind==='paint')s.fragmentShader=s.fragmentShader.replace('#include <metalnessmap_fragment>','float metalnessFactor=metalness;')};return m}
const PROJ=`varying vec3 vP,vN;uniform float uH,uF;
vec4 livery(){vec3 n=normalize(vN),p=vP;float v=(1.-clamp(p.y/uH,0.,1.))*.25;
 vec2 sL=vec2((2.95-p.z)/5.9,1.-v),sR=vec2((p.z+2.95)/5.9,.75-v),tp=vec2((2.95-p.z)/5.9,.5-(p.x+1.25)*.1),fr=vec2((p.x+1.25)*.2,.25-v),bk=vec2(.5+(1.25-p.x)*.2,.25-v);
 bool top=n.y>.76,ft=abs(n.z)>abs(n.x)*1.2;if(p.z>uF&&n.y<.86){top=false;ft=true;n.z=1.;}
 vec2 u=top?tp:ft?(n.z>0.?fr:bk):n.x>0.?sL:sR;vec2 a=top?vec2(1./5.9,.1):ft?vec2(.2,.25/uH):vec2(1./5.9,.25/uH);float f=max(length(dFdx(p)),length(dFdy(p)))*.8;return textureGrad(map,u,vec2(f*a.x,0.),vec2(0.,f*a.y));}
void main() {`;
let TRIM,GLS;

// Build one car. Returns {group, body, wheels[FL,FR,RL,RR], brake lights}
export function makeCar(c,team=0,{lod=0,ghost=false}={}){
 TRIM=TRIM||patch(new T.MeshStandardMaterial({side:T.DoubleSide,shadowSide:T.BackSide}),'trim');GLS=GLS||patch(new T.MeshStandardMaterial({color:'#05080a',roughness:.02,metalness:0,transparent:true,opacity:.52,premultipliedAlpha:true,envMapIntensity:1.5,side:T.DoubleSide,forceSinglePass:true,depthWrite:false}),'glass');
 RIM=RIM||new T.MeshStandardMaterial({vertexColors:true,roughness:.3,metalness:.7});
 const G=geos(c.id,lod),col=TEAMS[c.id][team%8],H=MODEL[c.id].h.H,group=new T.Group(),body=new T.Group(),own=[];group.add(body);
 const lt=ghost?null:new T.CanvasTexture(livery(lod?1024:2048,H,v=>PAINT[c.id](v,col,NUM[team%8],team%8)));if(lt){lt.colorSpace=T.SRGBColorSpace;lt.anisotropy=lod?4:8;own.push(lt)}
 const pm=ghost?new T.MeshBasicMaterial({color:'#9fd8ff',transparent:true,opacity:.28,depthWrite:false}):patch(lod?new T.MeshStandardMaterial({map:lt,roughness:.2,metalness:.1,side:T.DoubleSide,shadowSide:T.BackSide,envMapIntensity:1.1}):new T.MeshPhysicalMaterial({map:lt,roughness:.38,metalness:.22,clearcoat:1,clearcoatRoughness:.035,side:T.DoubleSide,shadowSide:T.BackSide,envMapIntensity:1.15}),lod?'far':'paint',H);own.push(pm);
 const bl=new T.MeshStandardMaterial({color:'#5a0606',emissive:'#ff1408',emissiveIntensity:.25,roughness:.12});own.push(bl);
 for(const k in G){if(ghost&&k!=='paint'&&k!=='trim')continue;const m=new T.Mesh(G[k],ghost?pm:{paint:pm,trim:TRIM,glass:GLS,brake:bl}[k]);m.castShadow=!ghost&&k!=='glass';m.receiveShadow=!ghost;if(k==='glass')m.renderOrder=2;body.add(m)}
 if(c.id==='truck'&&!ghost){const g=new MB();g.both(s=>g.box(s*.80,1.12,-2.19,.13,.24,.03,'#fff'));const m=new T.Mesh(g.build(),bl);own.push(m.geometry);body.add(m)}
 const wg=wheelGeo(c,lod),wheels=[];for(let i=0;i<4;i++){const s=i%2?-1:1,h=new T.Group(),sp=new T.Group(),t=new T.Mesh(wg.tyre,ghost?pm:tyreMat(c.id));t.castShadow=!ghost&&(!lod||c.id==='f1'||c.id==='truck');sp.add(t);if(wg.rim)sp.add(new T.Mesh(wg.rim,ghost?pm:RIM));if(s<0)sp.rotation.y=Math.PI;const q=new T.Group();q.add(sp);h.add(q);h.position.set(s*c.tw/2,c.rad,i<2?c.a:-c.b);group.add(h);wheels.push({hub:h,spin:q,side:s})}
 return{group,body,wheels,brake:bl,dispose(){own.forEach(x=>x.dispose())}}}
