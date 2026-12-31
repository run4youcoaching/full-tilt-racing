// Circuit geometry: centreline, surface heights, run-off, barriers and fast "where am I" queries.
import {clamp,lerp,mod,sstep} from './util.js';

export const TRACKS=[
 {id:'bathurst',name:'The Mountain',place:'New South Wales style',km:'6.2 km',note:'Climbs 170 m to a walled summit, then plunges back down to a long straight.',start:42,sky:'clear',sunEl:46,sunU:.6,sun:[1,.95,.86],sunI:4.0,fog:'#c3cdd6',fogD:.00030,hills:260,kind:'road',wall:'concrete',grass:[1.12,.93,1.0],dry:.75,laps:2,trees:'gum',ro:7,mount:[.30,.655]},
 {id:'monza',name:'Royal Park',place:'Lombardy style',km:'5.8 km',note:'Flat out through old parkland, broken up by tight chicanes and long fast curves.',start:0,sky:'cloudy',sunEl:48,sunU:.595,sun:[1,.96,.88],sunI:3.7,fog:'#b7c1d0',fogD:.00042,hills:40,kind:'road',wall:'armco',grass:[.95,.98,1],dry:.22,laps:2,trees:'park',ro:9},
 {id:'spa',name:'Ardennes Forest',place:'Belgian style',km:'7.0 km',note:'A long, fast roller coaster through pine forest under a heavy sky.',start:0,sky:'overcast',sunEl:34,sunU:.582,sun:[1,.97,.93],sunI:1.9,fog:'#a5adb6',fogD:.00062,hills:150,kind:'road',wall:'armco',grass:[.74,.86,.95],dry:.1,laps:2,trees:'pine',ro:10},
 {id:'stadium',name:'Red Dirt Stadium',place:'Stadium truck course',km:'0.8 km',note:'Jumps, whoops and berms in front of a full house at sundown.',start:14,sky:'sunset',sunEl:17,sunU:.605,sun:[1,.72,.48],sunI:3.4,envI:1.7,fog:'#9d94a0',fogD:.0009,hills:60,kind:'dirt',wall:'concrete',grass:[1,1,1],dry:.6,laps:5,trees:'none',ro:2.2},
];

// jump list for the dirt course, in metres from the start line: [start, up, flat, down, height]
const JUMPS=[[34,11,0,9,1.7],[66,11,0,10,1.9],[236,10,12,11,1.8],[394,4,0,4,.5],[403,4,0,4,.55],[412,4,0,4,.55],[421,4,0,4,.5],[430,4,0,4,.45],[545,13,0,12,2.5],[590,11,10,11,1.9],[716,9,0,9,1.1]];
const jumpH=s=>{let h=0;for(const[a,u,f,d,H]of JUMPS){const x=s-a;if(x>0&&x<u+f+d){if(x<u){const t=x/u;h+=H*.64*t*t*(1.6-.6*t)}else if(x<u+f)h+=H*.64;else{const t=(x-u-f)/d;h+=H*.64*(1-t*t*(3-2*t))}}}return h};

function smoothC(a,sig){const n=a.length,r=Math.ceil(sig*3),k=[];let s=0;for(let i=-r;i<=r;i++){const v=Math.exp(-i*i/(2*sig*sig));k.push(v);s+=v}const o=new Float32Array(n);for(let i=0;i<n;i++){let v=0;for(let j=-r;j<=r;j++)v+=a[mod(i+j,n)]*k[j+r];o[i]=v/s}return o}

export class Track{
 constructor(def,data){
  this.def=def;const N=this.N=data.x.length,ds=this.ds=data.step;this.len=N*ds;this.dirt=def.kind==='dirt';
  const roll=a=>Float32Array.from(a,(_,i)=>a[(i+def.start)%N]);
  this.x=roll(data.x);this.z=roll(data.z);this.y=roll(data.y);this.w=roll(data.w);this.line=smoothC(roll(data.line),this.dirt?4:1.2);
  this.dem=data.dem;
  const tx=this.tx=new Float32Array(N),tz=this.tz=new Float32Array(N);let k=new Float32Array(N);
  for(let i=0;i<N;i++){const a=mod(i-1,N),b=(i+1)%N;let dx=this.x[b]-this.x[a],dz=this.z[b]-this.z[a];const l=Math.hypot(dx,dz);tx[i]=dx/l;tz[i]=dz/l}
  for(let i=0;i<N;i++){const a=mod(i-1,N),b=(i+1)%N;k[i]=(tx[a]*tz[b]-tz[a]*tx[b])/(2*ds)}
  this.k=smoothC(k,this.dirt?3:1.5);
  if(this.dirt)for(let i=0;i<N;i++)this.y[i]=jumpH(i*ds);
  const ks=smoothC(k,this.dirt?6:7);this.bank=Float32Array.from(ks,v=>this.dirt?clamp(v*4,-.16,.16):clamp(v*3.2,-.075,.075));
  this.kEnv=new Float32Array(N);
  this._sides();
  // racing-line curvature drives the AI, the bot and the driving-line aid
  const lx=new Float32Array(N),lz=new Float32Array(N);for(let i=0;i<N;i++){lx[i]=this.x[i]-tz[i]*this.line[i];lz[i]=this.z[i]+tx[i]*this.line[i]}
  const lk=new Float32Array(N),g=this.dirt?4:2;this.lineDs=new Float32Array(N);
  for(let i=0;i<N;i++){const a=mod(i-g,N),b=(i+g)%N;const x1=lx[i]-lx[a],z1=lz[i]-lz[a],x2=lx[b]-lx[i],z2=lz[b]-lz[i],l1=Math.hypot(x1,z1),l2=Math.hypot(x2,z2);lk[i]=(x1*z2-z1*x2)/(l1*l2)/((l1+l2)/2);this.lineDs[i]=l2/g}
  this.lk=smoothC(lk,this.dirt?3:1.2);
  const vk=new Float32Array(N),h=this.dirt?3:3;for(let i=0;i<N;i++)vk[i]=(this.y[mod(i+h,N)]-2*this.y[i]+this.y[mod(i-h,N)])/(h*h*ds*ds);this.vk=smoothC(vk,this.dirt?4:2);
 }
 _sides(){
  const N=this.N,ds=this.ds,K=this.k,def=this.def;
  // how far each side can reach before it runs into another part of the circuit
  const reach=[new Float32Array(N),new Float32Array(N)],st=Math.max(1,Math.round(8/ds));
  for(let i=0;i<N;i+=2)for(let sd=0;sd<2;sd++){const g=sd?1:-1;let e=6;for(const t of[9,12,15,19,24,30,37,45,55]){const qx=this.x[i]-this.tz[i]*g*t,qz=this.z[i]+this.tx[i]*g*t;let m=1e9;for(let j=0;j<N;j+=st){const a=this.x[j]-qx,b=this.z[j]-qz,q=a*a+b*b;if(q<m)m=q}if(Math.sqrt(m)<t*.95-.4)break;e=t}reach[sd][i]=e;reach[sd][(i+1)%N]=e}
  const minF=(a,r)=>{const o=new Float32Array(N);for(let i=0;i<N;i++){let m=1e9;for(let j=-r;j<=r;j++)m=Math.min(m,a[mod(i+j,N)]);o[i]=m}return o},maxF=(a,r)=>{const o=new Float32Array(N);for(let i=0;i<N;i++){let m=-1e9;for(let j=-r;j<=r;j++)m=Math.max(m,a[mod(i+j,N)]);o[i]=m}return o};
  this.reach=reach.map(a=>smoothC(minF(a,3),2));
  const corner=[0,1].map(sd=>Float32Array.from(K,v=>Math.max(0,sd?-v:v)));// outer-side severity: right turns load the left side
  this.B=[],this.gravel=[],this.kerb=[],this.ext=[];
  for(let sd=0;sd<2;sd++){
   const out=maxF(corner[sd],Math.round(48/ds)),inn=maxF(corner[1-sd],Math.round(10/ds)),outn=maxF(corner[sd],Math.round(20/ds));
   const ro=new Float32Array(N),kb=new Float32Array(N);
   for(let i=0;i<N;i++){const f=i/N,mt=def.mount&&f>def.mount[0]&&f<def.mount[1];
    ro[i]=this.dirt?def.ro:mt?2.1+out[i]*30:def.ro+20*clamp((out[i]-.003)/.012,0,1);
    kb[i]=this.dirt?0:(inn[i]>.0045||outn[i]>.007)?(mt?.6:1):0}
   const roS=smoothC(ro,this.dirt?2:5),r=this.reach[sd],B=new Float32Array(N),E=new Float32Array(N);
   for(let i=0;i<N;i++){const lim=this.dirt?r[i]*.93:r[i]*.86;B[i]=Math.min(this.w[i]+roS[i],Math.max(lim,this.w[i]+1.3));E[i]=Math.max(Math.min(B[i]+(this.dirt?5:15),r[i]*.985),B[i]+.6)}
   this.B.push(smoothC(B,1));this.ext.push(smoothC(E,1));this.kerb.push(smoothC(kb,2));
   this.gravel.push(Float32Array.from(ro,(v,i)=>this.dirt?0:sstep(12,17,this.B[sd][i]-this.w[i])));
  }
 }
 // nearest track position. hint is a sample index; out = {i (float index), d (metres right of centre)}
 locate(px,pz,hint,out){
  const N=this.N,ds=this.ds;let i=mod(Math.round(hint),N);
  for(let n=0;n<8;n++){const dx=px-this.x[i],dz=pz-this.z[i],t=dx*this.tx[i]+dz*this.tz[i],d=-dx*this.tz[i]+dz*this.tx[i];const f=clamp(1-this.k[i]*d,.35,3);const st=Math.round(t/ds/f);if(!st)break;i=mod(i+clamp(st,-20,20),N)}
  const dx=px-this.x[i],dz=pz-this.z[i],t=dx*this.tx[i]+dz*this.tz[i];
  let a=t>=0?i:mod(i-1,N),b=(a+1)%N;const sx=this.x[b]-this.x[a],sz=this.z[b]-this.z[a],ax=px-this.x[a],az=pz-this.z[a];
  // intersect with interpolated normals (two fixed-point steps keep it continuous)
  let u=clamp((ax*sx+az*sz)/(sx*sx+sz*sz),0,1),d=0;
  for(let n=0;n<3;n++){let nx=-lerp(this.tz[a],this.tz[b],u),nz=lerp(this.tx[a],this.tx[b],u);const l=Math.hypot(nx,nz);nx/=l;nz/=l;d=(ax-sx*u)*nx+(az-sz*u)*nz;u=clamp(((ax-nx*d)*sx+(az-nz*d)*sz)/(sx*sx+sz*sz),0,1)}
  out.i=a+u;out.d=d;return out}
 find(px,pz){let m=1e18,b=0;for(let i=0;i<this.N;i+=2){const a=this.x[i]-px,c=this.z[i]-pz,q=a*a+c*c;if(q<m){m=q;b=i}}return b}
 at(a,f){const i=Math.floor(f),n=this.N,p=a[mod(i,n)];return p+(a[mod(i+1,n)]-p)*(f-i)}
 cub(a,f){const n=this.N,i=Math.floor(f),t=f-i,p0=a[mod(i-1,n)],p1=a[mod(i,n)],p2=a[mod(i+1,n)],p3=a[mod(i+2,n)];return p1+.5*t*(p2-p0+t*(2*p0-5*p1+4*p2-p3+t*(3*(p1-p2)+p3-p0)))}
 // surface height at a track position
 height(f,d){
  const w=this.at(this.w,f),ad=Math.abs(d),sd=d>0?1:0;let y=this.cub(this.y,f);const bk=this.at(this.bank,f);
  if(this.dirt){const o=clamp(ad-(w-3.2),0,4.2),fall=1-sstep(w+2.2,w+6.5,ad);const berm=clamp(-bk*Math.sign(d)*7,0,1);
   if(ad>w){const j=this.at(this.y,f);y=j*(1-sstep(w,w+3.4,ad))}
   return y+(berm*o*o*.075-bk*clamp(d,-w,w)*.8)*fall}
  y-=bk*clamp(d,-w-8,w+8);
  if(ad>w){const kb=this.at(this.kerb[sd],f),e=ad-w,kw=1.25*kb;if(kb>.05&&e<kw)y+=.055*kb*sstep(0,.5,e/kw)*(1-.4*sstep(.85,1,e/kw));else y-=.03*sstep(0,.8,e-kw)}
  return y}
 surface(f,d){const ad=Math.abs(d),w=this.at(this.w,f);if(this.dirt)return ad<w+.3?'dirt':'loose';if(ad<=w+.15)return'road';const sd=d>0?1:0,e=ad-w;if(e<1.25*this.at(this.kerb[sd],f))return'kerb';if(this.at(this.gravel[sd],f)>.5&&e>4&&ad<this.at(this.B[sd],f)-1.5)return'gravel';return'grass'}
 pos(f,d,o){const x=this.cub(this.x,f),z=this.cub(this.z,f);let tx=this.at(this.tx,f),tz=this.at(this.tz,f);const l=Math.hypot(tx,tz);tx/=l;tz/=l;o.x=x-tz*d;o.z=z+tx*d;o.tx=tx;o.tz=tz;return o}
 demH(x,z){const D=this.dem;if(!D)return 0;const c=clamp((x-D.x0)/D.dx,0,D.cols-1.001),r=clamp((z-D.z0)/D.dz,0,D.rows-1.001),i=r|0,j=c|0,a=r-i,b=c-j,h=D.h,C=D.cols;return .1*((h[i*C+j]*(1-b)+h[i*C+j+1]*b)*(1-a)+(h[i*C+C+j]*(1-b)+h[i*C+C+j+1]*b)*a)}
 // speed profile (m/s per sample) for a car's grip and power, along the racing line
 profile(p,g=1){
  const N=this.N,v=new Float32Array(N),G=9.81;
  for(let i=0;i<N;i++){const K=Math.abs(this.lk[i])+1e-5,mu=p.mu*(this.dirt?p.dirtMu:1)*g*.93,bk=Math.sign(this.lk[i])*this.bank[i];const den=K-mu*.5*1.2*p.ClA/p.m;const s=den>1e-6?Math.sqrt((mu+clamp(bk,-.05,.16))*G/den):999;v[i]=Math.min(s,p.vmax);if(this.dirt){const g=(this.y[(i+3)%N]-this.y[i])/3;if(g>.05)v[i]=Math.min(v[i],25*Math.sqrt(.14/g))}}
  for(let n=0;n<2;n++)for(let i=N-1;i>=0;i--){const b=(i+1)%N,mu=p.mu*(this.dirt?p.dirtMu:1)*g,vv=v[b],gr=(this.y[b]-this.y[i])/this.ds;const cap=mu*Math.max(G*.12,G*clamp(1+this.vk[i]*vv*vv/G,.12,1.15)+.5*1.2*p.ClA*vv*vv/p.m),lat=vv*vv*Math.abs(this.lk[b]);const a=Math.sqrt(Math.max(0,cap*cap-lat*lat))*.80+.5*1.2*p.CdA*vv*vv/p.m+G*gr*.8;v[i]=Math.min(v[i],Math.sqrt(vv*vv+2*Math.max(1,a)*this.lineDs[i]))}
  return v}
}
