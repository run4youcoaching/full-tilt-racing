// Builds the visible world for a circuit: road, kerbs, verges, terrain, barriers, trees, buildings, sky and light.
import * as T from '../lib/three.module.min.js';
import {clamp,lerp,mod,sstep,rng,noise,fbm,canvas} from './util.js';

const TL=new T.TextureLoader(),cache={};
export function tex(n,{srgb=true,rep=true,an=8}={}){if(cache[n])return cache[n];const p=TL.loadAsync('./tex/'+n).then(t=>{if(srgb)t.colorSpace=T.SRGBColorSpace;if(rep)t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=an;return t});return cache[n]=p}
const ctex=(c,o={})=>{const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=8;if(o.rep)t.wrapS=t.wrapT=T.RepeatWrapping;return t};
let NT;function noiseTex(){if(NT)return NT;const n=256,d=new Uint8Array(n*n*4),v=(x,y,f)=>{const X=x/n*f,Y=y/n*f,i=Math.floor(X),j=Math.floor(Y),u=X-i,w=Y-j,s=u*u*(3-2*u),t=w*w*(3-2*w),h=(a,b)=>noise(mod(a,f)*7.31+.5*f,mod(b,f)*5.17+f);return lerp(lerp(h(i,j),h(i+1,j),s),lerp(h(i,j+1),h(i+1,j+1),s),t)};
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){const o=(y*n+x)*4,a=v(x,y,4)*.5+v(x,y,8)*.3+v(x,y,16)*.2,b=v(x,y,16)*.5+v(x,y,32)*.3+v(x,y,64)*.2,c=v(x,y,64)*.6+v(x,y,128)*.4;d[o]=a*255;d[o+1]=b*255;d[o+2]=c*255;d[o+3]=255}
 NT=new T.DataTexture(d,n,n);NT.wrapS=NT.wrapT=T.RepeatWrapping;NT.magFilter=T.LinearFilter;NT.minFilter=T.LinearMipmapLinearFilter;NT.generateMipmaps=true;NT.needsUpdate=true;return NT}

// ---------- sky and image-based light ----------
export async function makeSky(renderer,scene,def){
 const img=await TL.loadAsync(`./tex/sky-${def.sky}.jpg`);img.colorSpace=T.SRGBColorSpace;img.wrapS=T.RepeatWrapping;img.minFilter=T.LinearFilter;img.generateMipmaps=false;
 const fog=new T.Color(def.fog);
 const m=new T.ShaderMaterial({side:T.BackSide,depthWrite:false,depthTest:true,fog:false,toneMapped:false,uniforms:{t:{value:img},f:{value:fog}},
  vertexShader:'varying vec3 d;void main(){d=position;vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.);gl_Position=p.xyww;}',
  fragmentShader:`uniform sampler2D t;uniform vec3 f;varying vec3 d;void main(){vec3 n=normalize(d);float u=atan(n.z,n.x)*.15915494+.5;float v=asin(clamp(n.y,-1.,1.))*.63661977;
   vec3 c=textureLod(t,vec2(u,max(v,.004)),0.).rgb;c=mix(f,c,smoothstep(-.005,.09,n.y));gl_FragColor=vec4(c,1.);
   #include <colorspace_fragment>
  }`});
 const sky=new T.Mesh(new T.SphereGeometry(10,48,24),m);sky.frustumCulled=false;sky.renderOrder=5;scene.add(sky);
 const e=await TL.loadAsync(`./tex/env-${def.sky}.png`),W=256,H=128,c=canvas(W,H*2,g=>g.drawImage(e.image,0,0)),px=c.getContext('2d').getImageData(0,0,W,H*2).data,f=new Float32Array(W*H*4);
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){const a=(y*W+x)*4,b=((y+H)*W+x)*4,o=((H-1-y)*W+x)*4,q=px[b]/255,k=q*q*14;for(let i=0;i<3;i++){const v=px[a+i]/255;f[o+i]=v*v*k}f[o+3]=1}
 const dt=new T.DataTexture(f,W,H,T.RGBAFormat,T.FloatType);dt.mapping=T.EquirectangularReflectionMapping;dt.magFilter=dt.minFilter=T.LinearFilter;dt.wrapS=T.RepeatWrapping;dt.needsUpdate=true;
 // iPhones cannot filter 32-bit floats, so use half floats
 const h=new Uint16Array(f.length);for(let i=0;i<f.length;i++)h[i]=T.DataUtils.toHalfFloat(f[i]);dt.image.data=h;dt.type=T.HalfFloatType;
 const pm=new T.PMREMGenerator(renderer),rt=pm.fromEquirectangular(dt);pm.dispose();dt.dispose();e.dispose();scene.environment=rt.texture;scene.environmentIntensity=def.envI||1.25;
 scene.fog=new T.FogExp2(fog,def.fogD);
 const az=(def.sunU-.5)*Math.PI*2,el=def.sunEl*Math.PI/180,dir=new T.Vector3(Math.cos(az)*Math.cos(el),Math.sin(el),Math.sin(az)*Math.cos(el));
 const sun=new T.DirectionalLight(new T.Color(...def.sun),def.sunI);sun.castShadow=true;scene.add(sun,sun.target);
 return{sky,sun,dir,dispose(){rt.dispose();img.dispose()}}}

// ---------- shader patches ----------
const GROUND_FRAG=`
 vec2 gp=vW.xz;float n1=texture2D(tN,gp*.0021).r,n2=texture2D(tN,gp*.017).g,n3=texture2D(tN,gp*.09).g;
 vec3 g1=texture2D(tG,gp*.31).rgb,g2=texture2D(tG,gp*.047+.3).rgb;
 vec3 gr=mix(g1,g2,.45);float lum=dot(gr,vec3(.3,.6,.1));
 vec3 lush=gr*vec3(.62,.60,.62);vec3 dry=lum*vec3(1.02,.84,.44)*1.12;
 float dq=clamp(uDry+(n1-.5)*1.1+(n2-.5)*.7,0.,1.);
 vec3 col=mix(lush,dry,dq)*uTint;col*=.74+.52*n3;col*=mix(1.,.42,clamp(vT,0.,1.));
`;
function groundMat(def,tx,strip){
 const m=new T.MeshStandardMaterial({roughness:1,metalness:0});m.envMapIntensity=.8;
 m.onBeforeCompile=s=>{Object.assign(s.uniforms,{tN:{value:noiseTex()},tG:{value:tx.grass},tR:{value:tx.gravel},tD:{value:tx.dirt},uTint:{value:new T.Vector3(...def.grass)},uDry:{value:def.dry}});
  s.vertexShader='varying vec3 vW;attribute float aT;varying float vT;'+(strip?'attribute vec4 aA;varying vec4 vA;':'')+'\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvW=(modelMatrix*vec4(position,1.)).xyz;vT=aT;'+(strip?'vA=aA;':''));
  s.fragmentShader='varying vec3 vW;varying float vT;uniform sampler2D tN,tG,tR,tD;uniform vec3 uTint;uniform float uDry;'+(strip?'varying vec4 vA;':'')+'\n'+s.fragmentShader.replace('#include <map_fragment>',def.kind==='dirt'?`
   float n3=texture2D(tN,vW.xz*.05).g,n1=texture2D(tN,vW.xz*.011).r;vec3 col=mix(texture2D(tD,vW.xz*.22).rgb,texture2D(tD,vW.xz*.05).rgb,.4)*(.62+.5*n3)*mix(vec3(1.),vec3(.82,.76,.72),n1);diffuseColor.rgb=col*vec3(1.12,1.0,.80);`
   :GROUND_FRAG+(strip?`
   float e=vA.x; // metres past the road edge
   float wob=(n2-.5)*2.4;vec3 gv=mix(texture2D(tR,vW.xz*.42).rgb,texture2D(tR,vW.xz*.09).rgb,.4)*vec3(1.05,.96,.80)*(.78+.4*n3);
   float gm=smoothstep(.35,.6,vA.y)*smoothstep(3.6,4.0,e+wob*.25)*(1.-smoothstep(-2.2,-1.8,e-vA.z+wob*.2));
   col=mix(col,gv,gm);
   float worn=smoothstep(1.9,.2,e-vA.w*1.25+wob*.5);col=mix(col,texture2D(tD,vW.xz*.3).rgb*vec3(.8,.78,.7),worn*.6);`:'')+'diffuseColor.rgb=col;')};
 return m}
function roadMat(def,tx,track){
 const m=new T.MeshStandardMaterial({roughness:.93,metalness:0,normalMap:def.kind==='dirt'?tx.dirtN:tx.asphaltN,normalScale:new T.Vector2(def.kind==='dirt'?1.1:.7,def.kind==='dirt'?1.1:.7)});
 m.onBeforeCompile=s=>{Object.assign(s.uniforms,{tN:{value:noiseTex()},tA:{value:tx.asphalt},tD:{value:tx.dirt},uLen:{value:track.len}});
  s.vertexShader='varying vec3 vW;attribute vec4 aA;varying vec4 vA;attribute float aT;varying float vT;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvW=(modelMatrix*vec4(position,1.)).xyz;vA=aA;vT=aT;');
  const f=def.kind==='dirt'?`
   float d=vA.x,w=vA.z,L=d-vA.w;vec2 g=vW.xz;float n1=texture2D(tN,g*.013).r,n2=texture2D(tN,vec2(d*.06,vA.y*.006)).g,n3=texture2D(tN,vec2(d*.42,vA.y*.012)).b;
   vec3 c=mix(texture2D(tD,g*.24).rgb,texture2D(tD,g*.06+.4).rgb,.35);
   float gro=exp(-L*L*.10);c*=mix(1.12,.60,gro*(.55+.6*n3));c=mix(c,c*vec3(.72,.66,.62),smoothstep(.45,.7,n1)*.8);c*=.8+.4*n2;
   c=mix(c,c*1.25,smoothstep(w-1.6,w-.2,abs(d))*n3*1.4);
   float st=step(abs(vA.y-1.),.6)*step(abs(d),w-.4);c*=vec3(1.18,1.04,.82);c=mix(c,vec3(.8),st*.7*(.6+n3*.5));
   rgh=mix(1.,.72,gro*smoothstep(.45,.7,n1));diffuseColor.rgb=c;`:`
   float d=vA.x,w=vA.z,L=d-vA.w,S=vA.y;vec2 g=vW.xz;float aa=max(fwidth(d),.004);
   float n1=texture2D(tN,g*.006).r,n2=texture2D(tN,vec2(d*.05,S*.004)).g,n3=texture2D(tN,vec2(d*.33,S*.0035)).b,n4=texture2D(tN,g*.11).g;
   float a1=dot(texture2D(tA,g*.42).rgb,vec3(.33)),a2=dot(texture2D(tA,g*.11).rgb,vec3(.33));
   float t=mix(a1,a2,.35)/.0118;vec3 c=vec3(.092,.092,.094)*mix(1.,t,.75);
   c*=.80+.42*n1;c*=.93+.14*n4;
   float lane=step(.5,fract(d/(w*2.)+.5))*.06;c*=1.-lane;                                         // laid in two passes
   float patchy=smoothstep(.60,.615,texture2D(tN,vec2(floor(S/37.)*.37,floor(d/3.6+.5)*.61)).g);c*=1.-.17*patchy;
   float tk=exp(-pow(abs(abs(L)-.78)*1.5,2.))+.55*exp(-L*L*.35);c*=1.-.40*clamp(tk,0.,1.)*(.55+.75*n3);   // rubber on the line
   float dust=smoothstep(w-1.5,w,abs(d));c=mix(c,vec3(.20,.18,.145),dust*.35*n4*1.6);
   float seam=smoothstep(aa+.02,0.,abs(d-.15))*.25;c*=1.-seam;
   float ln=smoothstep(aa,-aa,abs(abs(d)-(w-.22))-.075);
   float gs=mod(-S,8.),gb=step(-73.,S)*step(S,-.0);float side=step(0.,d);
   float gm=mod(-S-side*4.,8.);float bx=gb*step(.8,abs(d))*step(abs(d),4.);float box=bx*(step(gm,.16)+step(gm,1.3)*max(step(abs(d),.95),step(3.85,abs(d))));
   ln=max(ln,clamp(box,0.,1.));
   vec2 ck=floor(vec2(d,S+.8)/.8);float chk=step(-.8,S)*step(S,.8)*step(abs(d),w-.1);
   vec3 paint=vec3(.72)*(.72+.35*n4)*mix(1.,.8,tk);c=mix(c,paint,ln*.92);c=mix(c,mix(vec3(.03),vec3(.75),mod(ck.x+ck.y,2.)),chk);
   rgh=mix(.95,.76,clamp(tk*n3*1.4,0.,1.));c*=mix(1.,.62,vT);diffuseColor.rgb=c;`;
  s.fragmentShader='varying vec3 vW;varying vec4 vA;varying float vT;uniform sampler2D tN,tA,tD;uniform float uLen;float rgh;\n'+s.fragmentShader.replace('#include <map_fragment>',f).replace('#include <roughnessmap_fragment>','float roughnessFactor=rgh;')};
 return m}
function kerbMat(def,tx){const m=new T.MeshStandardMaterial({roughness:.75});const alt=def.id==='bathurst'?'vec3(.05,.13,.42)':def.id==='spa'?'vec3(.55,.42,.03)':'vec3(.50,.026,.02)';
 m.onBeforeCompile=s=>{s.uniforms.tN={value:noiseTex()};s.vertexShader='attribute vec4 aA;varying vec4 vA;attribute float aT;varying float vT;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvA=aA;vT=aT;');
  s.fragmentShader='varying vec4 vA;varying float vT;uniform sampler2D tN;\n'+s.fragmentShader.replace('#include <map_fragment>',`float b=fract(vA.y/3.2);float q=fwidth(vA.y/3.2);float k=smoothstep(.5-q,.5+q,b)*(1.-smoothstep(1.-q,1.,b));float n=texture2D(tN,vec2(vA.x*.4,vA.y*.03)).b;vec3 c=mix(vec3(.62),${def.id==='monza'||def.id==='bathurst'?'vec3(.50,.026,.02)':alt},k);c=mix(c,vec3(.05),clamp((n-.42)*2.2,0.,.75)*smoothstep(1.25,.1,vA.x));diffuseColor.rgb=c*mix(1.,.6,vT);`)};
 return m}

// ---------- generic strip along the track ----------
// cols(i) -> [{d, y?}]. Attribute aA carries whatever attr(i,d,col) returns.
function strip(tr,i0,i1,cols,attr,tree,flip){
 const P=[],A=[],S=[],I=[],U=[],o={};let nc=0;
 for(let i=i0;i<=i1;i++){const j=mod(i,tr.N),c=cols(j,i);nc=c.length;for(let k=0;k<nc;k++){const q=c[k],d=q.d;const x=tr.x[j]-tr.tz[j]*d,z=tr.z[j]+tr.tx[j]*d,y=q.y!==undefined?q.y:tr.height(j,d)+(q.dy||0);P.push(x,y,z);U.push(x*.3,z*.3);A.push(...attr(j,d,k,i));S.push(tree?tree(x,z):0)}}
 for(let r=0;r<i1-i0;r++)for(let k=0;k<nc-1;k++){const a=r*nc+k,b=a+1,c=a+nc,d=c+1;flip?I.push(a,c,b,b,c,d):I.push(a,b,c,b,d,c)}
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.setAttribute('uv',new T.Float32BufferAttribute(U,2));g.setAttribute('aA',new T.Float32BufferAttribute(A,4));g.setAttribute('aT',new T.Float32BufferAttribute(S,1));g.setIndex(I);g.computeVertexNormals();return g}

// ---------- adverts (all fictional) ----------
const ADS=[['REDGUM','#8f1d14','#fff'],['Southern Cross TYRES','#0c2a5b','#fff'],['KOOKABURRA OIL','#f2c200','#111'],['Waratah Brakes','#fff','#0a5c4a'],['VELOCE','#0b7a3b','#fff'],['ARDEN FUEL','#fff','#c4161c'],['Nullarbor FREIGHT','#e4572e','#fff'],['Apex Radio 98.7','#16181d','#fff'],['CONTOUR WATCHES','#e8e6df','#1b1b1b'],['Magpie LAGER','#111','#fff']];
let adT;function adTex(){if(adT)return adT;return adT=ctex(canvas(2048,640,(g,W,H)=>{ADS.forEach(([t,b,f],i)=>{const x=(i%2)*1024,y=(i>>1)*128;g.fillStyle=b;g.fillRect(x,y,1024,128);g.fillStyle=f;g.textAlign='center';g.textBaseline='middle';let s=92;do{g.font=`800 ${s}px "Saira Condensed","Arial Narrow",Arial,sans-serif`;s-=4}while(g.measureText(t).width>940);g.fillText(t,x+512,y+68);g.fillStyle='rgba(0,0,0,.10)';g.fillRect(x+1020,y,4,128)})}))}
const adUV=i=>{const x=(i%2)*.5,y=1-((i>>1)+1)*.2;return[x+.002,y+.004,x+.498,y+.196]};

class Geo{constructor(){this.p=[];this.n=[];this.u=[];this.c=[];this.i=[]}
 quad(a,b,c,d,uv=[0,0,1,1],col=[1,1,1]){const o=this.p.length/3;this.p.push(...a,...b,...c,...d);const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=d[0]-a[0],vy=d[1]-a[1],vz=d[2]-a[2];let nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;const l=Math.hypot(nx,ny,nz)||1;nx/=l;ny/=l;nz/=l;for(let k=0;k<4;k++){this.n.push(nx,ny,nz);this.c.push(...col)}this.u.push(uv[0],uv[1],uv[2],uv[1],uv[2],uv[3],uv[0],uv[3]);this.i.push(o,o+1,o+2,o,o+2,o+3)}
 // box in a local frame F={o:[x,y,z],r:[x,z],f:[x,z]}: x along r, z along f
 box(F,x0,x1,y0,y1,z0,z1,col=[1,1,1],uv){const q=(x,y,z)=>[F.o[0]+F.r[0]*x+F.f[0]*z,F.o[1]+y,F.o[2]+F.r[1]*x+F.f[1]*z];const Q=(a,b,c,d)=>this.quad(a,b,c,d,uv,col);
  Q(q(x0,y0,z1),q(x1,y0,z1),q(x1,y1,z1),q(x0,y1,z1));Q(q(x1,y0,z0),q(x0,y0,z0),q(x0,y1,z0),q(x1,y1,z0));Q(q(x1,y0,z1),q(x1,y0,z0),q(x1,y1,z0),q(x1,y1,z1));Q(q(x0,y0,z0),q(x0,y0,z1),q(x0,y1,z1),q(x0,y1,z0));Q(q(x0,y1,z1),q(x1,y1,z1),q(x1,y1,z0),q(x0,y1,z0));Q(q(x0,y0,z0),q(x1,y0,z0),q(x1,y0,z1),q(x0,y0,z1))}
 geo(){const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(this.p,3));g.setAttribute('normal',new T.Float32BufferAttribute(this.n,3));g.setAttribute('uv',new T.Float32BufferAttribute(this.u,2));g.setAttribute('color',new T.Float32BufferAttribute(this.c,3));g.setIndex(this.i);return g}
 get empty(){return!this.i.length}}
const lin=h=>{const c=new T.Color(h);return[c.r,c.g,c.b]};

// crowd: a tileable picture of seated people
let crT;function crowdTex(){if(crT)return crT;const R=rng(5);return crT=ctex(canvas(1024,512,(g,W,H)=>{g.fillStyle='#4b4e54';g.fillRect(0,0,W,H);const rows=8,rh=H/rows,shirts=['#c33','#e8e8e8','#24406e','#e0b030','#2d2f36','#7aa5cf','#b5502c','#3a7d4d','#d7d2c4','#8d2130','#f0f0f0','#555b66','#ef7f1a','#1d2a44'];
 for(let r=0;r<rows;r++){const y=r*rh;g.fillStyle='#777b80';g.fillRect(0,y+rh*.86,W,rh*.14);g.fillStyle='#2e3136';g.fillRect(0,y+rh*.80,W,rh*.08);for(let x=0;x<W;x+=21.33){if(R()<.13){g.fillStyle='#38598f';g.fillRect(x+3,y+rh*.42,15,rh*.42);continue}const cx=x+10+R()*4-2,by=y+rh*.82-R()*3;g.fillStyle=shirts[R()*shirts.length|0];g.beginPath();g.ellipse(cx,by-14,8,16,0,0,7);g.fill();g.fillStyle='rgba(0,0,0,.25)';g.fillRect(cx-8,by-6,16,8);const sk=['#e2b290','#c98f68','#8a5a3c','#f0c8a8'][R()*4|0];if(R()<.25){g.strokeStyle=sk;g.lineWidth=3;g.beginPath();g.moveTo(cx-6,by-22);g.lineTo(cx-11,by-42);g.stroke()}g.fillStyle=sk;g.beginPath();g.arc(cx,by-35,6,0,7);g.fill();g.fillStyle=R()<.4?shirts[R()*shirts.length|0]:['#2a1c12','#5b3b1e','#111','#a8854e'][R()*4|0];g.beginPath();g.arc(cx,by-37,6.3,Math.PI,0);g.fill()}}}),{rep:true})}

// ---------- the builder ----------
export async function buildWorld(renderer,scene,tr,q,onP=()=>{}){
 const def=tr.def,N=tr.N,ds=tr.ds,R=rng(def.id.length*991+7),root=new T.Group();scene.add(root);const dispose=[];
 const [grass,gravel,dirt,dirtN,asphalt,asphaltN,concrete,trees]=await Promise.all([tex('grass.webp'),tex('gravel.webp'),tex('dirt.webp'),tex('dirt-n.webp',{srgb:false}),tex('asphalt.webp'),tex('asphalt-n.webp',{srgb:false}),tex('concrete.webp'),tex('trees.webp',{rep:false,an:4})]);
 const tx={grass,gravel,dirt,dirtN,asphalt,asphaltN};onP(.25);
 const add=(g,m,o={})=>{const s=new T.Mesh(g,m);s.receiveShadow=o.rs!==false;s.castShadow=!!o.cs;s.matrixAutoUpdate=false;root.add(s);dispose.push(g);return s};
 const tick=()=>new Promise(r=>setTimeout(r));
 const bowl=def.id==='stadium';

 // terrain height with the circuit cut into it
 let mnx=1e9,mxx=-1e9,mnz=1e9,mxz=-1e9;for(let i=0;i<N;i++){mnx=Math.min(mnx,tr.x[i]);mxx=Math.max(mxx,tr.x[i]);mnz=Math.min(mnz,tr.z[i]);mxz=Math.max(mxz,tr.z[i])}
 const near={};const nearest=(x,z)=>{let m=1e18,b=0;for(let i=0;i<N;i+=4){const a=tr.x[i]-x,c=tr.z[i]-z,q=a*a+c*c;if(q<m){m=q;b=i}}for(let k=-3;k<=3;k++){const i=mod(b+k,N),a=tr.x[i]-x,c=tr.z[i]-z,q=a*a+c*c;if(q<m){m=q;b=i}}near.i=b;near.dist=Math.sqrt(m);const dx=x-tr.x[b],dz=z-tr.z[b];near.d=(-dx*tr.tz[b]+dz*tr.tx[b])>0?1:0;return near};
 const blend=def.id==='bathurst'?55:100;
 const groundY=(x,z,cut)=>{if(bowl)return cut?-.25:0;const n=nearest(x,z),e=tr.ext[n.d][n.i],g=n.d?1:-1,py=tr.y[n.i]-tr.bank[n.i]*g*(tr.w[n.i]+8);
  const out=Math.max(mnx-x,x-mxx,mnz-z,z-mxz)-420;let h=tr.demH(x,z)+(noise(x*.02,z*.02)-.5)*2.2;if(out>0){const f=sstep(0,2600,out);h=h*(1-f*.4)+f*def.hills*(fbm(x*.00075+9,z*.00075+4)*1.5-.12)}
  const t=sstep(e-2,e+blend,n.dist);let y=lerp(py,h,t);if(cut)y-=4.5*(1-sstep(e-15,e-1,n.dist))+.25*(1-sstep(e,e+16,n.dist));return y};

 // tree placement first, because the ground is darkened under them
 const cell=22,dens=new Map(),dk=(x,z)=>Math.floor(x/cell)*100003+Math.floor(z/cell);
 const list=[];const ex=bowl?0:q.low?380:560;
 if(def.trees!=='none'){const st=def.trees==='gum'?17:q.low?13:10.5;
  for(let x=mnx-ex;x<mxx+ex;x+=st)for(let z=mnz-ex;z<mxz+ex;z+=st){const X=x+(R()-.5)*st*1.1,Z=z+(R()-.5)*st*1.1;const n=nearest(X,Z),e=tr.B[n.d][n.i],i=n.i;let cl=noise(X*.006+3,Z*.006+8)*.65+noise(X*.021,Z*.021)*.35;
   const f=i/N,edge=n.dist-e;if(edge<5)continue;if(edge>230&&R()<.45)continue;if(edge>400&&R()<.5)continue;
   let p,kind;
   if(def.trees==='gum'){const mt=f>.24&&f<.70;p=cl>(mt?.36:.47)?.8:.12;if(edge<11)p*=mt?.7:.15;kind=R()<.52?6:R()<.55?7:R()<.6?1:2}
   else if(def.trees==='park'){p=cl>.40?.9:.18;if(edge<12)p*=.35;if(f<.06||f>.93)p*=edge<60?0:.8;kind=[0,1,0,3,2,1][R()*6|0]}
   else{p=cl>.32?.95:.15;if(edge<10)p*=.45;if(f<.05||f>.965)p*=edge<70?0:.8;kind=R()<.72?4+(R()*2|0):[0,1,3,2][R()*4|0]}
   if(R()>p)continue;list.push([X,Z,kind,edge]);const k=dk(X,Z);dens.set(k,(dens.get(k)||0)+(kind===2?.5:1))}}
 const dn=(x,z)=>{const u=x/cell-.5,v=z/cell-.5,i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j,D=(p,q)=>dens.get(p*100003+q)||0;return clamp(((D(i,j)*(1-a)+D(i+1,j)*a)*(1-b)+(D(i,j+1)*(1-a)+D(i+1,j+1)*a)*b)*(def.trees==='gum'?.33:.27),0,1)};
 await tick();onP(.4);

 // terrain grid: fine near the circuit, stretching out to the horizon
 {const cs=q.low?19:14,axis=(a,b)=>{const m=bowl?160:460,v=[];for(let x=a-m;x<=b+m;x+=cs)v.push(x);let s=cs;const L=[],Rr=[];let l=v[0],r=v[v.length-1];for(let i=0;i<19;i++){s*=1.31;l-=s;r+=s;L.unshift(l);Rr.push(r)}return[...L,...v,...Rr]};
  const X=axis(mnx,mxx),Z=axis(mnz,mxz),nx=X.length,nz=Z.length,P=new Float32Array(nx*nz*3),A=new Float32Array(nx*nz);
  for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){const o=j*nx+i;P[o*3]=X[i];P[o*3+1]=groundY(X[i],Z[j],true);P[o*3+2]=Z[j];A[o]=dn(X[i],Z[j]);const far=Math.max(mnx-X[i],X[i]-mxx,mnz-Z[j],Z[j]-mxz)-ex;if(far>0)A[o]=clamp(noise(X[i]*.0013,Z[j]*.0013)*2.2-.5,0,1)*(def.trees==='gum'?.6:.95)}
  const nrm=new Float32Array(P.length);for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){const a=Math.max(0,i-1),b=Math.min(nx-1,i+1),c=Math.max(0,j-1),d=Math.min(nz-1,j+1),sx=(P[(j*nx+b)*3+1]-P[(j*nx+a)*3+1])/(X[b]-X[a]),sz=(P[(d*nx+i)*3+1]-P[(c*nx+i)*3+1])/(Z[d]-Z[c]),l=Math.hypot(sx,1,sz),o=(j*nx+i)*3;nrm[o]=-sx/l;nrm[o+1]=1/l;nrm[o+2]=-sz/l}
  const pA=new T.BufferAttribute(P,3),nA=new T.BufferAttribute(nrm,3),tA=new T.BufferAttribute(A,1),m=groundMat(def,tx,false),B=36;
  for(let j=0;j<nz-1;j+=B)for(let i=0;i<nx-1;i+=B){const I=[];for(let b=j;b<Math.min(nz-1,j+B);b++)for(let a=i;a<Math.min(nx-1,i+B);a++){const o=b*nx+a;I.push(o,o+nx,o+1,o+1,o+nx,o+nx+1)}
   const g=new T.BufferGeometry();g.setAttribute('position',pA);g.setAttribute('normal',nA);g.setAttribute('aT',tA);g.setIndex(I);const bb=new T.Box3(),v=new T.Vector3();for(const o of I)bb.expandByPoint(v.fromArray(P,o*3));g.boundingBox=bb;g.boundingSphere=bb.getBoundingSphere(new T.Sphere());add(g,m)}
  dispose.push(m)}
 await tick();onP(.55);

 // road, kerbs, verges in chunks so the phone only draws what it can see
 const rm=roadMat(def,tx,tr),gm=groundMat(def,tx,true),km=kerbMat(def,tx),step=Math.round((bowl?80:240)/ds);
 const wallTexCol=lin('#b9b7b0').map(v=>v*1.0);
 const wm=new T.MeshStandardMaterial({map:concrete,vertexColors:true,roughness:.9,side:T.DoubleSide});
 const am=new T.MeshStandardMaterial({color:'#a9adb2',metalness:.75,roughness:.42,side:T.DoubleSide,vertexColors:true});
 const hm=new T.MeshStandardMaterial({map:adTex(),roughness:.7,side:T.DoubleSide});
 const fT=ctex(canvas(128,128,(g,W)=>{g.clearRect(0,0,W,W);g.strokeStyle='rgba(168,174,180,1)';g.lineWidth=5;for(let i=-1;i<5;i++){g.beginPath();g.moveTo(i*32,0);g.lineTo(i*32+128,128);g.moveTo(i*32+128,0);g.lineTo(i*32,128);g.stroke()}}),{rep:true});
 const fm=new T.MeshLambertMaterial({map:fT,transparent:true,opacity:.55,side:T.DoubleSide,depthWrite:false});
 const pm=new T.MeshStandardMaterial({vertexColors:true,roughness:.8});
 dispose.push(rm,gm,km,wm,am,hm,fT,fm,pm);
 const wp=(i,d,y)=>{const j=mod(i,N);return[tr.x[j]-tr.tz[j]*d,y,tr.z[j]+tr.tx[j]*d]};
 const straight=i=>{let m=0;for(let k=-Math.round(20/ds);k<=Math.round(20/ds);k+=2)m=Math.max(m,Math.abs(tr.k[mod(i+k,N)]));return m<.0035};
 for(let a=0;a<N;a+=step){const b=Math.min(N,a+step);
  const rc=bowl?[-1,-.9,-.78,-.62,-.45,-.3,-.15,0,.15,.3,.45,.62,.78,.9,1]:[-1,-.5,0,.5,1];
  const S=i=>{const s=i*ds;return s>tr.len-90?s-tr.len:s};
  add(strip(tr,a,b,j=>rc.map(t=>({d:t*(tr.w[j]+(bowl?0:.12))})),(j,d,k,i)=>[d,(b===N&&i===N)||a>N/2?i*ds-(i*ds>tr.len-90||(a*ds>tr.len-250)?tr.len:0):i*ds,tr.w[j],tr.line[j]],bowl?null:(x,z)=>dn(x,z)*.0),rm);
  for(let sd=0;sd<2;sd++){const g=sd?1:-1,B=tr.B[sd],E=tr.ext[sd];
   const cs=j=>{const w=tr.w[j],o=[0,bowl?.8:.03,1.4,3.2].map(v=>({d:g*(w+v)}));const b0=B[j];if(bowl)o.push({d:g*(w+4.6)},{d:g*(w+6.6)});else o.push({d:g*Math.max(w+3.4,(w+b0)/2)},{d:g*Math.max(w+3.6,b0)});const xe=Math.max(E[j],b0+.5);
     const y=bowl?-.05:groundY(...(p=>[p[0],p[2]])(wp(j,g*xe,0)),false);o.push({d:g*xe,y:bowl?undefined:Math.min(y,tr.height(j,g*b0)+6)},{d:g*(xe+2.5),y:(bowl?0:y)-4});return o};
   add(strip(tr,a,b,cs,(j,d)=>[Math.abs(d)-tr.w[j],tr.gravel[sd][j],B[j]-tr.w[j],tr.kerb[sd][j]],bowl?null:dn,!sd),gm);
   // kerbs
   if(!bowl){let any=false;for(let i=a;i<=b;i++)if(tr.kerb[sd][mod(i,N)]>.05){any=true;break}
    if(any)add(strip(tr,a,b,j=>{const k=tr.kerb[sd][j];return[-.05,.25,.7,1.05,1.32].map(v=>({d:g*(tr.w[j]+v*Math.max(k,.001)),dy:k>.05?.012:-.25}))},(j,d,k,i)=>[Math.abs(d)-tr.w[j],i*ds,0,0],null,!sd),km)}
   // barriers
   const W=new Geo(),AR=new Geo(),AD=new Geo(),F=new Geo();const mt=j=>def.mount&&j/N>def.mount[0]-.01&&j/N<def.mount[1]+.01;const conc=j=>bowl||def.wall==='concrete'&&(mt(j)||straight(j))||(j/N<.05||j/N>.95);
   const bs=bowl?3:ds<3?2:1;
   for(let i=a;i<b;i+=bs){const j=mod(i,N),j2=mod(Math.min(i+bs,b),N),d1=g*(B[j]+.25),d2=g*(B[j2]+.25),y1=tr.height(j,d1),y2=tr.height(j2,d2);
    const gap=false;if(gap)continue;
    const p=(q,d,y)=>wp(q,d,y);const Qd=(G,dA,dB,h0,h1,uv,col)=>{const A0=p(j,d1+g*dA,y1+h0),A1=p(j2,d2+g*dA,y2+h0),B1=p(j2,d2+g*dB,y2+h1),B0=p(j,d1+g*dB,y1+h1);sd?G.quad(A0,A1,B1,B0,uv,col):G.quad(A1,A0,B0,B1,uv&&[uv[0],uv[1],uv[2],uv[3]],col)};
    if(conc(j)){const u=i*.35;let c=wallTexCol.map(v=>v*4.2);
     if(mt(j)){const s=Math.floor(i/9)%6;if(s===1)c=[.05,.17,.62].map(v=>v*5);if(s===4)c=[.60,.05,.04].map(v=>v*5)}
     Qd(W,-.12,0,-.3,1.02,[u,0,u+.35,.3],c);Qd(W,0,.24,1.02,1.02,[u,0,u+.35,.05],c);
     {const A0=p(j,d1+g*.24,y1+1.02),A1=p(j2,d2+g*.24,y2+1.02),B1=p(j2,d2+g*.4,y2-1),B0=p(j,d1+g*.4,y1-1);sd?W.quad(A0,A1,B1,B0,[u,0,u+.35,.3],wallTexCol):W.quad(A1,A0,B0,B1,[u,0,u+.35,.3],wallTexCol)}
     // adverts on the wall along straights: one board every 3 samples
    }else{const c=[1,1,1];for(const h of[.32,.66,1.0]){Qd(AR,0,.06,h-.16,h-.08,undefined,c);Qd(AR,.06,.06,h-.08,h+.02,undefined,c.map(v=>v*.75));Qd(AR,.06,0,h+.02,h+.12,undefined,c)}
     if(i%1===0){const j0=j,F0={o:p(j0,d1+g*.16,y1),r:[-tr.tz[j0]*g,tr.tx[j0]*g],f:[tr.tx[j0],tr.tz[j0]]};AR.box(F0,0,.1,-.4,1.14,-.07,.07,[.7,.7,.7])}}
    // catch fencing where crowds sit close or the wall is tight
    if((bowl||conc(j)&&!mt(j)||(def.id!=='bathurst'&&Math.floor(i/30)%3===0))){const y0=1.02,u=i*ds*2;Qd(F,.3,.3,y0,y0+2.6,[u,0,u+ds*bs*2,5.2]);Qd(F,.3,-.25,y0+2.6,y0+3.2,[u,0,u+ds*bs*2,1.6]);if(i%(bowl?6:2)===0){const F0={o:p(j,d1+g*.36,y1),r:[-tr.tz[j]*g,tr.tx[j]*g],f:[tr.tx[j],tr.tz[j]]};AR.box(F0,0,.07,.4,3.7,-.04,.04,[.55,.55,.55])}}
   }
   const bl=bowl?9:Math.round(12/ds);for(let i=a;i+bl<=b;i+=bl){const j=mod(i,N),e=mod(i+bl,N);if(!conc(j)||mt(j)&&(i/bl|0)%3||(!bowl&&!straight(j)))continue;const id=((i/bl|0)*7+sd*3)%ADS.length,uv=adUV(id);const n=bowl?3:bl;for(let k=0;k<n;k++){const q1=mod(i+Math.round(k*bl/n),N),q2=mod(i+Math.round((k+1)*bl/n),N),da=g*(B[q1]+.10),db=g*(B[q2]+.10),ya=tr.height(q1,g*(B[q1]+.25)),yb=tr.height(q2,g*(B[q2]+.25));const f0=k/n,f1=(k+1)/n;const U=(f)=>lerp(uv[0],uv[2],f);
      const A=wp(q1,da,ya+.08),Bp=wp(q2,db,yb+.08),C=wp(q2,db+g*.07,yb+.96),D=wp(q1,da+g*.07,ya+.96);
      if(!sd)AD.quad(A,Bp,C,D,[U(f0),uv[1],U(f1),uv[3]]);else AD.quad(Bp,A,D,C,[U(1-f1),uv[1],U(1-f0),uv[3]])}}
   if(!W.empty)add(W.geo(),wm,{cs:true});if(!AR.empty)add(AR.geo(),am,{cs:true});if(!AD.empty)add(AD.geo(),hm);if(!F.empty){const m=add(F.geo(),fm,{rs:false});m.renderOrder=3}
  }}
 await tick();onP(.72);

 // trees: one instanced draw per 260 m block, turned to face the camera in the vertex shader
 const sunAz=(def.sunU-.5)*Math.PI*2,faceSun=new T.Vector2(Math.cos(sunAz),Math.sin(sunAz));
 if(list.length){
  const base=new T.PlaneGeometry(1,1);base.translate(0,.5,0);
  const amb=def.sky==='overcast'?.78:1.0;
  const tm=new T.MeshBasicMaterial({map:trees,alphaTest:.42,side:T.DoubleSide,color:new T.Color(amb,amb,amb)});
  const patch=(m,sh)=>{m.onBeforeCompile=s=>{s.uniforms.uSun={value:faceSun};s.vertexShader='attribute vec4 iP;attribute vec4 iQ;uniform vec2 uSun;varying vec3 vC;varying float vH;\n'+s.vertexShader
    .replace('#include <uv_vertex>','#include <uv_vertex>\nfloat kd=iQ.x;vec2 c0=vec2(mod(kd,4.)*.25,.5-floor(kd/4.)*.5);float fx=iQ.z>0.?uv.x:1.-uv.x;vMapUv=c0+vec2((.004+fx*.992)*.25,(.002+uv.y*.994)*.5);vC=vec3(iQ.y);vH=uv.y;')
    .replace('#include <begin_vertex>',`vec2 dv=${sh?'uSun':'normalize(cameraPosition.xz-iP.xz)'};vec3 transformed=iP.xyz+vec3(-dv.y,0.,dv.x)*position.x*iP.w+vec3(0.,position.y*iP.w-.25,0.);`);
    s.fragmentShader='varying vec3 vC;varying float vH;\n'+s.fragmentShader.replace('#include <alphatest_fragment>',sh?'if(diffuseColor.a<.4)discard;':'#include <alphatest_fragment>\ndiffuseColor.rgb*=vC*(.62+.5*vH)*'+(def.trees==='gum'?'vec3(1.30,1.42,1.10)':def.trees==='pine'?'vec3(.95,.98,1.)':'vec3(1.)')+';')};return m};
  patch(tm,false);const dm=patch(new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,map:trees,alphaTest:.4,side:T.DoubleSide}),true);
  tm.customProgramCacheKey=()=>'tree'+def.trees;dm.customProgramCacheKey=()=>'treeD';dispose.push(tm,dm,base);
  const cells=new Map();for(const t of list){const k=Math.floor(t[0]/340)+','+Math.floor(t[1]/340);(cells.get(k)||cells.set(k,[]).get(k)).push(t)}
  const HT=[[13,20],[14,21],[3.5,6.5],[13,19],[15,24],[17,28],[13,22],[10,17]];
  for(const c of cells.values()){const n=c.length,p=new Float32Array(n*4),qv=new Float32Array(n*4),bb=new T.Box3(),v=new T.Vector3();
   c.forEach(([x,z,k,e],i)=>{const h=lerp(HT[k][0],HT[k][1],R())*(e<14?.8:1),y=groundY(x,z,true)-.1;p.set([x,y,z,h],i*4);qv.set([k,.82+R()*.36,R()<.5?1:-1,0],i*4);bb.expandByPoint(v.set(x-h/2,y,z-h/2));bb.expandByPoint(v.set(x+h/2,y+h,z+h/2))});
   const g=new T.InstancedBufferGeometry();g.index=base.index;g.attributes.position=base.attributes.position;g.attributes.normal=base.attributes.normal;g.attributes.uv=base.attributes.uv;g.setAttribute('iP',new T.InstancedBufferAttribute(p,4));g.setAttribute('iQ',new T.InstancedBufferAttribute(qv,4));g.instanceCount=n;g.boundingBox=bb;g.boundingSphere=bb.getBoundingSphere(new T.Sphere());
   const m=add(g,tm,{cs:true,rs:false});m.customDepthMaterial=dm}}
 await tick();onP(.85);

 // ---------- buildings ----------
 const G=new Geo(),AD=new Geo(),CR=new Geo(),GL=new Geo(),markers=[],tyres=[],posts=[];
 const frame=(i,d,dy=0)=>{const j=mod(Math.round(i),N);return{o:wp(j,d,tr.height(j,Math.sign(d)*Math.min(Math.abs(d),tr.B[d>0?1:0][j]))+dy),r:[-tr.tz[j]*Math.sign(d),tr.tx[j]*Math.sign(d)],f:[tr.tx[j],tr.tz[j]]}};
 const W=lin('#d9dad6'),Gy=lin('#8b9096'),Dk=lin('#2b2f36'),St=lin('#70757c');
 // the box helper wants r × up = f handedness; mirror on the left side so faces point outwards
 const bx=(F,...a)=>{const s=F.r[0]*F.f[1]-F.r[1]*F.f[0];if(s<0){G.box(F,...a)}else{const[x0,x1,y0,y1,z0,z1,c]=a;G.box({o:F.o,r:F.r,f:[-F.f[0],-F.f[1]]},x0,x1,y0,y1,-z1,-z0,c)}};
 const fq=(GG,F,P1,P2,P3,P4,uv,c)=>{const q=p=>[F.o[0]+F.r[0]*p[0]+F.f[0]*p[2],F.o[1]+p[1],F.o[2]+F.r[1]*p[0]+F.f[1]*p[2]];const s=F.r[0]*F.f[1]-F.r[1]*F.f[0];s<0?GG.quad(q(P1),q(P2),q(P3),q(P4),uv,c):GG.quad(q(P2),q(P1),q(P4),q(P3),uv,c)};
 function stand(i,sd,len,rows,roof,back=3.5){const g=sd?1:-1,j=mod(Math.round(i),N),F=frame(i,g*(tr.B[sd][j]+back)),n=Math.max(1,Math.round(len/12)),l=len/n,dep=rows*.85,ht=rows*.48;
  for(let k=0;k<n;k++){const z0=-len/2+k*l,z1=z0+l-.35;fq(CR,F,[0,1.6,z1],[0,1.6,z0],[dep,1.6+ht,z0],[dep,1.6+ht,z1],[k*.37,0,k*.37+l/12*1.1,rows/8]);
   bx(F,0,.2,-2,1.6,z0,z1,W);bx(F,dep,dep+.3,-2,1.8+ht,z0,z1,Gy);
   if(roof){bx(F,dep-.2,dep+.2,ht,ht+5.2,z0+.2,z0+.5,St);bx(F,1.2,dep+1,ht+5.1,ht+5.35,z0-.17,z1+.17,W);fq(AD,F,[1.15,ht+4.3,z1],[1.15,ht+4.3,z0],[1.15,ht+5.4,z0],[1.15,ht+5.4,z1],adUV((k*3+rows)%ADS.length))}}
  bx(F,.2,dep,-2,1.5,-len/2-.2,-len/2,Gy);bx(F,.2,dep,-2,1.5,len/2-.2,len/2,Gy)}
 function gantry(i,label){const j=mod(i,N),h=6.4,hw0=tr.B[0][j]+.8,hw1=tr.B[1][j]+.8,y=tr.y[j],F={o:[tr.x[j],y,tr.z[j]],r:[-tr.tz[j],tr.tx[j]],f:[-tr.tx[j],-tr.tz[j]]};
  G.box(F,-hw0-.4,-hw0,-2,h+1.4,-.4,.4,Dk);G.box(F,hw1,hw1+.4,-2,h+1.4,-.4,.4,Dk);G.box(F,-hw0,hw1,h,h+1.5,-.35,.35,Dk);
  const sc=ctex(canvas(1024,96,(c,w,H)=>{c.fillStyle='#ffd21a';c.fillRect(0,0,w,H);c.fillStyle='#111';c.font='800 70px "Saira Condensed","Arial Narrow",Arial';c.textAlign='center';c.textBaseline='middle';c.fillText(label,w/2,H/2+5);for(let x=0;x<4;x++)for(let y=0;y<4;y++)if((x+y)%2){c.fillRect(x*24,y*24,24,24);c.fillRect(w-96+x*24,y*24,24,24)}}));
  const g=new Geo(),wd=Math.min(16,hw0+hw1);for(const s of[1,-1])g.quad(...[[-wd/2*s,h+.05,.37*s],[wd/2*s,h+.05,.37*s],[wd/2*s,h+1.45,.37*s],[-wd/2*s,h+1.45,.37*s]].map(p=>[F.o[0]+F.r[0]*p[0]+F.f[0]*p[2],F.o[1]+p[1],F.o[2]+F.r[1]*p[0]+F.f[1]*p[2]]));
  const m=new T.MeshStandardMaterial({map:sc,roughness:.6});dispose.push(m,sc);add(g.geo(),m,{cs:true});
  return{F,h}}
 const m2i=m=>Math.round(m/ds);
 const gan=gantry(m2i(5),def.name.toUpperCase());
 // start lights hang from the gantry
 const lights=[];{const F=gan.F;for(let k=0;k<5;k++){const m=new T.Mesh(new T.SphereGeometry(.24,14,10),new T.MeshStandardMaterial({color:'#200',emissive:'#f00',emissiveIntensity:0,roughness:.4}));const x=(k-2)*.95;m.position.set(F.o[0]+F.r[0]*x+F.f[0]*.5,F.o[1]+gan.h-.55,F.o[2]+F.r[1]*x+F.f[1]*.5);root.add(m);lights.push(m);dispose.push(m.geometry,m.material);G.box(F,x-.4,x+.4,gan.h-1.0,gan.h,.1,.4,Dk)}}
 if(!bowl){
  const pitS=def.id==='bathurst'?0:1; // garages side
  // pit building: garages below, glazed suites above
  {const i0=m2i(-60),g=pitS?1:-1;for(let k=0;k<12;k++){const i=i0+m2i(k*13-40),j=mod(i,N),F=frame(i,g*(tr.B[pitS][j]+13));bx(F,0,14,-3,4.2,-6.5,6.5,W);bx(F,-.06,0,0,3.3,-5.4,5.4,Dk);bx(F,-1.5,14,4.2,4.6,-6.5,6.5,Gy);fq(GL,F,[1,4.6,6.5],[1,4.6,-6.5],[1,7.8,-6.5],[1,7.8,6.5]);bx(F,1.02,14,4.6,7.8,-6.5,6.5,W);bx(F,-2.5,14.5,7.8,8.2,-6.6,6.6,W);fq(AD,F,[-.1,3.35,6.3],[-.1,3.35,-6.3],[-.1,4.15,-6.3],[-.1,4.15,6.3],adUV((k*3)%10));bx(F,-1.45,-1.38,5.5,5.6,-6.5,6.5,St)}
   const F=frame(i0+m2i(125),g*(tr.B[pitS][mod(i0+m2i(125),N)]+16));bx(F,0,7,-3,17,-3.5,3.5,def.id==='bathurst'?lin('#d86e22'):W);fq(GL,F,[-.05,13,3.4],[-.05,13,-3.4],[-.05,16,-3.4],[-.05,16,3.4]);bx(F,-.6,7.6,17,17.4,-4.1,4.1,Dk)}
  const os=1-pitS;stand(m2i(-90),os,110,15,true);stand(m2i(45),os,84,15,true);
  // stands and hoardings at the slowest corners
  const pr=tr.profile({mu:1.35,dirtMu:1,ClA:.8,CdA:.95,m:1350,vmax:80}),cs=[];for(let i=0;i<N;i++){if(pr[i]<31&&pr[i]<=pr[mod(i-1,N)]&&pr[i]<pr[mod(i+1,N)]&&!cs.some(c=>Math.abs(c-i)*ds<200)&&i*ds>300&&i*ds<tr.len-180)cs.push(i)}
  for(const c of cs){const sd=tr.k[c]>0?0:1,mt=def.mount&&c/N>def.mount[0]&&c/N<def.mount[1];if(!mt||def.id!=='bathurst'){const i=c+m2i(35);if(tr.ext[sd][mod(i,N)]-tr.B[sd][mod(i,N)]>8)stand(i,sd,48,11,false,5)}
   // brake markers
   let b=c,v=pr[c];for(let k=0;k<m2i(260);k++){const i=mod(c-k,N);if(pr[i]>v){v=pr[i];b=c-k}else if(k>8&&pr[i]<v-.5)break}
   if((pr[mod(b,N)]-pr[c])>16)[150,100,50].forEach((m,n)=>{const i=b-0+m2i((150-m)*.8)-m2i(20),sd2=tr.k[c]>0?0:1,j=mod(i,N),F=frame(i,(sd2?1:-1)*(tr.w[j]+2.2));bx(F,.0,.9,.5,1.5,-.03,.03,[.8,.8,.8]);bx(F,.40,.5,0,.5,-.03,.03,Dk);markers.push([F,String(m)])});
   // tyre stacks on the outside of the corner
   for(let k=-3;k<=14;k++){const i=c+m2i(k*1.0),j=mod(i,N);tyres.push([wp(j,(sd?1:-1)*(tr.B[sd][j]-.45),tr.height(j,(sd?1:-1)*tr.B[sd][j])),(k&3)===0])}
   posts.push(frame(c-m2i(25),(sd?1:-1)*(tr.B[sd][mod(c-m2i(25),N)]+2.2)))}
  // bridges over the circuit
  for(const f of def.id==='bathurst'?[.175,.80]:[.30,.62]){let i=Math.round(f*N);while(!straight(i))i+=5;const j=mod(i,N),F={o:[tr.x[j],tr.y[j],tr.z[j]],r:[-tr.tz[j],tr.tx[j]],f:[-tr.tx[j],-tr.tz[j]]},a=tr.B[0][j]+1.5,b=tr.B[1][j]+1.5;G.box(F,-a-2,b+2,5.6,6.2,-1.6,1.6,St);for(const z of[-1.6,1.5])G.box(F,-a-2,b+2,6.2,7.5,z,z+.1,W);for(const x of[-a-1.2,b+.4])G.box(F,x,x+.8,-3,5.6,-1.2,1.2,Gy);
   for(const s of[1,-1]){const uv=adUV((j+s+3)%10),n=Math.floor((a+b)/9);for(let k=0;k<n;k++){const x0=-a+1+k*9,x1=x0+8.6,q=(x,y)=>[F.o[0]+F.r[0]*x+F.f[0]*1.72*s,F.o[1]+y,F.o[2]+F.r[1]*x+F.f[1]*1.72*s];s>0?AD.quad(q(x0,6.25),q(x1,6.25),q(x1,7.4),q(x0,7.4),uv):AD.quad(q(x1,6.25),q(x0,6.25),q(x0,7.4),q(x1,7.4),uv)}}}
  // campers, tents and marquees on the banks
  const cols=['#e9e6dd','#d7dce2','#2f6d8f','#c9563c','#e2c25a','#4f7a4a'].map(lin);
  for(let n=0;n<(def.id==='bathurst'?90:46);n++){const i=R()*N|0,sd=R()<.5?0:1,B=tr.B[sd][i],r=tr.reach[sd][i];if(r<B+16||!straight(i)||def.mount&&i/N>def.mount[0]&&i/N<def.mount[1])continue;const F=frame(i,(sd?1:-1)*(B+10+R()*4)),c=cols[R()*6|0],a=1.2+R()*1.3;if(R()<.5){bx(F,0,2.2,.4,2.7,-a*2,a*2,c);bx(F,-.02,2.22,1.5,2.1,-a*1.6,a*1.4,Dk);bx(F,.1,2.1,0,.4,-a*1.6,a*1.6,Dk)}else{const h=2.6;bx(F,0,3,0,h*.75,-1.5,1.5,c);fq(G,F,[-.3,h*.7,1.8],[-.3,h*.7,-1.8],[1.5,h*1.35,-1.8],[1.5,h*1.35,1.8],undefined,c);fq(G,F,[1.5,h*1.35,1.8],[1.5,h*1.35,-1.8],[3.3,h*.7,-1.8],[3.3,h*.7,1.8],undefined,c)}}
 }
 if(bowl){
  // the bowl: two raked tiers around the infield, light towers and a big screen
  const cx=(mnx+mxx)/2,cz=(mnz+mxz)/2,hx=(mxx-mnx)/2+17,hz=(mxz-mnz)/2+17,r=46,pts=[];const seg=(x,z,nx,nz)=>pts.push([x,z,nx,nz]);
  const line=(x0,z0,x1,z1,nx,nz)=>{const n=Math.round(Math.hypot(x1-x0,z1-z0)/9);for(let i=0;i<n;i++)seg(lerp(x0,x1,i/n),lerp(z0,z1,i/n),nx,nz)};const arc=(x,z,a0)=>{for(let i=0;i<9;i++){const a=a0+i/9*Math.PI/2;seg(x+Math.cos(a)*r,z+Math.sin(a)*r,Math.cos(a),Math.sin(a))}};
  line(cx+hx,cz-hz+r,cx+hx,cz+hz-r,1,0);arc(cx+hx-r,cz+hz-r,0);line(cx+hx-r,cz+hz,cx-hx+r,cz+hz,0,1);arc(cx-hx+r,cz+hz-r,Math.PI/2);line(cx-hx,cz+hz-r,cx-hx,cz-hz+r,-1,0);arc(cx-hx+r,cz-hz+r,Math.PI);line(cx-hx+r,cz-hz,cx+hx-r,cz-hz,0,-1);arc(cx+hx-r,cz-hz+r,Math.PI*1.5);
  const prof=[[0,0,2.2],[0,2.2,0],[17,12.5,1],[17.2,14.6,2],[17.2,17.5,3],[16,17.5,0],[16,18.4,0],[36,33.5,1],[38,33.5,0],[38,37,2],[38,-1,2]];let u=0;
  for(let i=0;i<pts.length;i++){const a=pts[i],b=pts[(i+1)%pts.length],L=Math.hypot(b[0]-a[0],b[1]-a[1]);for(let k=0;k<prof.length-1;k++){const p=prof[k],n=prof[k+1],P=(q,o,y)=>[q[0]+q[2]*o,y,q[1]+q[3]*o];const t=n[2],A=P(a,p[0],p[1]),B=P(b,p[0],p[1]),C=P(b,n[0],n[1]),D=P(a,n[0],n[1]);const uv=[u,0,u+L/11,Math.hypot(n[0]-p[0],n[1]-p[1])/6.2];
    if(t===1)CR.quad(A,B,C,D,uv);else if(t===3)AD.quad(A,B,C,D,adUV((i*3)%10));else G.quad(A,B,C,D,undefined,k===0?lin('#30343b'):t===2?lin('#9aa0a6'):lin('#6d7278'))}
   u+=L/11;
   // roof ring
   const P=(q,o,y)=>[q[0]+q[2]*o,y,q[1]+q[3]*o];G.quad(P(a,20,46),P(b,20,46),P(b,40,42),P(a,40,42),undefined,lin('#c9ccd0'));G.quad(P(b,20,45.6),P(a,20,45.6),P(a,40,41.6),P(b,40,41.6),undefined,lin('#6b7077'));G.quad(P(b,20,45.6),P(a,20,45.6),P(a,20,46.6),P(b,20,46.6),undefined,lin('#e6e6e6'));if(i%2===0){const F={o:[a[0]+a[2]*38,0,a[1]+a[3]*38],r:[a[2],a[3]],f:[a[3],-a[2]]};G.box(F,0,.8,-1,43,-.4,.4,lin('#c9ccd0'))}}
  // light rigs under the roof edge
  const lm=new T.MeshBasicMaterial({color:new T.Color(6,5.8,5.2),toneMapped:true}),LG=new Geo();for(let i=0;i<pts.length;i+=3){const a=pts[i],F={o:[a[0]+a[2]*20,44.3,a[1]+a[3]*20],r:[a[2],a[3]],f:[a[3],-a[2]]};LG.box(F,0,.3,0,1.1,-2.2,2.2)}add(LG.geo(),lm,{rs:false});dispose.push(lm);
  // tyre markers around the inside of every bend
  for(let i=0;i<N;i+=2){const k=tr.k[i];if(Math.abs(k)<.018)continue;const g=k>0?1:-1,d=g*(tr.w[i]+.75);tyres.push([wp(i,d,tr.height(i,d)),i%4===0,1])}
 }
 onP(.93);
 const cm=new T.MeshStandardMaterial({map:crowdTex(),roughness:1}),gl=new T.MeshPhysicalMaterial({color:'#1a232c',roughness:.08,metalness:.6});dispose.push(cm,gl);
 // tyre stacks
 if(tyres.length){const tg=new T.CylinderGeometry(.33,.33,1,14),im=new T.InstancedMesh(tg,new T.MeshStandardMaterial({roughness:.9}),tyres.length*(bowl?2:3)),M=new T.Matrix4(),c=new T.Color();let n=0;for(const[p,red,lo]of tyres)for(let k=0;k<(bowl?2:3);k++){M.makeScale(1,.27,1);M.setPosition(p[0],p[1]+.15+k*.29,p[2]);im.setMatrixAt(n,M);im.setColorAt(n,c.set(red?(k&1?'#ddd':'#b3221c'):'#26282b'));n++}im.castShadow=im.receiveShadow=true;im.frustumCulled=false;root.add(im);dispose.push(tg,im.material,im)}
 // braking boards: 150, 100, 50
 if(markers.length){const mt=ctex(canvas(384,128,(g)=>{g.fillStyle='#fff';g.fillRect(0,0,384,128);g.fillStyle='#111';g.font='800 84px "Saira Condensed","Arial Narrow",Arial';g.textAlign='center';g.textBaseline='middle';['150','100','50'].forEach((t,i)=>{g.fillText(t,64+i*128,68);g.strokeStyle='#c4161c';g.lineWidth=8;g.strokeRect(i*128+6,6,116,116)})})),mm=new T.MeshStandardMaterial({map:mt,roughness:.6}),mg=new Geo();dispose.push(mt,mm);for(const[F,t]of markers){const u=['150','100','50'].indexOf(t)/3,q=(x,y)=>[F.o[0]+F.r[0]*x-F.f[0]*.05,F.o[1]+y,F.o[2]+F.r[1]*x-F.f[1]*.05];const s=F.r[0]*F.f[1]-F.r[1]*F.f[0];s<0?mg.quad(q(0,.5),q(.9,.5),q(.9,1.5),q(0,1.5),[u,0,u+.333,1]):mg.quad(q(.9,.5),q(0,.5),q(0,1.5),q(.9,1.5),[u,0,u+.333,1])}add(mg.geo(),mm)}
 // marshal posts
 for(const F of posts){bx(F,0,2.2,-1,1.1,-1.3,1.3,Gy);for(const z of[-1.25,1.15])for(const x of[0,2.1])bx(F,x,x+.1,1.1,3,z,z+.1,St);bx(F,-.3,2.5,3,3.15,-1.6,1.6,lin('#d6541f'));bx(F,.8,1.3,1.1,2.6,-.25,.25,lin('#e8751a'));bx(F,.9,1.2,2.6,2.9,-.14,.14,lin('#caa07c'))}
 if(!G.empty)add(G.geo(),pm,{cs:true});if(!CR.empty)add(CR.geo(),cm);if(!GL.empty)add(GL.geo(),gl);if(!AD.empty)add(AD.geo(),hm);
 return{root,lights,groundY,dispose(){scene.remove(root);dispose.forEach(d=>d.dispose())}}
}
