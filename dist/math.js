// Pure gameplay math: no renderer dependency. x/z is the logical ground plane.
export const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
export function normalize(x,z){const n=Math.hypot(x,z);return n?{x:x/n,z:z/n}:{x:0,z:0};}
export function inSector(origin,target,facing,range=3.1,minDot=.25){const dx=target.x-origin.x,dz=target.z-origin.z,n=Math.hypot(dx,dz);return n<=range&&(n<1e-6||(dx*facing.x+dz*facing.z)/n>=minDot);}
export function bendHeight(x,y,z,cx,cz,k){return y-k*((x-cx)**2+(z-cz)**2);}
// Visual gravity follows the normal of the bent ground; logical x/z stays flat.
export function surfaceNormal(dx,dz,k){const x=2*k*dx,z=2*k*dz,n=Math.hypot(x,1,z);return[x/n,1/n,z/n];}
export function surfaceMeshPoint(x,y,z,cx,cz,k){const dx=x-cx,dz=z-cz,n=surfaceNormal(dx,dz,k);return[x+n[0]*y,-k*(dx*dx+dz*dz)+n[1]*y,z+n[2]*y];}
export function surfaceSpriteAxes(x,z,cx,cz,k){const up=surfaceNormal(x-cx,z-cz,k),right=[up[1]*.78-up[2]*.625,-up[0]*.78,up[0]*.625],n=Math.hypot(...right);return{up,right:n>1e-6?right.map(v=>v/n):[1,0,0]};}
// Sweep a character circle along the complete displacement, then slide along contacts.
// Collision stays in the logical ground plane; camera curvature never enters physics.
export function resolveMove(p,dx,dz,obstacles,bound=79){
 const out={x:p.x,z:p.z},skin=1e-5;
 if(![p.x,p.z,dx,dz].every(Number.isFinite))return out;
 let rx=dx,rz=dz;
 for(let contact=0;contact<5&&Math.hypot(rx,rz)>1e-8;contact++){
  let hit=null,tHit=1;const a=rx*rx+rz*rz;
  for(const o of obstacles){
   const radius=o.r+.42,x=out.x-o.x,z=out.z-o.z;
   if(Math.abs(x)>Math.abs(rx)+radius||Math.abs(z)>Math.abs(rz)+radius)continue;
   const c=x*x+z*z-radius*radius,b=x*rx+z*rz;
   // Legacy records can start exactly on a contact. Allow outward/tangent travel.
   if(c<=skin){if(b>=-skin)continue;const n=Math.hypot(x,z)||1;if(tHit>0){tHit=0;hit={x:x/n,z:z/n};}continue;}
   if(b>=0)continue;const discriminant=b*b-a*c;if(discriminant<0)continue;
   const t=(-b-Math.sqrt(discriminant))/a;if(t<0||t>tHit)continue;
   const nx=x+rx*t,nz=z+rz*t,n=Math.hypot(nx,nz);tHit=t;hit={x:nx/n,z:nz/n};
  }
  if(!hit){out.x+=rx;out.z+=rz;break;}
  const travel=Math.max(0,tHit-skin/Math.sqrt(a));out.x+=rx*travel;out.z+=rz*travel;
  rx*=1-travel;rz*=1-travel;const inward=rx*hit.x+rz*hit.z;
  if(inward<0){rx-=hit.x*inward;rz-=hit.z*inward;}
 }
 out.x=clamp(out.x,-bound,bound);out.z=clamp(out.z,-bound,bound);return out;
}

// Transient velocity is deliberately kept outside player/save objects.
export class CharacterMotor{
 constructor(){this.vx=0;this.vz=0;this.position=null;}
 stop(p){this.vx=this.vz=0;this.position=p?{x:p.x,z:p.z}:null;}
 move(p,input,dt,{speed=6.2,dashing=false,obstacles=[],bound=79}={}){
  dt=clamp(Number.isFinite(dt)?dt:0,0,.15);
  if(this.position&&distance(this.position,p)>.001)this.stop(p);
  const direction=normalize(input.x,input.z),moving=!!(direction.x||direction.z);
  let dx,dz;
  if(dashing){this.vx=this.vz=0;dx=direction.x*speed*dt;dz=direction.z*speed*dt;}
  else{
   const tx=direction.x*speed,tz=direction.z*speed;
   const reversing=moving&&this.vx*tx+this.vz*tz<0,rate=!moving?48:reversing?56:40;
   const decay=Math.exp(-rate*dt),integral=(1-decay)/rate;
   dx=tx*dt+(this.vx-tx)*integral;dz=tz*dt+(this.vz-tz)*integral;
   this.vx=tx+(this.vx-tx)*decay;this.vz=tz+(this.vz-tz)*decay;
   if(Math.hypot(this.vx,this.vz)<.001)this.vx=this.vz=0;
  }
  const out=resolveMove(p,dx,dz,obstacles,bound);
  // Discard inward velocity at contacts rather than accumulating pressure/jitter.
  if(dt>0&&(Math.abs(out.x-p.x-dx)>1e-5||Math.abs(out.z-p.z-dz)>1e-5)){
   this.vx=(out.x-p.x)/dt;this.vz=(out.z-p.z)/dt;
  }
  this.position={...out};return out;
 }
}

// One bounded 60 Hz simulation clock for every chapter, independent of display Hz.
export class FixedStepClock{
 constructor({step=1/60,maxSteps=8}={}){this.step=step;this.maxSteps=maxSteps;this.accumulator=0;this.dropped=0;}
 advance(elapsed,tick){
  const elapsedSeconds=Number.isFinite(elapsed)?Math.max(0,elapsed):0;
  const dt=Math.min(elapsedSeconds,.15);
  this.dropped+=elapsedSeconds-dt;
  this.accumulator+=dt;
  let steps=0;while(this.accumulator+1e-10>=this.step&&steps<this.maxSteps){tick(this.step);this.accumulator=Math.max(0,this.accumulator-this.step);steps++;}
  if(this.accumulator>=this.step){const discard=Math.floor(this.accumulator/this.step)*this.step;this.dropped+=discard;this.accumulator-=discard;}
  return{dt,steps,alpha:clamp(this.accumulator/this.step,0,1)};
 }
}

// Keep rendering on its own cadence while fixed simulation steps still run on every visible frame.
export class RenderCadence{
 constructor(){this.rate=0;this.next=0;this.last=-Infinity;}
 take(now,rate){
  const interval=1000/rate,idle=now-this.last>250;
  if(idle||rate!==this.rate){this.rate=rate;this.next=now;}
  if(now+.05<this.next)return 0;
  this.next+=interval*(1+Math.floor((now+.05-this.next)/interval));
  const dt=idle?interval/1000:clamp((now-this.last)/1000,.001,.15);
  this.last=now;
  return dt;
 }
}

export function runVisibleFrames(onFrame){
 let scheduled=null,previous=null;
 function frame(now){
  scheduled=null;
  if(document.hidden)return;
  const elapsed=previous===null?0:(now-previous)/1000;
  previous=now;
  onFrame(now,elapsed);
  if(!document.hidden)scheduled=requestAnimationFrame(frame);
 }
 function visibility(){
  if(document.hidden){
   if(scheduled!==null)cancelAnimationFrame(scheduled);
   scheduled=null;previous=null;
  }else if(scheduled===null)scheduled=requestAnimationFrame(frame);
 }
 document.addEventListener('visibilitychange',visibility);
 visibility();
}

// Expose bounded, read-only DOM measurements only in an explicitly isolated QA frame.
export function motionTelemetry(canvas,player,pose,clock){
 if(!canvas?.ownerDocument?.documentElement?.dataset.qaScope)return;
 for(const [key,value] of Object.entries({logicalX:player.x,logicalZ:player.z,renderX:pose.x,renderZ:pose.z,frame:pose.frame,passing:Number(pose.passing),turn:pose.turn,dashBlend:pose.dashBlend,cameraX:pose.cameraX,cameraZ:pose.cameraZ,gait:pose.gait,droppedTime:clock.dropped}))canvas.dataset[key]=value.toFixed(6);
}
export function seeded(seed=9273){return()=>{seed=(Math.imul(seed,1664525)+1013904223)|0;return(seed>>>0)/4294967296;};}

// Presentation only: interpolate fixed simulation steps; never mutate collision or save data.
export class MotionPresenter{
 constructor(p){this.previous={x:p.x,z:p.z};this.camera={x:p.x,z:p.z};this.followTarget=null;this.rendered={x:p.x,z:p.z};this.phase=0;this.gait=0;this.dashBlend=0;this.back=p.face?.z<-.2;this.turn=this.back?1:0;this.clock=0;}
 capture(p){this.previous={x:p.x,z:p.z};}
 reset(p){this.previous={x:p.x,z:p.z};Object.assign(this.camera,{x:p.x,z:p.z});this.followTarget=null;this.rendered.x=p.x;this.rendered.z=p.z;this.gait=0;this.phase=0;this.dashBlend=0;this.back=p.face?.z<-.2;this.turn=this.back?1:0;}
 sample(p,alpha=1,dt=1/60,{frozen=false,dashing=false}={}){
  dt=clamp(Number.isFinite(dt)?dt:0,0,.15);alpha=clamp(Number.isFinite(alpha)?alpha:1,0,1);
  if(distance(this.previous,p)>8||distance(this.camera,p)>16)this.reset(p);
  const x=frozen?p.x:this.previous.x+(p.x-this.previous.x)*alpha,z=frozen?p.z:this.previous.z+(p.z-this.previous.z)*alpha;
  const speed=frozen?0:distance(p,this.previous)*60;
  this.gait+=(clamp(speed/6.2,0,1)-this.gait)*(1-Math.exp(-18*dt));
  // Advance footfalls by visible ground travel, including interpolation between ticks.
  if(!frozen){
   this.clock+=dt;
   if(!dashing)this.phase+=Math.hypot(x-this.rendered.x,z-this.rendered.z)*1.45;
  }
  this.rendered.x=x;
  this.rendered.z=z;
  // During a reversal, finish the outgoing step before showing the opposite pose.
  const stepZ=p.z-this.previous.z;
  const reversing=!frozen && !dashing && Math.abs(stepZ)>.01 && stepZ*p.face?.z<0;
  if(!reversing){
   if(p.face?.z<-.28)this.back=true;else if(p.face?.z>.12)this.back=false;
  }
  this.turn+=((this.back?1:0)-this.turn)*(1-Math.exp(-24*dt));
  const movingTurn=this.gait>.12 && !dashing && !frozen;
  const showBack=movingTurn?this.turn>=.5:this.back;
  const turnWidth=movingTurn?1-.08*4*this.turn*(1-this.turn):1;
  // Integrate exponential follow over the target's path between rendered frames.
  // Sampling only the endpoint makes the camera lead farther at lower refresh rates.
  if(!this.followTarget)this.followTarget={x,z};
  const interval=12*dt;
  const follow=-Math.expm1(-interval);
  const travelWeight=interval>0?1-follow/interval:0;
  this.camera.x+=(this.followTarget.x-this.camera.x)*follow+(x-this.followTarget.x)*travelWeight;
  this.camera.z+=(this.followTarget.z-this.camera.z)*follow+(z-this.followTarget.z)*travelWeight;
  this.followTarget.x=x;
  this.followTarget.z=z;
  // One footfall per frame change. Keep the feet planted while the dash pose takes over.
  this.dashBlend+=((dashing&&!frozen?1:0)-this.dashBlend)*(1-Math.exp(-28*dt));
  const walk=this.gait*(1-this.dashBlend);
  const stride=Math.sin(this.phase*Math.PI),idle=Math.sin(this.clock*1.8);
  const passing=!frozen && !dashing && this.gait>.12 && this.phase%1>=.25 && this.phase%1<.75;
  return{x,z,passing,turn:this.turn,dashBlend:this.dashBlend,cameraX:this.camera.x,cameraZ:this.camera.z,frame:(this.gait>.12?Math.floor(this.phase)%2:0)+(showBack?2:0),bob:walk*Math.abs(stride)*.045+(1-this.gait)*idle*.012,width:turnWidth*(1+this.dashBlend*.055+Math.cos(this.phase*Math.PI*2)*walk*.009),height:1-(this.dashBlend*.04+Math.abs(stride)*walk*.012),gait:this.gait};
 }
}
export function perspective(fov,aspect,near,far){const f=1/Math.tan(fov/2),nf=1/(near-far);return new Float32Array([f/aspect,0,0,0,0,f,0,0,0,0,(far+near)*nf,-1,0,0,2*far*near*nf,0]);}
export function lookAt(eye,target){let z=[eye[0]-target[0],eye[1]-target[1],eye[2]-target[2]],n=Math.hypot(...z);z=z.map(v=>v/n);let x=[z[2],0,-z[0]];n=Math.hypot(...x);x=x.map(v=>v/n);const y=[z[1]*x[2]-z[2]*x[1],z[2]*x[0]-z[0]*x[2],z[0]*x[1]-z[1]*x[0]];return new Float32Array([x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-x.reduce((s,v,i)=>s+v*eye[i],0),-y.reduce((s,v,i)=>s+v*eye[i],0),-z.reduce((s,v,i)=>s+v*eye[i],0),1]);}

