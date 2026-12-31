import * as T from '../lib/three.module.min.js';
import {clamp,lerp,mod,sstep,fmt,canvas} from './util.js';
import {TRACKS,Track} from './track.js';
import {CARS,makeCar,teamColor,loadCars} from './cars.js';
import {Car,autopilot} from './physics.js';
import {Rival} from './ai.js';
import {makeSky,buildWorld,tex} from './world.js';
import {Input} from './input.js';
import {Sound} from './audio.js';
import {Fx} from './fx.js';

const $=i=>document.getElementById(i),stage=$('stage'),show=(id,v)=>{$(id).hidden=!v};
const store={get(k,d){try{const v=localStorage.getItem('ftr.'+k);return v===null?d:JSON.parse(v)}catch{return d}},set(k,v){try{localStorage.setItem('ftr.'+k,JSON.stringify(v))}catch{}}};
const S=Object.assign({car:1,team:0,track:0,mode:'race',steer:'tilt',sens:'mid',level:'club',laps:'std',steerHelp:true,brakeHelp:true,line:true,sound:true,cam:0,gfx:'auto'},store.get('set',{}));
const save=()=>store.set('set',S);
const inp=new Input(),snd=new Sound();snd.on=S.sound;

// ---------- renderer and layout ----------
const R=new T.WebGLRenderer({canvas:$('gl'),antialias:true,powerPreference:'high-performance'});R.toneMapping=T.ACESFilmicToneMapping;R.toneMappingExposure=1.02;R.shadowMap.enabled=true;R.shadowMap.type=T.PCFSoftShadowMap;
const cam=new T.PerspectiveCamera(60,2,.25,9000);let W=800,H=400,q=1,dprMax=2;
function layout(){const w=innerWidth,h=innerHeight,rot=h>w;W=rot?h:w;H=rot?w:h;stage.style.width=W+'px';stage.style.height=H+'px';stage.style.transform=rot?`translate(${w}px,0) rotate(90deg)`:'none';stage.classList.toggle('rot',rot);stage.classList.toggle('sm',W<780);stage.classList.toggle('xs',W<640);stage.classList.toggle('low',H<310);inp.rotated=rot;cam.aspect=W/H;cam.updateProjectionMatrix();setQ()}
function setQ(){const m=S.gfx==='high'?2.5:S.gfx==='low'?1.1:2;R.setPixelRatio(Math.min(devicePixelRatio||1,m)*q);R.setSize(W,H,false)}
addEventListener('resize',layout);addEventListener('orientationchange',()=>setTimeout(layout,250));if(navigator.standalone)for(const t of[300,1200])setTimeout(layout,t);
let toastT;const toast=(t,ms=4200)=>{$('toast').textContent=t;show('toast',true);clearTimeout(toastT);toastT=setTimeout(()=>show('toast',false),ms)};
document.addEventListener('contextmenu',e=>e.preventDefault());for(const n of['gesturestart','dblclick'])document.addEventListener(n,e=>e.preventDefault());

$('gl').addEventListener('webglcontextlost',e=>{e.preventDefault();$('lt').textContent='The graphics were reset. Reloading.';show('load',true);setTimeout(()=>location.reload(),600)});

// ---------- menu ----------
let DATA,scene,G=null,menu=null,state='load';
const outline=(d)=>{const n=d.x.length,xs=d.x,zs=d.z,a=Math.min(...xs),b=Math.max(...xs),c=Math.min(...zs),e=Math.max(...zs),k=Math.min(46/(b-a),54/(e-c));let p='';for(let i=0;i<n;i+=Math.ceil(n/110))p+=(p?'L':'M')+((xs[i]-(a+b)/2)*k+27).toFixed(1)+' '+((zs[i]-(c+e)/2)*k+31).toFixed(1);return`<svg viewBox="0 0 54 62" aria-hidden="true"><path d="${p}Z"/></svg>`};
const bestKey=()=>TRACKS[S.track].id+'.'+CARS[S.car].id;
function menuUI(){const c=CARS[S.car],t=TRACKS[S.track],b=store.get('best.'+bestKey(),null);$('cn').textContent=c.name;$('ct').textContent=c.tag;$('tn').textContent=t.name;$('td').textContent=`${t.place}, ${t.km}. ${t.note} `;document.querySelector('.info').dataset.km=b?t.km+', best '+fmt(b.t):t.km+(t.kind==='dirt'?' of dirt':'');if(b){const e=document.createElement('b');e.textContent='Your best '+fmt(b.t);$('td').append(e)}
 const k=teamColor(c.id,S.team);$('sw').style.background=`linear-gradient(90deg,${k[0]} 0 50%,${k[1]} 50% 80%,${k[2]} 80%)`;document.querySelectorAll('#tl button').forEach((e,i)=>e.setAttribute('aria-pressed',i===S.track));document.querySelectorAll('#mode button').forEach(e=>e.setAttribute('aria-pressed',e.dataset.v===S.mode));save()}
function buildMenuDom(){$('tl').innerHTML=TRACKS.map(t=>`<button data-i>${outline(DATA[t.id])}<span>${t.name}</span></button>`).join('');document.querySelectorAll('#tl button').forEach((e,i)=>e.onclick=()=>pickTrack(i));document.querySelectorAll('#mode button').forEach(e=>e.onclick=()=>{S.mode=e.dataset.v;menuUI()})}
const isBowl=i=>TRACKS[i].id==='stadium',TRUCK=CARS.findIndex(c=>c.id==='truck');
function pickTrack(i){S.track=i;if(isBowl(i)&&S.car!==TRUCK){S.car=TRUCK;toast('The stadium course is for the trucks, so you get one.',2600)}menuUI();menuScene()}
function pickCar(d){S.car=mod(S.car+d,CARS.length);if(S.car!==TRUCK&&isBowl(S.track))S.track=0;menuUI();menuScene()}
$('cp').onclick=()=>pickCar(-1);$('cx').onclick=()=>pickCar(1);$('cc').onclick=()=>{S.team=mod(S.team+1,8);menuUI();menuScene()};
let menuTok=0;
async function menuScene(){const tok=++menuTok,def=TRACKS[S.track],c=CARS[S.car];if(!menu||menu.track!==def.id){const sc=new T.Scene(),sky=await makeSky(R,sc,def);if(tok!==menuTok&&menu){sky.dispose();return menuScene()}
  if(menu)menu.sky.dispose();const a=await tex(def.kind==='dirt'?'dirt.webp':'asphalt.webp');const mt=a.clone();mt.repeat.set(26,26);mt.needsUpdate=true;const g=new T.Mesh(new T.CircleGeometry(70,48),new T.MeshStandardMaterial({map:mt,color:def.kind==='dirt'?'#e0b890':new T.Color(5.2,5.2,5.3),roughness:.92}));g.rotation.x=-Math.PI/2;g.receiveShadow=true;sc.add(g);sc.fog.density=.011;
  shadow(sky.sun,5.5,1024,40);sky.sun.position.copy(sky.dir).multiplyScalar(20);menu={track:def.id,sc,sky,car:menu&&menu.car,key:menu&&menu.key};if(menu.car)sc.add(menu.car.group)}
 const key=c.id+S.team;if(menu.key!==key){if(menu.car){menu.car.group.parent&&menu.car.group.parent.remove(menu.car.group);menu.car.dispose()}menu.car=makeCar(c,S.team);menu.key=key;menu.sc.add(menu.car.group)}}
function shadow(sun,r,sz,far=420){const s=sun.shadow;s.mapSize.set(sz,sz);Object.assign(s.camera,{left:-r,right:r,top:r,bottom:-r,near:1,far});s.camera.updateProjectionMatrix();s.bias=-.0006;s.normalBias=r>20?.07:.02;s.radius=2.2}

// ---------- settings ----------
const SET=[['steer','Steering',[['tilt','Tilt'],['touch','Touch']]],['sens','Steering sensitivity',[['low','Low'],['mid','Medium'],['high','High']]],['level','Rivals',[['rookie','Rookie'],['club','Club'],['pro','Pro']]],['laps','Race length',[['short','Short'],['std','Normal'],['long','Long']]],['steerHelp','Steering and stability help','Catches slides, keeps you straight'],['brakeHelp','Anti-lock and traction control','Stops wheels locking or spinning'],['line','Racing line guide','Turns red where you should brake'],['sound','Sound',null],['gfx','Graphics',[['auto','Auto'],['low','Low'],['high','High']]]];
function setUI(){const g=$('setg');g.textContent='';for(const[k,l,o]of SET){const r=document.createElement('div');r.className='row';const t=document.createElement('span');t.textContent=l;const seg=document.createElement('div');seg.className='seg';const opts=Array.isArray(o)?o:[[true,'On'],[false,'Off']];if(typeof o==='string'){const s=document.createElement('small');s.textContent=o;t.append(s)}for(const[v,n]of opts){const b=document.createElement('button');b.textContent=n;b.setAttribute('aria-pressed',S[k]===v);b.onclick=async()=>{S[k]=v;save();applySet();setUI();if(k==='steer'&&v==='tilt'&&!inp.haveTilt)tiltMsg(await inp.askTilt())};seg.append(b)}r.append(t,seg);g.append(r)}
 const c=document.createElement('p');c.className='cr';c.textContent='Circuits are inspired by real ones; all names, teams and adverts are made up. Track shapes: f1-circuits (Tomislav Bacinger, MIT), TUM racetrack-database (LGPL-3.0) and © OpenStreetMap contributors (ODbL). Hills: Copernicus DEM. Skies and textures: Poly Haven and ambientCG (CC0). Trees and dirt: EZ-Tree (MIT). Car bodies are changed versions of open models: V8, LS2 by Neubi and W-E-C from Speed Dreams (CC0); F1, MP1 by Vicente Marti from Speed Dreams (Free Art License); tourer, 80s coupe by fudje from VDrift (GPL-3.0); truck, by aleksandr.yatsenco via Stunt Rally (CC BY 4.0). 3D engine: three.js (MIT).';g.append(c)}
function applySet(){inp.range={low:38,mid:30,high:22}[S.sens];inp.travel={low:115,mid:95,high:72}[S.sens];snd.on=S.sound;snd.master(state==='race'?1:0);if(G){Object.assign(G.me.as,{abs:S.brakeHelp,tc:S.brakeHelp,steer:S.steerHelp,stab:S.steerHelp});G.fx.lk.visible=S.line}stage.classList.toggle('touch',steerMode()==='touch');show('pad',steerMode()==='touch');zones();chip();setQ()}
let setFrom='menu';const openSet=f=>{setFrom=f;setUI();show('set',true)};$('bset').onclick=()=>openSet('menu');$('bset2').onclick=()=>openSet('pause');$('bsx').onclick=()=>{show('set',false)};
let forceTouch=false;const steerMode=()=>S.steer==='tilt'&&!forceTouch&&inp.haveTilt?'tilt':'touch';
const OWN=!window.claude&&!/claude/.test(location.hostname),LINK=OWN?location.href.split('#')[0]:'';// OWN: running on its own web page
const WHY={app:['Tilt steering is off','Tilt does not work inside the Claude app. It works when the game is open in Safari (or Chrome on Android).',['Tap Copy link below.','Open Safari and paste the link into the address bar. Tapping the link brings you back to the app.','If it offers Sign in or Open app, choose Sign in. Then tap Drive and Allow.']],
 page:['Tilt steering is off','Motion access was turned down for this game.',['Open the menu at the top of the page and find Permissions.','Allow motion, then tap Try again.']],
 denied:['Tilt steering is off','The browser was told not to share motion.',['Close this tab completely.','Open the game again and tap Drive.','Tap Allow when asked about motion.']],
 silent:['Tilt steering is off','The game asked for motion but none arrived.',['If you are in the Claude app, copy the link and paste it into Safari.','If you are already in Safari, close this tab, open the game again and tap Allow.']],
 full:['Play full screen','Add the game to your Home Screen and it opens without the Safari bars.',['Tap the Share button in Safari. It may be behind the three dots.','Choose Add to Home Screen. If you see Open as Web App, keep it on.','Open Full Tilt from your Home Screen, then tap Drive and Allow.']],
 none:['Tilt steering is off','This device is not sending any motion, so there is nothing to steer with.',['Open the game on a phone to steer by tilting.']]};
let tiltTold=false,tiltThen=null;
const BARS=OWN&&matchMedia('(pointer:coarse)').matches&&!navigator.standalone&&!matchMedia('(display-mode:standalone),(display-mode:fullscreen)').matches;
function tiltSheet(then,full){if(!full)tiltTold=true;tiltThen=then||null;const w=full?WHY.full:OWN&&inp.why!=='none'?WHY.denied:WHY[inp.why]||WHY.app;$('otry').hidden=!!full;$('oh').textContent=w[0];$('ow').textContent=w[1];const l=$('ol');l.textContent='';for(const x of w[2]){const i=document.createElement('li');i.textContent=x;l.append(i)}const c=!full&&w!==WHY.none&&w!==WHY.page;$('ou').hidden=$('ocopy').hidden=!c;$('ou').textContent=LINK;$('ocopy').textContent='Copy link';$('ogo').textContent=full?'Done':then?'Drive with touch':'Keep touch steering';show('off',true)}
$('ocopy').onclick=async()=>{let ok=false;try{await navigator.clipboard.writeText(LINK);ok=true}catch{const t=document.createElement('textarea');t.value=LINK;t.style.cssText='position:fixed;opacity:0;user-select:text;-webkit-user-select:text';document.body.append(t);t.focus();t.setSelectionRange(0,999);try{ok=document.execCommand('copy')}catch{}t.remove()}$('ocopy').textContent=ok?'Link copied':'Press and hold the link to copy'};
$('ogo').onclick=()=>{show('off',false);const f=tiltThen;tiltThen=null;if(f)f()};
$('otry').onclick=async()=>{const a=await inp.askTilt();if(a==='ok'){show('off',false);forceTouch=false;applySet();toast('Tilt steering is on.');const f=tiltThen;tiltThen=null;if(f)f()}else if(a==='again')toast('Tap Try again once more.');else tiltSheet(tiltThen)};
function chip(){const off=S.steer==='tilt'&&steerMode()==='touch';$('tchip').hidden=!off;$('mchip').hidden=!(off&&(tiltTold||inp.permState==='unavailable'))}
$('fchip').hidden=!BARS;$('fchip').onclick=()=>tiltSheet(null,true);
$('tchip').onclick=()=>{if(state==='race')$('bpause').onclick();tiltSheet()};$('mchip').onclick=()=>{inp.why=inp.why||'app';tiltSheet()};
function tiltMsg(a){if(a==='ok'){forceTouch=false;applySet();return}if(a==='again'){toast('Tap once more to allow motion access.');return}forceTouch=true;applySet();tiltSheet()}

// ---------- controls ----------
function zones(){const t=steerMode()==='touch',l=$('zl').style,r=$('zr').style;const top='62px';for(const z of[l,r]){z.top=top;z.bottom='0'}l.left='0';r.right='0';l.width=t?'50%':'50%';r.width='50%'}
const local=e=>stage.classList.contains('rot')?[e.clientY,innerWidth-e.clientX]:[e.clientX,e.clientY];
{const L=$('zl'),Q=$('zr'),act=new Map();const upd=()=>{let g=false,b=false,dr=null;for(const a of act.values()){if(a.k==='g')g=true;else if(a.k==='b')b=true;else dr=a}inp.gasT=g;inp.brkT=b;inp.drag=dr?clamp((dr.x-dr.x0)/inp.travel,-1,1):0};
 const down=(e,side)=>{e.preventDefault();try{e.target.setPointerCapture(e.pointerId)}catch{}const[x]=local(e),t=steerMode()==='touch';let k;if(t)k=side==='l'?'s':x>W-96-parseFloat(getComputedStyle($('pg')).right||0)+10?'g':'b';else k=side==='l'?'b':'g';act.set(e.pointerId,{k,x,x0:x});upd()};
 L.addEventListener('pointerdown',e=>down(e,'l'));Q.addEventListener('pointerdown',e=>down(e,'r'));for(const z of[L,Q]){z.addEventListener('pointermove',e=>{const a=act.get(e.pointerId);if(!a)return;a.x=local(e)[0];if(a.k!=='s'&&steerMode()==='touch')a.k=a.x>W-96-parseFloat(getComputedStyle($('pg')).right||0)+10?'g':'b';upd()});for(const n of['pointerup','pointercancel','lostpointercapture'])z.addEventListener(n,e=>{act.delete(e.pointerId);upd()})}
 for(const n of['touchstart','touchmove'])$('hud').addEventListener(n,e=>{if(!e.target.closest('button'))e.preventDefault()},{passive:false})}

// ---------- start a session ----------
const wait=ms=>new Promise(r=>setTimeout(r,ms)),bar=v=>{$('lb').style.width=v*100+'%'};
let starting=false;
$('bgo').onclick=async()=>{if(starting)return;starting=true;try{snd.start();if(S.steer==='tilt'){const a=await inp.askTilt();if(a==='again'){tiltMsg(a);return}forceTouch=a!=='ok';if(a!=='ok'&&!tiltTold){applySet();await new Promise(r=>tiltSheet(r))}}try{if(document.documentElement.requestFullscreen&&matchMedia('(pointer:coarse)').matches)document.documentElement.requestFullscreen().catch(()=>{})}catch{}await begin()}finally{starting=false}};
async function begin(){const def=TRACKS[S.track],spec=CARS[S.car];state='load';$('lh').textContent=def.name;$('lt').textContent=S.mode==='race'?'Lining up the grid':'Clearing the circuit';bar(.05);show('load',true);show('menu',false);await wait(40);
 endGame();const tr=new Track(def,DATA[def.id]);scene=new T.Scene();const sky=await makeSky(R,scene,def);bar(.15);const low=S.gfx==='low';shadow(sky.sun,low?34:46,low?1024:2048);
 const world=await buildWorld(R,scene,tr,{low},v=>bar(.15+v*.55));const prof=tr.profile(spec,.985),fx=new Fx(scene,tr,prof);
 const as={abs:S.brakeHelp,tc:S.brakeHelp,steer:S.steerHelp,stab:S.steerHelp};const me=new Car(spec,tr,as),mesh=makeCar(spec,S.team);scene.add(mesh.group);bar(.78);await wait(0);
 const race=S.mode==='race',rivals=[];if(race){const base={rookie:.70,club:.80,pro:.92}[S.level];for(let i=0,k=0;i<7;i++,k++){if(k===S.team)k++;const r=new Rival(spec,tr,prof,base+(6-i)*.0085,i+1);r.mesh=makeCar(spec,k%8,{lod:1});r.team=k%8;scene.add(r.mesh.group);rivals.push(r);if(i%2)await wait(0);bar(.78+i*.025)}}
 const laps=race?Math.max(1,Math.round(def.laps*{short:.5,std:1,long:2.5}[S.laps])):Infinity;
 let ghost=null;const best=store.get('best.'+tr.def.id+'.'+spec.id,null);if(!race&&best&&best.g){ghost={d:best.g,t:best.t,mesh:makeCar(spec,0,{lod:1,ghost:true})};ghost.mesh.group.visible=false;scene.add(ghost.mesh.group)}
 G={tr,def,spec,sky,world,prof,fx,me,mesh,rivals,race,laps,ghost,best:best?best.t:Infinity,sec:best?best.s:null,lap:0,t:0,lapT:0,go:false,cd:0,prog:0,lastF:0,rec:[],times:[],secs:[],fin:null,snd:snd.engine(spec.snd),vo:[],camY:me.yaw,camP:null,shake:0,wrong:0,stuck:0,acc:0};
 if(race)for(let i=0;i<2;i++)G.vo.push(snd.engine(spec.snd));
 fx.lk.visible=S.line;grid();mapInit();forceTouch=forceTouch&&!inp.haveTilt;
 $('rev').innerHTML='<i></i>'.repeat(12);applySet();
 R.compile(scene,cam);bar(1);camera(1,true);R.render(scene,cam);await wait(60);show('load',false);show('hud',true);state='race';snd.master(1);say(race?`${def.name}<small>${laps} lap${laps>1?'s':''}, you start last of 8</small>`:`${def.name}<small>Set your best lap</small>`,2);
 setTimeout(()=>{if(steerMode()==='tilt')toast('Hold the phone level like a steering wheel. Right side goes, left side brakes.',4200)},300);perf={n:0,t:0,cool:3}}
function grid(){const{tr,me,rivals,race}=G,slot=n=>{const m=-(4+4*n)-G.spec.len/2-.15,d=(n%2?-1:1)*(tr.dirt?2.6:2.4);return[mod(m/tr.ds,tr.N),d]};
 if(race){rivals.forEach((r,i)=>{const[f,d]=slot(i);r.place(f,d);r.laps=-1;r.done=0});const[f,d]=slot(7);me.reset(f,d,0);G.lap=-1;G.cd=5.2;G.go=false}else{const f=mod(-(tr.dirt?60:150)/tr.ds,tr.N);me.reset(f,tr.at(tr.line,f),Math.min(tr.at(G.prof,f)*.7,30));G.lap=-1;G.cd=0;G.go=true}
 G.lastF=me.cl.i;G.t=0;G.lapT=0;G.rec=[];G.secs=[];G.times=[];G.fin=null;G.camP=null;G.camY=me.yaw;G.li=-1;G.world.lights.forEach(l=>l.material.emissiveIntensity=0)}
function endGame(){if(!G)return;G.snd&&G.snd.stop();G.vo.forEach(v=>v&&v.stop());G.fx.dispose();G.world.dispose();G.sky.dispose();G.mesh.dispose();G.rivals.forEach(r=>r.mesh.dispose());G.ghost&&G.ghost.mesh.dispose();G=null;scene=null;R.renderLists.dispose()}
let sayT;function say(h,s=1.6){$('msg').innerHTML=h;clearTimeout(sayT);sayT=setTimeout(()=>{$('msg').innerHTML=''},s*1000)}
$('bpause').onclick=()=>{if(state!=='race')return;state='pause';snd.master(0);$('phelp').textContent=steerMode()==='tilt'?'Tilt to steer. Press anywhere on the right half to accelerate and anywhere on the left half to brake. Hold the brake when stopped to reverse.':'Slide your left thumb sideways to steer. Go and Brake are under your right thumb. Hold the brake when stopped to reverse.';show('bzero',steerMode()==='tilt');show('pause',true)};
const resume=()=>{show('pause',false);state='race';snd.start();snd.master(1);last=0};$('bres').onclick=resume;$('bre').onclick=()=>{grid();resume()};$('bzero').onclick=()=>{inp.zero=clamp(inp.tilt,-35,35);resume()};
const toMenu=()=>{for(const i of['pause','res','hud'])show(i,false);snd.master(0);endGame();state='menu';show('menu',true);menuUI();menuScene()};$('bquit').onclick=toMenu;$('bmenu').onclick=toMenu;$('bag').onclick=()=>{show('res',false);show('hud',true);grid();state='race';snd.start();snd.master(1)};
$('bcam').onclick=()=>{S.cam=mod(S.cam+1,3);save();if(G)G.camP=null};
document.addEventListener('visibilitychange',()=>{if(document.hidden&&state==='race'&&!(G&&G.fin))$('bpause').click()});

// ---------- one simulation frame ----------
const pt={i:0,d:0};
function sim(dt){const g=G,{tr,me,rivals}=g,N=tr.N;
 if(!g.go){const p=g.cd;g.cd-=dt;const L=g.world.lights,n=Math.floor(clamp(5-g.cd*1.15+.9,0,5));if(n!==g.li&&g.cd>0){g.li=n;L.forEach((l,i)=>l.material.emissiveIntensity=i<n?7:0);if(n>0)snd.beep(520,.12)}if(g.cd<=0){g.go=true;if(steerMode()==='tilt'&&!g.zd){g.zd=true;if(Math.abs(inp.tilt)<14)inp.zero=inp.tilt}L.forEach(l=>l.material.emissiveIntensity=0);snd.beep(1040,.4,.28);say('Go!',1.1)}}
 inp.read(steerMode(),me.inp);if(g.fin)autopilot(me,g.prof,.6);const gas0=me.inp.gas;if(!g.go){me.inp.brake=0;me.inp.gas=0}
 // slipstream
 me.draft=1;const all=g.all||(g.all=[]);all.length=0;const mine=g.mine||(g.mine={});Object.assign(mine,{f:me.cl.i,d:me.cl.d,v:me.u,len:me.p.len});all.push(mine,...rivals);
 for(const r of rivals){let d=(r.f-me.cl.i);if(d>N/2)d-=N;if(d<-N/2)d+=N;d*=tr.ds;if(d>4&&d<38&&Math.abs(r.d-me.cl.d)<1.6)me.draft=Math.min(me.draft,lerp(.66,1,(d-4)/34))}
 if(g.go)me.step(dt);else{const h=me.inp;me.x0=me.x;me.step(dt);me.vx*=.8;me.vz*=.8;me.rpm+=((gas0?me.p.rpm*(.62+.08*Math.sin(performance.now()*.02)):me.p.idle)-me.rpm)*.25}
 for(const r of rivals){const f0=r.f;r.step(dt,all,g.go);let d=r.f-f0;if(d<-N/2){r.laps++;if(g.race&&r.laps>=g.laps&&!r.done){r.done=g.t}}else if(d>N/2)r.laps--}
 for(const r of rivals)bump(me,r);
 // lap counting
 const f=me.cl.i;let df=f-g.lastF;if(df<-N/2){g.lap++;cross()}else if(df>N/2)g.lap--;g.lastF=f;if(g.go){g.t+=dt;if(g.lap>=0)g.lapT+=dt}
 // ghost recording and sector splits
 if(g.lap>=0&&g.lapT*10>=g.rec.length/4)g.rec.push(+me.x.toFixed(1),+(me.y-me.p.cg).toFixed(2),+me.z.toFixed(1),+me.yaw.toFixed(2));
 const sc=Math.floor(f/N*24);if(g.lap>=0&&sc>g.secs.length-0&&sc===g.secs.length+1)g.secs.push(g.lapT);
 // wrong way and stuck
 const dir=Math.sin(me.yaw)*tr.at(tr.tx,f)+Math.cos(me.yaw)*tr.at(tr.tz,f);g.wrong=dir<-.3&&me.u>3?g.wrong+dt:0;if(g.wrong>1.2&&!g.fin){say('Wrong way',.6)}
 g.stuck=(g.go&&Math.abs(me.u)<1.5&&(me.inp.gas>0||g.fin)&&!me.rev)||(dir<-.2&&Math.abs(me.u)<4&&g.go)?g.stuck+dt:0;if(g.stuck>2.6||!isFinite(me.x)||g.wrong>5){g.stuck=0;g.wrong=0;const F=isFinite(f)?f:0;const v=me.vx,l=g.lap;me.reset(F,tr.at(tr.line,F),4);g.lastF=F;g.camP=null;say('Back on track',1)}
 if(me.hit>1.2){snd.hit(me.hit);g.shake=Math.min(.6,g.shake+me.hit*.04);const hx=me.x,hz=me.z;for(let i=0;i<Math.min(9,me.hit*1.5);i++)g.fx.puff(hx+(Math.random()-.5)*2.4,me.y+.1,hz+(Math.random()-.5)*2.4,me.vx*.5+(Math.random()-.5)*6,1+Math.random()*3,me.vz*.5+(Math.random()-.5)*6,.10,0,.5,1,[1,.62,.2],1)}}
function cross(){const g=G;if(g.lap===0){g.lapT=0;g.rec=[];g.secs=[];return}if(g.lap<1)return;const t=g.lapT;g.times.push(t);const nb=t<g.best;if(nb&&g.secs.length>=22&&!g.fin){g.best=t;g.sec=g.secs.slice();const rec=g.rec.slice();store.set('best.'+g.def.id+'.'+g.spec.id,{t,s:g.sec,g:rec});if(!g.race){if(!g.ghost){g.ghost={mesh:makeCar(g.spec,0,{lod:1,ghost:true})};scene.add(g.ghost.mesh.group)}g.ghost.d=rec;g.ghost.t=t}}
 if(!g.fin)say(`${fmt(t)}<small>${nb?'Your best lap':'Best '+fmt(g.best)}</small>`,2.6);g.lapT=0;g.rec=[];g.secs=[];if(nb&&!g.fin)snd.beep(880,.1),setTimeout(()=>snd.beep(1320,.2),130);
 if(g.race&&g.lap>=g.laps&&!g.fin){g.fin={t:g.t,p:place()};say(g.fin.p===1?'You win!':`P${g.fin.p}<small>Chequered flag</small>`,3);setTimeout(()=>{if(G===g&&state==='race')results()},3600)}}
const progress=(l,f)=>l*G.tr.N+f;
const place=()=>{const g=G,m=progress(g.lap,g.me.cl.i);return 1+g.rivals.filter(r=>r.done||progress(r.laps,r.f)>m).length};
function results(){const g=G;state='results';snd.master(0);const N=g.tr.N,rows=g.rivals.map(r=>{const left=g.laps*N-progress(r.laps,r.f);return{n:'Rival '+[8,17,55,23,97,3,31,64][r.team],t:r.done||g.t+Math.max(0,left)*g.tr.ds/45,c:r.team}});rows.push({n:'You',t:g.fin.t,me:1});rows.sort((a,b)=>a.t-b.t);
 $('rh').textContent=g.fin.p===1?'You won':'You finished '+['','1st','2nd','3rd','4th','5th','6th','7th','8th'][g.fin.p];$('rs').textContent='Best lap '+fmt(Math.min(...g.times));const tb=document.createElement('table');rows.forEach((r,i)=>{const e=tb.insertRow();if(r.me)e.className='me';for(const v of[i+1,r.n,i?'+'+(r.t-rows[0].t).toFixed(3):fmt(r.t)])e.insertCell().textContent=v});$('rt').replaceChildren(tb);show('hud',false);show('res',true)}

// car-to-car contact: three circles per car
function bump(me,r){const dx=r.x-me.x,dz=r.z-me.z;if(dx*dx+dz*dz>40||Math.abs(r.y-(me.y-me.p.cg))>1.3)return;const p=me.p,rad=p.wid*.47,L=p.len/2-rad,s1=Math.sin(me.yaw),c1=Math.cos(me.yaw),s2=Math.sin(r.yaw),c2=Math.cos(r.yaw);let bd=0,bn=null;
 for(const a of[-L,0,L])for(const b of[-L,0,L]){const ax=me.x+s1*a,az=me.z+c1*a,bx=r.x+s2*b,bz=r.z+c2*b,ex=bx-ax,ez=bz-az,d=Math.hypot(ex,ez)||.01,pen=2*rad-d;if(pen>bd){bd=pen;bn=[ex/d,ez/d,ax+ex/2-me.x,az+ez/2-me.z]}}if(!bn)return;
 const[nx,nz,rx,rz]=bn,tr=G.tr,tx=r.o.tx,tz=r.o.tz,rvx=tx*r.v-tz*r.dv,rvz=tz*r.v+tx*r.dv;me.x-=nx*bd*.5;me.z-=nz*bd*.5;const side=nx*-tz+nz*tx,al=nx*tx+nz*tz;r.d+=side*bd*.5;r.f=mod(r.f+al*bd*.5/tr.ds,tr.N);
 const vn=(rvx-(me.vx-me.r*rz))*nx+(rvz-(me.vz+me.r*rx))*nz;if(vn<0){const J=-vn*p.m*.5*1.15;me.kick(-nx*J,-nz*J,rx*.45,rz*.45);r.v=Math.max(0,r.v+J*al/p.m);r.dv=clamp(r.dv+J*side/p.m,-7,7);r.bump=.35;me.hit=Math.max(me.hit,-vn*.7)}}

// ---------- drawing ----------
const v3=new T.Vector3(),look=new T.Vector3();
function place3D(m,c,dt){const g=m.group;g.position.set(c.x,c.y-c.p.cg,c.z);g.rotation.y=c.yaw;m.body.rotation.set(c.pitch,0,c.roll,'YXZ');for(let i=0;i<4;i++){const w=c.w[i],h=m.wheels[i],fl=c.y-c.p.cg,oz=i<2?c.p.a:-c.p.b,by=fl-c.pitch*oz-(i%2?1:-1)*c.p.tw/2*c.roll;const y=Math.max(w.h,by-c.p.trav*.75);h.hub.position.y=y-fl+c.p.rad;h.hub.rotation.y=i<2?-c.steer:0;h.spin.rotation.x=w.rot%6.2832}
 m.brake.emissiveIntensity=c.brk>.1&&!c.rev?5:.25}
function placeAI(m,r,dt){const g=m.group;g.position.set(r.x,r.y,r.z);g.rotation.y=r.yaw;m.body.rotation.set(r.pitch,0,r.roll,'YXZ');m.body.position.y=-(r.sq||0);for(let i=0;i<4;i++){const h=m.wheels[i],oz=i<2?r.p.a:-r.p.b,by=r.y-r.pitch*oz;h.hub.position.y=(r.air>.05?Math.max(r.wh[i],by-r.p.trav*.75):r.wh[i])-r.y+r.p.rad;h.hub.rotation.y=i<2?-r.steer:0;h.spin.rotation.x=r.rot%6.2832}m.brake.emissiveIntensity=r.brake?5:.25}
function camera(dt,snap){const g=G,c=g.me,p=c.p,V=Math.hypot(c.vx,c.vz),t=performance.now()*.001;const rough=c.rough*clamp(V/30,0,1);g.shake*=Math.exp(-dt*5);const sh=g.shake+rough*.035+clamp((V-55)/60,0,1)*.012,jx=(Math.sin(t*47)+Math.sin(t*31.3))*.5*sh,jy=(Math.sin(t*53.7)+Math.sin(t*37.1))*.5*sh;
 let fov;if(S.cam===2){// bonnet
  const[ox,oy,oz]=p.hood;v3.set(ox,oy,oz).applyEuler(g.mesh.body.rotation).applyAxisAngle(Y,c.yaw).add(g.mesh.group.position);cam.position.copy(v3);cam.position.y+=jy*.5;const pt=c.pitch*.8;look.set(Math.sin(c.yaw-c.r*.06),-Math.sin(pt)-.035,Math.cos(c.yaw-c.r*.06)).add(cam.position);cam.up.set(Math.cos(c.yaw)*-c.roll*.6,1,Math.sin(c.yaw)*c.roll*.6);cam.lookAt(look);fov=66+clamp(V/90,0,1)*12}
 else{const far=S.cam===1,mv=V>5&&c.u>0?Math.atan2(c.vx,c.vz):c.yaw;let ty=c.yaw+clamp(wrap(mv-c.yaw),-.6,.6)*.55;g.camY+=wrap(ty-g.camY)*(snap?1:1-Math.exp(-dt*(p.id==='f1'?9:7)));const D=p.cam[0]*(far?1.55:1)+clamp(c.ax*-.012,-.25,.25)*-1,h=p.cam[1]*(far?1.65:1);const gy=c.y-p.cg;if(!g.camP||snap)g.camP={y:gy};g.camP.y+=(gy-g.camP.y)*(snap?1:1-Math.exp(-dt*(c.air?5:14)));
  const sl=clamp(-c.pitch*.0+slope(c),-.25,.25);cam.position.set(c.x-Math.sin(g.camY)*D+jx*.6,g.camP.y+h-sl*D*.85+jy*.6,c.z-Math.cos(g.camY)*D);const fl=surfAt(cam.position.x,cam.position.z)+.55;if(cam.position.y<fl)cam.position.y=fl;look.set(c.x+Math.sin(g.camY)*7,g.camP.y+p.cam[2]-.75+sl*7,c.z+Math.cos(g.camY)*7);cam.up.set(0,1,0);cam.lookAt(look);cam.rotateZ(clamp(c.ay*.0011,-.025,.025));fov=56+clamp(V/85,0,1)**1.4*18}
 if(cam.fov===33)snap=true;const nf=fov*(H/W>.5?1.04:1);if(Math.abs(cam.fov-nf)>.05){cam.fov+=(nf-cam.fov)*(snap?1:.1);cam.updateProjectionMatrix()}
 // keep the shadow box just ahead of the car, snapped to its own texels so edges don't crawl
 const sun=g.sky.sun,r=sun.shadow.camera.right,tx=2*r/sun.shadow.mapSize.x;v3.set(c.x+Math.sin(g.camY)*r*.62,g.me.y,c.z+Math.cos(g.camY)*r*.62);const k=tx*8;v3.set(Math.round(v3.x/k)*k,Math.round(v3.y/2)*2,Math.round(v3.z/k)*k);sun.target.position.copy(v3);sun.position.copy(v3).addScaledVector(g.sky.dir,210);sun.target.updateMatrixWorld()}
const Y=new T.Vector3(0,1,0),wrap=a=>{while(a>Math.PI)a-=2*Math.PI;while(a<-Math.PI)a+=2*Math.PI;return a};
const slope=c=>{const t=c.tr;if(t.dirt)return 0;const f=c.cl.i;return(t.at(t.y,f+3)-t.at(t.y,f-2))/(5*t.ds)*Math.sign(Math.sin(c.yaw)*t.at(t.tx,f)+Math.cos(c.yaw)*t.at(t.tz,f))};
const surfAt=(x,z)=>{G.tr.locate(x,z,G.me.cl.i,pt);return G.tr.height(pt.i,clamp(pt.d,-G.tr.at(G.tr.B[0],pt.i),G.tr.at(G.tr.B[1],pt.i)))};
const DUST=[.62,.46,.33],SMK=[.86,.86,.88],GRS=[.40,.34,.20];
function effects(dt){const g=G,c=g.me,fx=g.fx,p=c.p,V=Math.hypot(c.vx,c.vz),sn=Math.sin(c.yaw),cs=Math.cos(c.yaw);const fxn=c.vx/(V||1),fzn=c.vz/(V||1);g.acc+=dt;const em=g.acc>.035;if(em)g.acc=0;
 for(let i=0;i<4;i++){const w=c.w[i],ox=(i%2?1:-1)*p.tw/2,oz=i<2?p.a:-p.b,x=c.x+sn*oz-cs*ox,z=c.z+cs*oz+sn*ox,hard=w.surf==='road'||w.surf==='kerb';const on=w.fz>50&&V>2;let a=on?(g.tr.dirt?.25+.4*w.slip:hard?w.slip*.75:.38):0;fx.skid(i,x,w.h+.022,z,fxn,fzn,p.ww*.42,a);
  if(em&&on&&V>4){if(hard&&w.slip>.35&&!g.tr.dirt)fx.puff(x,w.h+.2,z,c.vx*.25,.7,c.vz*.25,.7,2.6,.9,.20*w.slip,SMK);else if(!hard&&(i>1||w.slip>.4)&&Math.random()<clamp(V/18,.2,1))fx.puff(x,w.h+.25,z,c.vx*.3+(Math.random()-.5)*2,1.1+Math.random(),c.vz*.3+(Math.random()-.5)*2,.8,3.2,1.2,(g.tr.dirt?.16:.20)*clamp(V/14,.3,1),g.tr.dirt||w.surf==='gravel'?DUST:GRS)}}
 if(em&&g.tr.dirt)for(const r of g.rivals)if(r.v>6&&r.air<.05&&Math.random()<.5){const dx=r.x-c.x,dz=r.z-c.z;if(dx*dx+dz*dz<3600)fx.puff(r.x-r.o.tx*1.6,r.y+.3,r.z-r.o.tz*1.6,r.o.tx*r.v*.3,1.2,r.o.tz*r.v*.3,1,3.4,1.1,.14,DUST)}
 fx.lm.uniforms.u.value=c.cl.i*g.tr.ds;fx.lm.uniforms.v.value=Math.max(0,c.u);fx.update(dt,H*R.getPixelRatio()/(2*Math.tan(cam.fov*Math.PI/360)))}
function sounds(){const g=G,c=g.me;if(!g.snd)return;if(c.shifted){if(c.shifted>0&&c.p.id!=='touring')snd.pop();c.shifted=0}g.snd.set(c.rpm,c.sh>0?.1:c.gas,.55);const V=Math.hypot(c.vx,c.vz);snd.world(V,c.scr*1.3,g.tr.dirt,c.rough,c.air>.05,g.tr.dirt?.10:0);
 if(g.vo.length){const n=g.rivals.map(r=>[Math.hypot(r.x-c.x,r.z-c.z),r]).sort((a,b)=>a[0]-b[0]);g.vo.forEach((v,i)=>{if(!v||!n[i])return;const[d,r]=n[i],dx=r.x-c.x,dz=r.z-c.z;const rt=-dx*Math.cos(c.yaw)+dz*Math.sin(c.yaw);const cv=-((r.o.tx*r.v-c.vx)*dx+(r.o.tz*r.v-c.vz)*dz)/(d||1);v.set(r.rpm*(1+.02*(i+1)),r.gas?1:.2,.42/(1+d*d/160),rt/(d+4)*.8,clamp(343/(343-cv),.8,1.25))})}}

// ---------- HUD ----------
let mapBg,mapF;function mapInit(){const t=G.tr,c=$('map'),g=c.getContext('2d');let a=1e9,b=-1e9,d=1e9,e=-1e9;for(let i=0;i<t.N;i++){a=Math.min(a,t.x[i]);b=Math.max(b,t.x[i]);d=Math.min(d,t.z[i]);e=Math.max(e,t.z[i])}const k=Math.min(224/(b-a),248/(e-d));mapF=(x,z)=>[(x-(a+b)/2)*k+126,(z-(d+e)/2)*k+138];mapBg=canvas(252,276,g=>{const P=()=>{g.beginPath();for(let i=0;i<t.N;i+=3){const p=mapF(t.x[i],t.z[i]);i?g.lineTo(...p):g.moveTo(...p)}g.closePath()};g.lineJoin='round';P();g.strokeStyle='rgba(0,0,0,.55)';g.lineWidth=13;g.stroke();P();g.strokeStyle='#fff';g.lineWidth=6;g.stroke();const s=mapF(t.x[0],t.z[0]);g.fillStyle='#ffd21a';g.fillRect(s[0]-7,s[1]-3,14,6)})}
let hc=0;const txt=(id,v)=>{const e=$(id);if(e._v!==v){e._v=v;e.textContent=v}};const revs=[];
function hud(){const g=G,c=g.me;$('pb').classList.toggle('on',c.inp.brake>0&&!g.fin);$('pg').classList.toggle('on',c.inp.gas>0&&!g.fin);$('ti').firstElementChild.style.transform=`translateX(${clamp(c.inp.steer,-1,1)*70}px)`;if(!$('pad').hidden)$('pad').firstElementChild.style.transform=`translateX(${inp.drag*($('pad').clientWidth/2-32)}px)`;
 if(hc++%3)return;txt('spd',Math.round(Math.abs(c.u)*3.6));txt('gear',c.rev?'R':!g.go?'N':c.gear);txt('tc',g.lap<0?'0:00.000':fmt(g.lapT));
 const n=$('rev').children,x=c.rpm/c.p.rpm,k=Math.round(sstep(.45,.98,x)*12);for(let i=0;i<12;i++){const col=i<k?(i<5?'#35d36a':i<9?'#ffd21a':'#ff3b26'):'';if(revs[i]!==col){n[i].style.background=col;revs[i]=col}}
 if(hc%9===1){if(g.race){const p=g.fin?g.fin.p:place(),e=$('ps');if(e._v!==p){e._v=p;e.innerHTML=`${p}<sub>/8</sub>`}txt('lp',g.lap<0?'Grid':`Lap ${Math.min(g.lap+1,g.laps)} of ${g.laps}`)}else{const e=$('ps');if(e._v!=='t'){e._v='t';e.innerHTML='<span style="font-size:27px">Time trial</span>'}txt('lp',g.lap<0?'Out lap':`Lap ${g.lap+1}`)}
  txt('tb',isFinite(g.best)?'Best '+fmt(g.best):'No best lap yet');const s=g.secs.length,D=$('delta');if(g.sec&&s>0&&g.sec[s-1]){const d=g.secs[s-1]-g.sec[s-1];D.hidden=false;txt('delta',(d>=0?'+':'−')+Math.abs(d).toFixed(2));D.style.background=d>=0?'#d6281e':'#18a04a'}else D.hidden=true;
  const m=$('map').getContext('2d');m.clearRect(0,0,252,276);m.drawImage(mapBg,0,0);const dot=(x,z,r,col)=>{const p=mapF(x,z);m.beginPath();m.arc(p[0],p[1],r,0,7);m.fillStyle=col;m.fill();m.lineWidth=3;m.strokeStyle='#101215';m.stroke()};for(const r of g.rivals)dot(r.x,r.z,8,teamColor(g.spec.id,r.team)[0]);dot(c.x,c.z,12,'#ffd21a')}}

// ---------- main loop ----------
let last=0,perf={n:0,t:0,cool:3},ma=0;
function frame(now){requestAnimationFrame(frame);let dt=last?(now-last)/1000:1/60;last=now;const real=dt;dt=clamp(dt,.001,.05);
 if(state==='menu'&&menu&&menu.car&&!$('menu').hidden){ma+=dt*.22;const c=CARS[S.car],D=(c.id==='truck'?11.2:10.2)*(W<640?1.12:W<780?1.13:1);cam.position.set(Math.sin(.7+ma)*D,c.id==='f1'?1.15:1.25,Math.cos(.7+ma)*D);cam.up.set(0,1,0);cam.lookAt(0,c.hgt*.42,0);cam.fov=33;cam.setViewOffset(W,H,-W*.015,H*(W<640?.19:.075),W,H);R.render(menu.sc,cam);cam.clearViewOffset();return}
 if(!G||state!=='race')return;
 sim(dt);const g=G;place3D(g.mesh,g.me,dt);for(const r of g.rivals)placeAI(r.mesh,r,dt);
 if(g.ghost&&g.ghost.d){const m=g.ghost.mesh.group,k=g.lapT*10,i=Math.floor(k),d=g.ghost.d;m.visible=g.lap>=0&&(i+1)*4+3<d.length&&k>2;if(m.visible){const f=k-i,a=i*4,b=a+4;m.position.set(lerp(d[a],d[b],f),lerp(d[a+1],d[b+1],f),lerp(d[a+2],d[b+2],f));m.rotation.y=d[a+3]+wrap(d[b+3]-d[a+3])*f}}
 camera(dt);g.mesh.group.visible=!(S.cam===2&&false);effects(dt);sounds();hud();R.render(scene,cam);
 // trade resolution for smoothness if the phone is struggling
 if(perf.cool>0)perf.cool-=real;else if(real<.2){perf.n++;perf.t+=real;if(perf.n>=75){const a=perf.t/perf.n;perf.n=perf.t=0;if(S.gfx!=='high'){if(a>.0215&&q>.55){q=Math.max(.55,q*(a>.030?.8:.9));setQ();perf.cool=.6}else if(a<.0172&&q<1){q=Math.min(1,q*1.05);setQ();perf.cool=4}}}}}

(async()=>{try{layout();bar(.2);const[d]=await Promise.all([fetch('./data/tracks.json').then(r=>{if(!r.ok)throw new Error('track data '+r.status);return r.json()}),Promise.race([document.fonts?document.fonts.load('800 40px "Saira Condensed"').catch(()=>{}):0,wait(2500)])]);DATA=d;bar(.5);await loadCars(f=>bar(.5+f*.3));bar(.85);buildMenuDom();menuUI();await menuScene();bar(1);applySet();inp.onperm=()=>{chip();try{if(sessionStorage.getItem('ftr-tilt')){sessionStorage.removeItem('ftr-tilt');if(inp.permState==='granted')toast('Motion is allowed. Tap Drive to steer by tilting.',5000)}}catch{}};if(inp.permSeen)inp.onperm();state='menu';show('menu',true);show('load',false);requestAnimationFrame(frame)}catch(e){console.error(e);$('lt').textContent='The game could not load. Check your connection and reload the page. ('+(e&&e.message||e)+')'}})();
// hooks used by the automated tests
window.__ftr={get G(){return G},S,inp,CARS,TRACKS,sim,autopilot,begin,step(n,k=.94){for(let i=0;i<n;i++){const r=inp.read;inp.read=(m,o)=>{if(G)autopilot(G.me,G.prof,k)};sim(1/60);inp.read=r}},draw(){place3D(G.mesh,G.me,0);for(const r of G.rivals)placeAI(r.mesh,r,0);camera(1,true);effects(.04);hc=0;hud();R.render(scene,cam);return[R.info.render.calls,R.info.render.triangles]},hold(){state='held'},release(){state='race'},get state(){return state}};
