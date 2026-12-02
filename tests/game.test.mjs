import test from 'node:test';import assert from 'node:assert/strict';import {boot,move,close} from './harness.mjs';import {decode,snapshot} from '../dist/save.js';import {canOfferSurvey,beginPulseSequence,advancePulseSequence,BOSS} from '../dist/content.js';
function begin(h){h.a.start();move(h.a,h.a.npc);h.a.interact();close(h.a);}
function seal(h,i){for(const e of h.a.enemies.filter(e=>e.id>=i*3&&e.id<i*3+3))h.a.damageEnemy(e,999);move(h.a,h.a.seals[i]);h.a.interact();close(h.a);}
function end(h){begin(h);for(let i=0;i<3;i++)seal(h,i);h.a.damageEnemy(h.a.enemies.find(e=>e.id===99),999);move(h.a,{x:13,z:-69});h.a.interact();close(h.a);}
test('NPC dialogue starts quest and live guardians prevent seal activation',()=>{const h=boot();begin(h);assert.equal(h.a.state().quest,1);move(h.a,h.a.seals[0]);h.a.interact();assert(!h.a.state().seals[0]);});
test('all main, optional, and hidden interaction points are physically reachable',()=>{const{a}=boot(),queue=[[0,7]],seen=new Set(['0,7']);for(let i=0;i<queue.length;i++){const[x,z]=queue[i];for(const[dx,dz]of[[1,0],[-1,0],[0,1],[0,-1]]){const nx=x+dx,nz=z+dz,k=nx+','+nz;if(Math.abs(nx)>79||Math.abs(nz)>79||seen.has(k)||a.obstacles.some(o=>Math.hypot(nx-o.x,nz-o.z)<=o.r+.42))continue;seen.add(k);queue.push([nx,nz]);}}for(const p of[a.npc,a.SCOUT,a.OLD_SURVEY,...a.ECHO_SITES,...a.memories,...a.seals,a.fracture,{x:13,z:-69}])assert(queue.some(([x,z])=>Math.hypot(x-p.x,z-p.z)<(p===a.fracture?1.3:3.8)));});
test('hidden branch absent until four discoveries and choice DOM has no leftovers',()=>{const h=boot(),{a}=h;end(h);assert.equal(h.get('choices').children.length,2);h.get('choices').children[1].click();assert.equal(h.get('choices'),null);move(a,a.fracture);a.updateHUD();assert.equal(h.get('interact').style.display,'none');for(const p of a.memories){move(a,p);a.interact();close(a);}move(a,a.npc);a.interact();close(a);move(a,a.fracture);a.interact();close(a);move(a,{x:13,z:-69});a.interact();close(a);assert.equal(h.get('choices').children.length,3);h.get('choices').children[1].click();close(a);assert.equal(a.state().ending,'rewrite');assert(a.restore());assert.equal(h.get('choices'),null);});
test('baseline ending is complete and can be reconsidered',()=>{const h=boot();end(h);h.get('choices').children[0].click();close(h.a);assert.equal(h.a.state().ending,'preserve');assert(h.a.restore());});

test('a guardian defeated away from home can be investigated at its saved death position',()=>{
 const h=boot(),{a}=h;begin(h);for(let i=0;i<3;i++)seal(h,i);
 const b=a.enemies.find(e=>e.id===99);Object.assign(b,{x:-3,z:-62});a.damageEnemy(b,999);
 Object.assign(a.player,{x:-3,z:-60});a.save();assert(a.restore());a.updateHUD();
 assert.match(h.get('interact').textContent,/수호자의 기억/);
 a.interact();assert(a._dialog());close(a);assert.equal(h.get('choices').children.length,2);
 assert.equal(a.state().complete,false);
});
test('special quest needs three preconditions (all combinations)',()=>{for(let i=0;i<8;i++)assert.equal(canOfferSurvey({seals:[!!(i&1)],surveyRecord:!!(i&2),anomaly:!!(i&4)}),i===7);});
test('special quest is not offered normally; changed world creates an optional offer',()=>{const h=boot(),{a}=h;begin(h);move(a,a.SCOUT);a.interact();close(a);assert.equal(a.state().sidequest,0);assert.equal(h.get('choices'),null);move(a,a.OLD_SURVEY);a.interact();close(a);move(a,a.ECHO_SITES[0]);a.interact();close(a);assert(!a.state().anomaly);seal(h,0);move(a,a.ECHO_SITES[0]);a.interact();close(a);assert(a.state().anomaly);move(a,a.SCOUT);a.interact();close(a);assert(!h.get('dialog').classList.contains('hidden'));h.get('choices').children[1].click();assert.equal(a.state().sidequest,0);a.interact();close(a);h.get('choices').children[0].click();for(const p of [...a.ECHO_SITES].reverse()){move(a,p);a.interact();close(a);}move(a,a.SCOUT);a.interact();close(a);assert(a.state().intel);assert(a.journal().some(e=>e.lines.includes(BOSS.intelligence)));assert(a.restore());assert(a.state().intel);});
test('observing before reading the record does not permanently miss the special quest',()=>{const h=boot();begin(h);seal(h,0);move(h.a,h.a.ECHO_SITES[0]);h.a.interact();close(h.a);assert(!canOfferSurvey(h.a.state()));move(h.a,h.a.OLD_SURVEY);h.a.interact();close(h.a);assert(canOfferSurvey(h.a.state()));});
test('boss executes exactly three expanding pulses and opens a recovery window',()=>{const e={};beginPulseSequence(e);const r=[];for(let i=0;i<200;i++)advancePulseSequence(e,1/60,x=>r.push(x));assert.deepEqual(r,[4.2,5.2,6.4]);assert.equal(e.cd,2.8);assert(!e.sequence);});
test('the guardian alternates a full third pulse with a band that leaves the center safe',()=>{
 for(const [cycle,inside,hp] of [[1,2,84],[2,2,100],[2,5,84],[2,7,100]]){
  const h=boot(),{a}=h;begin(h);
  for(let i=0;i<3;i++)seal(h,i);
  const boss=a.enemies.find(e=>e.id===99);
  Object.assign(a.player,{x:boss.x,z:boss.z+inside,hp:100,inv:0});
  boss.pulseCycles=cycle-1;beginPulseSequence(boss);boss.pulse=2;boss.wind=.01;
  a.tick(1/60);
  assert.equal(a.player.hp,hp);
 }
});
test('boss pulse cancellation does not continue after player respawn',()=>{const e={};beginPulseSequence(e);let n=0;advancePulseSequence(e,5,()=>{n++;e.sequence=false;});assert.equal(n,1);});
test('basic attack is directional and respects cooldown',()=>{const{a}=boot();a.start();const[e,f]=a.enemies;e.x=0;e.z=5;f.x=0;f.z=9;a.action('attack');assert(e.hp<48);assert.equal(f.hp,48);const hp=e.hp;a.action('attack');assert.equal(e.hp,hp);});
test('dormant boss cannot be damaged',()=>{const{a}=boot();a.start();const b=a.enemies.find(e=>e.id===99);move(a,b);a.action('skill');assert.equal(b.hp,b.max);});
test('invulnerability prevents repeat hits; death stops dash and retains progress',()=>{const{a}=boot();a.start();a.action('dash');a.takeDamage(20);assert.equal(a.player.hp,100);a.tick(.3);a.takeDamage(20);a.takeDamage(20);assert.equal(a.player.hp,80);a.tick(.9);a.player.dashTime=.1;a.takeDamage(999);assert.equal(a.player.hp,100);assert.equal(a.player.dashTime,0);assert.equal(a.player.z,7);});
test('guardian defeat saves a safe nearby retry point and keeps altar progress',()=>{
 const h=boot(),{a}=h;begin(h);
 for(let i=0;i<3;i++)seal(h,i);
 const boss=a.enemies.find(e=>e.id===99),earned=a.player.xp;
 Object.assign(a.player,{x:boss.home.x,z:boss.home.z+3,hp:BOSS.damage,inv:0});
 boss.hp=40;
 beginPulseSequence(boss);boss.wind=.01;
 a.tick(1/60);
 const rest={x:a.player.x,z:a.player.z};
 const distance=Math.hypot(rest.x-boss.home.x,rest.z-boss.home.z);
 assert(distance>18&&distance<20);
 assert(a.obstacles.every(o=>Math.hypot(rest.x-o.x,rest.z-o.z)>o.r+.42));
 assert.equal(a.player.hp,100);assert.equal(a.player.xp,earned);
 assert.equal(boss.hp,boss.max);assert.equal(boss.sequence,false);
 assert(a.state().seals.every(Boolean));assert(!a.state().boss);
 assert(a.restore());assert.equal(a.player.x,rest.x);assert.equal(a.player.z,rest.z);
 // A save can restore a guardian near the rest point from a previous encounter.
 Object.assign(boss,{x:rest.x+3,z:rest.z});
 beginPulseSequence(boss);boss.wind=.01;
 for(let i=0;i<1800;i++)a.tick(1/60);
 assert.equal(a.player.hp,100);assert(Math.hypot(boss.x-boss.home.x,boss.z-boss.home.z)<=.25);
 Object.assign(a.player,{x:boss.x,z:boss.z+3,inv:0});
 for(let i=0;i<180;i++)a.tick(1/60);
 assert(a.player.hp<100);
});
test('saving preserves living enemies and corrupted primary falls back to backup',()=>{const h=boot(),{a}=h;a.start();a.damageEnemy(a.enemies[0],20);a.save();a.player.x=2;a.save();h.storage.set('recommand-save-v1','bad');assert(a.restore());assert.equal(a.enemies[0].hp,28);});
test('failed restore is atomic',()=>{const h=boot();h.a.start();const before=JSON.stringify(h.a.state());h.storage.set('recommand-save-v1','{}');h.storage.set('recommand-save-v1.backup','{}');assert(!h.a.restore());assert.equal(JSON.stringify(h.a.state()),before);});
test('new game confirmation protects prior saves',()=>{const h=boot();h.storage.set('recommand-save-v1','existing');h.confirm(false);h.get('start').click();assert.equal(h.storage.get('recommand-save-v1'),'existing');assert(!h.get('overlay').classList.contains('hidden'));});
test('storage failure does not prevent movement or rendering',()=>{const h=boot();h.failStorage(true);h.a.start();h.emit('w');h.frames(30);h.emit('w','keyup');assert(h.a.player.z<7);h.a.draw();});
test('keyboard travel is frame-rate independent; pause clears held input',()=>{const run=f=>{const h=boot();h.a.start();h.emit('w');h.frames(f,1/f);h.emit('w','keyup');return h;};const a=run(30),b=run(60);assert(Math.abs(a.a.player.z-b.a.player.z)<.12);b.get('pause').click();const z=b.a.player.z;b.emit('w');b.frames(10);assert.equal(b.a.player.z,z);b.get('pause').click();b.frames(3);assert.equal(b.a.player.z,z);});
test('study panel cannot advance underlying dialogue',()=>{const h=boot();h.a.start();move(h.a,h.a.npc);h.a.interact();h.a.setStudy(true);h.a.action('interact');assert.equal(h.a._dialog().index,0);});
test('journal replays without duplicating records',()=>{const h=boot();begin(h);const n=h.a.journal().length;h.get('journal').click();close(h.a);assert.equal(h.a.journal().length,n);});
test('corrupt values and impossible flags are rejected',()=>{const{a}=boot(),base=()=>snapshot(a.state(),a.player,a.enemies,[]);for(const mutate of[s=>s.player.hp=NaN,s=>s.player.x=80,s=>s.state.memories=[true],s=>s.state.boss=true,s=>s.state.sidequest=1,s=>s.enemies.pop(),s=>s.enemies[1].id=s.enemies[0].id,s=>s.journal=[{name:'x',lines:[null]}]]){const s=base();mutate(s);assert.throws(()=>decode(s,a.enemies));}});
test('legacy saves migrate without granting discoveries',()=>{const{a}=boot();const s={v:1,state:{quest:0,seals:[false,false,false],memories:[false,false],boss:false,complete:false},player:{x:0,z:7,hp:100,xp:0},dead:[0]};const d=decode(s,a.enemies);assert.equal(d.enemies[0].hp,0);assert(!d.state.fracture);assert(!d.state.anomaly);});

