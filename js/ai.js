// Computer opponents: they follow the racing line at their own pace, pass, defend space and get bumped.
import {clamp,lerp,mod,sstep} from './util.js';
export class Rival{
 constructor(spec,tr,prof,skill,seed){this.p=spec;this.tr=tr;this.prof=prof;this.skill=skill;this.seed=seed;this.v=0;this.f=0;this.d=0;this.dv=0;this.off=0;this.want=0;this.laps=0;this.prog=0;this.y=0;this.vy=0;this.yaw=0;this.pitch=0;this.roll=0;this.pv=0;this.rv=0;this.rot=0;this.steer=0;this.ax=0;this.brake=0;this.wob=0;this.o={};this.wh=[0,0,0,0];this.air=0;this.t=0;this.gear=1;this.rpm=spec.idle;this.x=0;this.z=0;this.bump=0;this.hold=0}
 place(f,d){this.f=mod(f,this.tr.N);this.d=d;this.off=d-this.tr.at(this.tr.line,this.f);this.want=this.off;this.y=this.tr.height(this.f,d);this.v=0;this.dv=0;this.pose(0);this.vis=this.y}
 step(dt,cars,go){const t=this.tr,p=this.p,ds=t.ds;this.t+=dt;const mu=p.mu*(t.dirt?p.dirtMu:1);
  let vt=go?t.at(this.prof,this.f+Math.max(1,this.v*.05/ds))*this.skill*(1+.012*Math.sin(this.t*.31+this.seed*7)):0;
  // look for traffic
  const w=t.at(t.w,this.f)-p.wid/2-.25,ln=t.at(t.line,this.f);let want=0,ahead=1e9,av=0,ad=0;
  if(go)for(const c of cars){if(c===this)continue;let g=(c.f-this.f);if(g>t.N/2)g-=t.N;if(g<-t.N/2)g+=t.N;g*=ds;const L=(p.len+c.len)/2;
   if(g>-L&&g<L*.95){const s=this.d-c.d;if(Math.abs(s)<p.wid+.75){this.dv+=(s>=0?1:-1)*(p.wid+.75-Math.abs(s))*5*dt}}// side by side: give room
   else if(g>=L*.95&&g<L+6+this.v*.85&&Math.abs(c.d-this.d)<p.wid+.45&&g<ahead){ahead=g-L;av=c.v;ad=c.d}}
  if(ahead<1e9&&this.v>av-1.5){const room=p.wid+.8,L=ad-room,R=ad+room;const okL=L>-w,okR=R<w;let tgt=null;if(okL&&okR)tgt=Math.abs(L-this.d)<Math.abs(R-this.d)?L:R;else if(okL)tgt=L;else if(okR)tgt=R;
   if(tgt!==null){this.want=tgt-ln;this.hold=1.3}
   if(Math.abs(ad-this.d)<p.wid+.1)vt=Math.min(vt,av+clamp((ahead-1.2)*.9,-6,40))}
  if(this.hold>0)this.hold-=dt;else this.want*=1-Math.min(1,dt*.7);
  this.off+=clamp(this.want-this.off,-2.6*dt,2.6*dt)*clamp(this.v/10,0,1);
  const e=vt-this.v,free=1.2*p.CdA*.5*this.v*this.v/p.m,ground=this.air<.05;let a;
  if(e>0)a=Math.min(e*3,Math.min(p.P*.84/(Math.max(this.v,6)*p.m),mu*9.81*.80*(p.ClA>2?1:.75))-free);else a=Math.max(e*4,-(mu*(9.81+.6*p.ClA*this.v*this.v/p.m)*.92+free));
  if(!ground)a=-free;const gr=(t.at(t.y,this.f+2)-t.at(t.y,this.f-2))/(4*ds);if(ground)a-=9.81*gr*(e>0?.9:.2);
  if(this.bump>0){this.bump-=dt;a*=.4}
  this.brake=e<-.8&&go?1:0;this.gas=e>0&&go?1:0;this.v=Math.max(0,this.v+a*dt);this.ax+=(a-this.ax)*Math.min(1,dt*8);
  const od=this.d;const k=t.at(t.k,this.f),lf=t.at(t.lineDs,this.f)/ds;this.f=mod(this.f+this.v*dt/ds/clamp(1-k*this.d,.4,2.5),t.N);
  // lateral position chases line + offset, with bumps decaying
  const tg=clamp(t.at(t.line,this.f)+this.off,-w,w);let vl=clamp((tg-this.d)*3.2,-6,6);if(this.v<2)vl*=this.v/2;this.dv*=Math.exp(-dt*2.2);this.d+=(vl+this.dv)*dt;const B=Math.min(t.at(t.B[0],this.f),t.at(t.B[1],this.f))-p.wid/2;if(Math.abs(this.d)>B){this.d=Math.sign(this.d)*B;this.dv*=-.3;this.v*=.985}
  const dd=(this.d-od)/Math.max(dt,1e-4);this.lv=lerp(this.lv||0,dd,Math.min(1,dt*8));
  const r=Math.abs(this.v)/p.vmax*p.gears;const g=clamp(Math.ceil(Math.pow(clamp(this.v/p.vmax,0,1),1.1)*p.gears),1,p.gears);this.gear=g;const rr=clamp(this.v/p.vmax/Math.pow(g/p.gears,.9),.25,1);this.rpm+=(rr*p.rpm-this.rpm)*Math.min(1,dt*14);
  this.pose(dt)}
 pose(dt){const t=this.tr,p=this.p,o=t.pos(this.f,this.d,this.o);this.x=o.x;this.z=o.z;const lk=t.at(t.lk,this.f),sl=t.dirt?clamp(lk*this.v*this.v/9.81*.55,-.5,.5):clamp(lk*this.v*this.v/9.81*.03,-.06,.06);this.sl=lerp(this.sl||0,sl,Math.min(1,dt*4||1));
  this.yaw=Math.atan2(o.tx,o.tz)-Math.atan2(this.lv||0,Math.max(8,this.v))-this.sl;this.steer=clamp(lk*(p.a+p.b)*1.3-this.sl*1.1,-.5,.5);
  const a=p.a/t.ds,b=p.b/t.ds,h=p.tw/2,W=this.wh;W[0]=t.height(mod(this.f+a,t.N),this.d-h);W[1]=t.height(mod(this.f+a,t.N),this.d+h);W[2]=t.height(mod(this.f-b,t.N),this.d-h);W[3]=t.height(mod(this.f-b,t.N),this.d+h);
  const gy=(W[0]+W[1]+W[2]+W[3])/4,gp=-Math.atan((W[0]+W[1]-W[2]-W[3])/2/(p.a+p.b)),grr=Math.atan((W[0]+W[2]-W[1]-W[3])/2/p.tw);
  if(dt){// ballistic over jumps, sprung otherwise
   const lift=t.dirt?.10:.03;this.vy-=9.81*dt;let ny=this.y+this.vy*dt;const gv=(gy-(this.gy??gy))/dt;if(ny<=gy+lift){if(this.air>.15)this.sq=clamp(-this.vy*.035,0,.2);ny=Math.max(ny,gy);if(ny===gy||this.vy<gv)this.vy=Math.max(this.vy,gv),ny=gy;this.air=0}else this.air+=dt;this.y=ny;this.sq=(this.sq||0)*Math.exp(-dt*5)}else this.y=gy;
  this.gy=gy;const soft=p.id==='truck'?2.6:p.id==='f1'?.35:1;const lat=lk*this.v*this.v;const tp=(this.air>.05?this.pitch*.98+.0:gp)-this.ax*.0045*soft,tr=(this.air>.05?this.roll:grr)-lat*.0048*soft;const q=Math.min(1,dt*9||1);this.pitch+=(tp-this.pitch)*q;this.roll+=(tr-this.roll)*q;this.rot+=this.v/p.rad*(dt||0)}
 get len(){return this.p.len}
}
