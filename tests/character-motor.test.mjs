import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {CharacterMotor,FixedStepClock,RenderCadence,resolveMove,runVisibleFrames} from '../dist/math.js';

test('render cadence limits 165 Hz without changing fixed simulation steps',()=>{
 for(const rate of [10,30,60]){
  const render=new RenderCadence(),simulation=new FixedStepClock();
  let frames=0,ticks=0;
  for(let i=0;i<1650;i++){
   simulation.advance(1/165,()=>ticks++);
   if(render.take(i*1000/165,rate))frames++;
  }
  assert.equal(frames,rate*10);
  assert.equal(ticks,600);
  assert(render.take(20000,rate)<=.1);
 }
});

test('hiding the page cancels the visible frame loop and resumes without a catch-up step',()=>{
 const pending=new Map(),frames=[];
 let id=0,onVisibility;
 const document={hidden:false,addEventListener:(event,callback)=>{assert.equal(event,'visibilitychange');onVisibility=callback;}};
 const context={document,onFrame:(now,dt)=>frames.push([now,dt]),requestAnimationFrame:callback=>{
  pending.set(++id,callback);return id;
 },cancelAnimationFrame:id=>pending.delete(id)};
 vm.runInNewContext('('+runVisibleFrames.toString()+')(onFrame)',context);
 const step=now=>{
  assert.equal(pending.size,1);
  const [id,callback]=pending.entries().next().value;
  pending.delete(id);callback(now);
 };
 step(10);step(30);
 document.hidden=true;onVisibility();assert.equal(pending.size,0);
 document.hidden=false;onVisibility();onVisibility();
 step(60000);step(60020);
 assert.deepEqual(frames,[[10,0],[30,.02],[60000,0],[60020,.02]]);
});

test('swept circle cannot tunnel through a thin obstacle at dash speed',()=>{
 const p=resolveMove({x:-5,z:0},10,0,[{x:0,z:0,r:.15}]);
 assert(p.x<-.57);assert(p.x>-.571);assert.equal(p.z,0);
});
test('contact sliding is symmetric and repeated pressure does not penetrate',()=>{
 const obstacles=[{x:0,z:0,r:1}],a=resolveMove({x:-2,z:-1},3,1,obstacles),b=resolveMove({x:2,z:-1},-3,1,obstacles);
 assert(Math.abs(a.x+b.x)<1e-9);assert(Math.abs(a.z-b.z)<1e-9);
 let p={x:-2,z:0};for(let i=0;i<100;i++)p=resolveMove(p,.2,0,obstacles);
 assert(p.x<=-1.42);assert(p.x>=-1.421);
});
test('motor accelerates promptly, brakes within a short distance, and resets on teleport',()=>{
 const m=new CharacterMotor(),p={x:0,z:0},input={x:1,z:0};
 Object.assign(p,m.move(p,input,1/60));assert(p.x>0&&p.x<6.2/60);
 for(let i=0;i<30;i++)Object.assign(p,m.move(p,input,1/60));assert(m.vx>6.19);
 const before=p.x;for(let i=0;i<30;i++)Object.assign(p,m.move(p,{x:0,z:0},1/60));
 assert(p.x-before<.14);assert.equal(m.vx,0);
 p.x=20;m.move(p,{x:0,z:0},1/60);assert.equal(m.vx,0);
 m.stop(p);assert.equal(m.vz,0);
});
test('shared fixed clock gives equal motion across 30, 60, 144 Hz and uneven frames',()=>{
 const run=frames=>{const m=new CharacterMotor(),clock=new FixedStepClock(),p={x:0,z:0};let ticks=0;
  for(const dt of frames)clock.advance(dt,step=>{Object.assign(p,m.move(p,{x:1,z:1},step));ticks++;});return{p,ticks};};
 const baseline=run(Array(60).fill(1/60));
 for(const frames of [Array(30).fill(1/30),Array(144).fill(1/144),Array.from({length:60},(_,i)=>i%2?.025:1/120)]){
  const r=run(frames);assert.equal(r.ticks,60);assert(Math.hypot(r.p.x-baseline.p.x,r.p.z-baseline.p.z)<1e-9);
 }
});
test('hitch recovery bounds simulation work and preserves interpolation remainder',()=>{
 const clock=new FixedStepClock();let ticks=0;const first=clock.advance(.149,()=>ticks++);
 assert.equal(ticks,8);assert(first.alpha>0&&first.alpha<1);const r=clock.advance(2,()=>ticks++);
 assert.equal(r.steps,8);assert(clock.dropped>0);assert(r.alpha>=0&&r.alpha<1);
});
test('dash keeps its configured speed and motion data never enters save objects',()=>{
 const m=new CharacterMotor(),p={x:0,z:0,hp:100},before=JSON.stringify(p);
 const next=m.move(p,{x:0,z:-1},1/60,{speed:22,dashing:true});
 assert.equal(next.z,-22/60);assert.equal(JSON.stringify(p),before);
});

test('long pauses account for all skipped time without running extra ticks',()=>{
 const clock=new FixedStepClock();
 const {steps,alpha}=clock.advance(5,()=>{});
 assert.equal(steps,8);
 assert(Math.abs(clock.dropped+steps*clock.step+alpha*clock.step-5)<1e-10);
});
