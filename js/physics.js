// Player vehicle: four contact patches with load-sensitive tyres, sprung body, aero, drivetrain.
import {clamp,lerp,mod} from './util.js';
const G=9.81,RHO=1.2;
const SURF={road:[1,0,0],kerb:[.96,.05,.35],grass:[.42,.9,.8],gravel:[.40,2.6,1],dirt:[1,.12,.25],loose:[.82,.5,.6]};// grip, drag (m/s² at speed), roughness

// tightest curvature a full turn of the wheel asks for at this speed
export function steerLimit(c,sp){const p=c.p,A=p.mu*(c.tr.dirt?p.dirtMu:1)*(G+.5*RHO*p.ClA*sp*sp/p.m);return Math.min(Math.tan(p.maxSteer*.95)/(p.a+p.b),A*1.0/Math.max(sp*sp,30))}

export class Car{
 constructor(spec,track,assist={}){this.p=spec;this.tr=track;this.as=Object.assign({abs:true,tc:true,steer:true,stab:true},assist);
  this.loc=[0,1,2,3].map(()=>({i:0,d:0}));this.cl={i:0,d:0};this.w=[0,1,2,3].map(()=>({rot:0,om:0,comp:0,fz:0,slip:0,surf:'road',h:0,lock:0}));
  this.Ix=spec.m*(spec.tw*spec.tw*.13+.05);this.Iy=spec.m*((spec.a+spec.b)**2)*.17;
  const top=spec.vmax*1.04,g1=spec.id==='f1'?.27:spec.id==='truck'?.40:.27;this.gr=[];for(let i=0;i<spec.gears;i++)this.gr.push(top*Math.pow(lerp(g1,1,i/(spec.gears-1)),.92));// road speed at the limiter in each gear
  this.inp={steer:0,gas:0,brake:0};this.reset(0,0)}
 reset(f,d=0,v=0){const t=this.tr,o=t.pos(f,d,{});this.x=o.x;this.z=o.z;this.yaw=Math.atan2(o.tx,o.tz);this.y=t.height(mod(f,t.N),d)+this.p.cg;this.vx=o.tx*v;this.vz=o.tz*v;this.vy=0;this.r=0;this.pitch=0;this.roll=0;this.wp=0;this.wr=0;this.steer=0;this.gas=0;this.brk=0;this.gear=v>5?this.pick(v):1;this.sh=0;this.rpm=this.p.idle;this.cl.i=f;this.cl.d=d;for(const l of this.loc)l.i=f;this.air=0;this.u=v;this.lat=0;this.ax=0;this.ay=0;this.rev=false;this.hit=0;this.off=0;this.rough=0;this.scr=0;
  const g=t.height(mod(f+3/t.ds,t.N),d)-t.height(mod(f-3/t.ds,t.N),d);this.pitch=-Math.atan(g/6);for(let i=0;i<4;i++)this.w[i].comp=0;this.settle=.3;this.ss=0;this.drv=0;this.bx=0}
 pick(v){let g=1;while(g<this.p.gears&&v>this.gr[g-1]*.9)g++;return g}
 step(dt){// one rendered frame, split into fixed sub-steps
  const n=Math.max(1,Math.round(dt*240)),h=dt/n;this.hit=0;const p=this.p,I=this.inp,u=this.u;
  // pedals have a little travel, faster on release
  this.gas+=clamp(I.gas-this.gas,-dt*9,dt*(p.id==='f1'?5:6.5));this.brk+=clamp(I.brake-this.brk,-dt*10,dt*6);
  // steering: input asks for a share of the cornering force available at this speed, so it feels the same at any pace
  const sp=Math.max(0,u),L=p.a+p.b,mu=p.mu*(this.tr.dirt?p.dirtMu:1),A=mu*G*(1+.5*RHO*p.ClA*sp*sp/(p.m*G)),kM=steerLimit(this,sp),help=this.as.steer;
  const want=clamp(I.steer,-1,1),q=(help?lerp(6,2.8,clamp(sp/65,0,1)):9)*(Math.abs(want)<Math.abs(this.ss||0)||want*(this.ss||0)<0?1.6:1)*dt;this.ss=(this.ss||0)+clamp(want-(this.ss||0),-q,q);
  let ka=this.ss*kM*(help?lerp(.95,.82,clamp(sp/65,0,1)):1);const sl=p.slip*(this.tr.dirt?1.35:1);
  if(help&&sp>8&&this.off<2){const w=1-Math.abs(this.ss)/.22;if(w>0){// hands nearly straight: settle gently along the road instead of wandering off it
    const T=this.tr,f=this.cl.i+sp*.35/T.ds,tx=T.at(T.tx,f),tz=T.at(T.tz,f),he=Math.atan2(this.vx*tz-this.vz*tx,this.vx*tx+this.vz*tz);if(Math.abs(he)<.35)ka+=clamp(-he*-1*.9/sp,-.10*kM,.10*kM)*w}}
  this.drv=ka;const f=clamp(Math.abs(ka)*sp*sp/A,0,1),al=sl*(.4*f+.15*f**3+.45*f**10);let t=Math.atan(L*ka)+(help?0:Math.sign(ka)*.2*sl*f**10);
  this.bx=(this.bx||0)+(p.b*ka-Math.sign(ka)*al-(this.bx||0))*Math.min(1,dt*6);
  if(help&&sp>6&&Math.abs(this.lat)<sp*1.2){const e=Math.atan2(this.lat,sp)-this.bx,d=sl*.25;t+=clamp(e-clamp(e,-d,d),-.5,.5)*(this.tr.dirt?.8:.85)}// lat>0 means sliding right: steer into any slide beyond the normal lean
  t=clamp(t,-p.maxSteer,p.maxSteer);const rate=(sp<15?3.2:2.6)*dt;this.steer+=clamp(t-this.steer,-rate,rate);
  // gearbox
  if(this.sh>0)this.sh-=dt;const rt=Math.abs(u)/this.gr[this.gear-1];if(!this.rev&&this.sh<=0){if(rt>.985&&this.gear<p.gears&&this.air<.05){this.gear++;this.sh=p.shift;this.shifted=1}else if(this.gear>1&&Math.abs(u)<this.gr[this.gear-2]*(this.brk>.1?.90:.70)){this.gear--;this.sh=p.shift*.6;this.shifted=-1}}
  if(I.brake>.3&&I.gas<.1&&u<.6&&u>-.6)this.revT=(this.revT||0)+dt;else this.revT=0;if(this.revT>.35)this.rev=true;if(I.gas>.1||u>1)this.rev=false;
  const rp=clamp(Math.abs(u)/this.gr[this.gear-1],0,1.02)*p.rpm,cl=Math.max(p.idle,this.gas*p.rpm*.55*(1-clamp(Math.abs(u)/9,0,1)));const tr=Math.max(rp,this.gear===1?cl:p.idle)+(this.spin||0)*p.rpm*.18*this.gas;this.rpm+=(Math.min(tr,p.rpm*1.02)-this.rpm)*Math.min(1,dt*(this.sh>0?30:18));
  for(let i=0;i<n;i++)this.sub(h);
  this.walls();
  for(let i=0;i<4;i++){const w=this.w[i];w.rot+=w.om*dt}
 }
 sub(dt){const p=this.p,t=this.tr,sn=Math.sin(this.yaw),cs=Math.cos(this.yaw);
  // body axes: forward f=(sn,cs), right q=(-cs,sn)
  let u=this.vx*sn+this.vz*cs,v=-this.vx*cs+this.vz*sn;const V=Math.hypot(u,v),q=.5*RHO*V*V;
  const down=q*p.ClA*Math.sign(Math.max(0,u-.1)),P=this.rev?0:p.P;let Fx=0,Fy=0,Mz=0,Fv=-p.m*G-down,Mp=0,Mr=0,rough=0,drag=0,off=0,scr=0,ground=0,spin=0;
  // drive force at the wheels, and torque curve
  const rf=clamp(Math.abs(u)/this.gr[this.gear-1],.12,1.05),tq=rf>1?0:Math.min(1,.55+.75*rf-.25*rf*rf);let drive=0;
  if(this.sh<=0&&!this.rev)drive=this.gas*Math.min(P*.90*clamp(tq+.0,0,1)/Math.max(Math.abs(u),6),p.m*G*1.9);
  if(this.rev)drive=-this.brk*p.m*2.6*clamp(1+u/7,0,1);else if(this.gas<.05&&u>2)drive=-p.m*G*p.coast*(rf*.9+.1);
  const bF=this.rev?0:this.brk*p.brake*p.m*G*(1+(p.ClA>2?0:0)),rl=p.tw*.5;
  let gx=0,gy=0;const N0=p.m*G/4;
  for(let i=0;i<4;i++){const w=this.w[i],fr=i<2,s=i%2?1:-1,ox=s*rl,oz=fr?p.a:-p.b;// ox to the right
   const wx=this.x+sn*oz-cs*ox,wz=this.z+cs*oz+sn*ox;t.locate(wx,wz,this.loc[i].i,this.loc[i]);const l=this.loc[i];w.surf=t.surface(l.i,l.d);const S=SURF[w.surf];let h=t.height(l.i,l.d);if(S[2]&&V>2){const a=S[2]*clamp(V/22,0,1);h+=a*.016*(Math.sin(wx*3.1+wz*2.3)+Math.sin(wx*1.7-wz*4.1))*(w.surf==='kerb'?.9:1)}w.h=h;
   const st=(fr?p.a:p.b),nat=p.m*G*(fr?p.b:p.a)/(p.a+p.b)/2,k=p.k*(nat/N0),by=this.y-p.cg-this.pitch*oz-this.roll*ox*-1*-1;// ride height at this corner
   let c=h-by;const prev=w.pc===undefined||this.settle>0?c:w.pc;let cv=clamp((c-prev)/dt,-6,6);w.pc=c;
   const ant=(this.w[i^1].comp-w.comp)*-p.arb*k*.5;let F=nat+k*c+p.c*(cv>0?.8:1.15)*cv+ant;if(c>p.trav*.75)F+=k*5*(c-p.trav*.75)+(cv>0?p.c*1.2*cv:0);if(c<-p.trav)F=0;F=clamp(F,0,nat*9);if(this.settle>0)F=clamp(F,nat*.6,nat*1.6);w.comp=clamp(c,-p.trav,p.trav);w.fz=F;if(F>0)ground++;
   Fv+=F;Mp+=-F*oz;Mr+=-F*ox;// pitch>0 is nose down
   // contact velocity
   const vf=u+this.r*-ox*-1*-1,vl=v+this.r*oz*1;const de=fr?this.steer:0,cd=Math.cos(de),sd=Math.sin(de);// steer>0 turns right
   const wu=vf*cd+vl*sd,wv=-vf*sd+vl*cd;
   const mu=p.mu*(t.dirt?p.dirtMu:1)*S[0]*(1-.07*clamp(F/(nat*(1+down/(p.m*G)))-1,-1,2)),mF=mu*F;
   let fx=0;if(!fr)fx+=drive*.5;const bb=(fr?p.bb:1-p.bb)*.5;let bk=bF*bb;// brake force follows the load so the pedal always reaches the limit
   const blim=mF*(fr?1.0:.93);if(this.as.abs){const la=Math.abs(w.fy||0)/Math.max(1,mF);bk=Math.min(bk,blim*.96*this.brk*Math.sqrt(Math.max(.08,1-la*la*(fr?.75:.95)))+1)}bk*=clamp(Math.abs(wu)/.6,0,1)*Math.sign(wu);fx-=bk;
   let lock=0;const cap=mF;if(this.as.tc&&!fr&&fx>0){fx*=1-.7*clamp((Math.abs(Math.atan2(wv,Math.abs(wu)+.6))/p.slip-1.15)/1.3,0,1);const la=Math.abs(w.fy||0)/Math.max(1,mF);fx=Math.min(fx,cap*Math.sqrt(Math.max(.05,1-la*la*.85))*(t.dirt?1.05:.97))}
   if(Math.abs(fx)>cap){lock=clamp((Math.abs(fx)-cap)/cap,0,1);fx=Math.sign(fx)*cap*(1-.12*lock)}
   const al=Math.atan2(wv,Math.abs(wu)+.6),sl=p.slip*(t.dirt||S[0]<.7?1.35:1),x=al/sl;// simplified magic formula, peak near x=1
   const cu=Math.sin(1.52*Math.atan(1.75*x-.12*(1.75*x-Math.atan(1.75*x))));let fy=-mF*cu*Math.sqrt(Math.max(.04,1-(fx/Math.max(1,cap))**2*(lock?1:.88)))*(1-.45*lock);
   const mv=p.m*.25*Math.abs(wv)/dt*.55;fy=clamp(fy,-mv,mv);w.fy=fy;
   const fb=fx*cd-fy*sd,lb=fx*sd+fy*cd;Fx+=fb;Fy+=lb;Mz+=lb*oz-fb*ox;
   drag+=S[1]*(F/N0)*.25*p.m;rough+=S[2]*.25;if(S[1]>.6)off++;
   const sk=clamp((Math.abs(x)-1.05)*.9,0,1)*clamp(V/6,0,1)+lock;w.slip=F>0?clamp(sk,0,1):0;w.lock=lock;scr+=w.slip*F/N0*.25;if(!fr&&fx>0)spin+=lock*.5;
   const om=wu/p.rad;w.om=F>0?(lock>.2&&fx<0?om*(1-lock):lock>.05&&fx>0?om+lock*28+4:om):w.om+(drive/p.m*3-w.om*.1)*dt;
  }
  this.spin=spin;
  if(ground){const o=this.w;gx=((o[0].h+o[1].h)-(o[2].h+o[3].h))/2/(p.a+p.b);gy=((o[1].h+o[3].h)-(o[0].h+o[2].h))/2/p.tw;const on=ground/4;Fx-=p.m*G*gx*on;Fy-=p.m*G*gy*on}
  // aero drag, rolling resistance and soft-ground drag
  const D=q*p.CdA*(this.draft||1)+ (ground?(p.m*G*.012+drag*clamp(V/8,.25,1.6))*clamp(V/1.5,0,1):0);if(V>.02){Fx-=D*u/V;Fy-=D*v/V}
  // stability help: nudges the car's rotation toward what the steering asked for, within the grip available
  if(ground&&V>5&&u>0){const L=p.a+p.b,mu=p.mu*(t.dirt?p.dirtMu:1)*(off>2?.45:1),lim=mu*(G+down/p.m)*1.02/Math.max(V,5),rw=clamp(u*(this.drv||0),-lim,lim),kq=this.as.stab?(t.dirt?2.6:4.2):.5,mm=mu*p.m*G*L*(this.as.stab?(t.dirt?.16:.24):.04);Mz+=clamp((rw-this.r)*p.Iz*kq,-mm,mm)*ground/4}
  // aero balance pushes the nose or tail down
  Mp+=down*(p.aero*p.a-(1-p.aero)*p.b)-0;
  const ax=Fx/p.m,ay=Fy/p.m;this.r+=Mz/p.Iz*dt;if(V<2)this.r*=1-Math.min(1,dt*4);
  this.vx+=(sn*ax-cs*ay)*dt;this.vz+=(cs*ax+sn*ay)*dt;this.vy+=Fv/p.m*dt;
  // braking pitches the nose down, cornering rolls the body out
  Mp+=-Fx*p.cg*.75;Mr+=-Fy*p.cg*.75*-1*-1;
  this.wp+=Mp/this.Iy*dt;this.wr+=Mr/this.Ix*dt;if(!ground){this.wp*=1-dt*.5;this.wr*=1-dt*1.0;const tp=-Math.atan2(this.vy,Math.max(6,V))*-1*-1;this.wp+=(tp*.55-this.pitch)*2.2*dt}
  this.wp=clamp(this.wp,-4,4);this.wr=clamp(this.wr,-4,4);
  this.pitch=clamp(this.pitch+this.wp*dt,-.6,.6);this.roll=clamp(this.roll+this.wr*dt,-.5,.5);
  this.x+=this.vx*dt;this.z+=this.vz*dt;this.y+=this.vy*dt;this.yaw-=this.r*dt;
  let lo=-1e9;for(const w of this.w)lo=Math.max(lo,w.h);const mn=(this.w[0].h+this.w[1].h+this.w[2].h+this.w[3].h)/4+p.cg-p.trav*1.3;if(this.y<mn){this.y=mn;if(this.vy<0)this.vy*=-.1}
  if(this.settle>0){this.settle-=dt;this.vy*=.9;this.wp*=.9;this.wr*=.9}
  this.u=u;this.lat=v;this.ax+=(ax-this.ax)*dt*12;this.ay+=(ay-this.ay)*dt*12;this.air=ground?0:this.air+dt;this.rough+=(rough*(ground?1:0)-this.rough)*dt*20;this.off=off;this.scr+=(scr-this.scr)*dt*25;
 }
 walls(){const p=this.p,t=this.tr;t.locate(this.x,this.z,this.cl.i,this.cl);const c=this.cl;if(Math.abs(c.d)+3<Math.min(t.at(t.B[0],c.i),t.at(t.B[1],c.i)))return;
  const sn=Math.sin(this.yaw),cs=Math.cos(this.yaw),hl=p.len/2-.1,hw=p.wid/2-.05,o=this.tmp||(this.tmp={i:0,d:0});
  for(let k=0;k<4;k++){const oz=k<2?hl:-hl,ox=k%2?hw:-hw,x=this.x+sn*oz-cs*ox,z=this.z+cs*oz+sn*ox;t.locate(x,z,c.i,o);const sd=o.d>0?1:0,B=t.at(t.B[sd],o.i)+.12,pen=Math.abs(o.d)-B;if(pen<=0)continue;
   const tx=t.at(t.tx,o.i),tz=t.at(t.tz,o.i),g=sd?-1:1,nx=-tz*g,nz=tx*g;// inward normal
   this.x+=nx*pen;this.z+=nz*pen;const cvx=this.vx-this.r*(z-this.z)*1,cvz=this.vz+this.r*(x-this.x)*1;const vn=cvx*nx+cvz*nz;if(vn<0){const rx=x-this.x,rz=z-this.z,rn=rx*nz-rz*nx,im=1/(1/p.m+rn*rn/p.Iz),J=-vn*1.22*im;const vt=cvx*tx+cvz*tz,Jt=-Math.sign(vt)*Math.min(Math.abs(vt)*im*.5,J*.32);
    this.kick(nx*J+tx*Jt,nz*J+tz*Jt,rx,rz);this.hit=Math.max(this.hit,-vn)}}}
 kick(jx,jz,rx,rz){this.vx+=jx/this.p.m;this.vz+=jz/this.p.m;this.r=clamp(this.r+(rx*jz-rz*jx)/this.p.Iz*.7,-3,3)}
}

// Simple robot driver used for testing, for the cool-down lap and for the attract mode
export function autopilot(c,prof,k=1,off=0){const t=c.tr,u=Math.max(4,c.u),la=clamp(6+u*(t.dirt?.42:.36),7,40)/t.ds,f=c.cl.i+la,o=t.pos(f,t.at(t.line,f)+off,{});const dx=o.x-c.x,dz=o.z-c.z,sn=Math.sin(c.yaw),cs=Math.cos(c.yaw),fw=dx*sn+dz*cs,rt=-dx*cs+dz*sn,an=Math.atan2(rt,fw);
 const need=2*Math.sin(an)/Math.hypot(dx,dz);c.inp.steer=clamp(need/steerLimit(c,u)*1.15,-1,1);const vt=t.at(prof,c.cl.i+Math.max(1.5,u*.10/t.ds))*k,e=vt-u;c.inp.gas=clamp(e*.6+.25,0,1);c.inp.brake=e<-.7?clamp(-e*.35,0,1):0;if(c.inp.brake>.05)c.inp.gas=0}
