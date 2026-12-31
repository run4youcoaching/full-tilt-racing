// Tilt steering (with the permission dance iPhones need), touch steering, pedals and keyboard.
import {clamp} from './util.js';
const ontouchHas=()=>matchMedia('(pointer:coarse)').matches;
export class Input{
 constructor(){this.tilt=0;this.haveTilt=false;this.last=0;this.zero=0;this.range=30;this.travel=100;this.keys={};this.gasT=false;this.brkT=false;this.drag=0;this.rotated=false;this.perm=null;this.permState='unknown';
  addEventListener('keydown',e=>{this.keys[e.key.toLowerCase()]=1;if(/^arrow| $/i.test(e.key))e.preventDefault()});addEventListener('keyup',e=>{this.keys[e.key.toLowerCase()]=0});addEventListener('blur',()=>{this.keys={};this.gasT=this.brkT=false});
  // Claude pages hand motion access through a small permissions helper; look it up early so the tap itself stays quick
  try{const u=window.claude&&window.claude.use;if(u)Promise.resolve(window.claude.use('permissions')).then(async p=>{this.perm=p;if(p)this.permSeen=true;if(p&&p.state){try{const s=await p.state('motion');this.permState=typeof s==='string'?s:(s&&s.state)||'unknown'}catch{}}if(this.onperm)this.onperm()}).catch(()=>{})}catch{}}
 angle(){if(this.rotated)return 90;const s=screen.orientation;if(s&&typeof s.angle==='number'&&!(s.angle===0&&typeof window.orientation==='number'&&window.orientation!==0))return s.angle;return typeof window.orientation==='number'?window.orientation:0}
 listen(){if(this.on)return;this.on=true;
  const use=(x,y,z)=>{// "up" direction in device axes -> how far the right-hand side of the screen has dipped
   const a=this.angle()*Math.PI/180,l=Math.hypot(x,y,z)||1,rx=Math.round(Math.cos(a)),ry=-Math.round(Math.sin(a));const s=-(x*rx+y*ry)/l;const deg=Math.asin(clamp(s,-1,1))*57.2958;this.raw=deg;this.tilt+=(deg-this.tilt)*.38;this.haveTilt=true;this.last=performance.now()};
  addEventListener('deviceorientation',e=>{if(e.beta===null||e.gamma===null)return;this.ori=true;const b=e.beta*Math.PI/180,g=e.gamma*Math.PI/180;use(-Math.cos(b)*Math.sin(g),Math.sin(b),Math.cos(b)*Math.cos(g))});
  const ios=typeof DeviceMotionEvent!=='undefined'&&typeof DeviceMotionEvent.requestPermission==='function';
  addEventListener('devicemotion',e=>{const g=e.accelerationIncludingGravity;if(this.ori||!g||g.x===null)return;const k=ios?-1:1;use(g.x*k,g.y*k,g.z*k)})}
 // call from a tap. resolves 'ok' | 'again' (needs one more tap) | 'none'
 async askTilt(){if(this.haveTilt&&performance.now()-this.last<1500)return'ok';this.why='';
  const D=typeof DeviceMotionEvent!=='undefined'?DeviceMotionEvent:null,O=typeof DeviceOrientationEvent!=='undefined'?DeviceOrientationEvent:null;
  if(this.permState==='unavailable'){this.why='app';return'none'}
  if(this.perm&&this.perm.request&&this.permState!=='granted'){try{try{sessionStorage.setItem('ftr-tilt','1')}catch{}const r=await this.perm.request(['motion']);let s=r;if(r&&typeof r==='object')s=r.motion&&(r.motion.state||r.motion)||r.state||'granted';if(s===false||s==='denied'||s==='unavailable'){this.permState=s||'denied';this.why=s==='unavailable'?'app':'page';return'none'}this.permState='granted'}catch{this.why='app';return'none'}}
  const rp=(O&&O.requestPermission)?O:(D&&D.requestPermission)?D:null;
  if(rp){try{const r=await rp.requestPermission();if(r!=='granted'){this.why='denied';return'none'}}catch(e){if(/gesture|NotAllowed/i.test(String(e&&(e.name+e.message)))&&!this.tried){this.tried=true;return'again'}this.tried=false;this.why='app';return'none'}}
  this.listen();const t0=performance.now();while(performance.now()-t0<1300){if(this.haveTilt)return'ok';await new Promise(r=>setTimeout(r,60))}this.why=ontouchHas()?'silent':'none';return'none'}
 read(mode,o){const k=this.keys;let s=0;if(mode==='tilt'&&this.haveTilt){let d=this.tilt-this.zero;d=Math.sign(d)*Math.max(0,Math.abs(d)-1);const x=clamp(d/(this.range-1),-1,1);s=Math.sign(x)*Math.pow(Math.abs(x),1.3)}else s=Math.sign(this.drag)*Math.pow(Math.abs(this.drag),1.6);
  const kl=(k.arrowleft||k.a?-1:0)+(k.arrowright||k.d?1:0);this.ks=(this.ks||0)+clamp(kl-(this.ks||0),-.055,.055)*(kl===0?1.6:1);if(kl||Math.abs(this.ks)>.03)s=this.ks;o.steer=clamp(s,-1,1);o.gas=this.gasT||k.arrowup||k.w?1:0;o.brake=this.brkT||k.arrowdown||k.s||k[' ']?1:0}
}
