import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {TIDE_SAVE_KEY,TIDE_INITIAL,decodeTide,boatAction,tickBoat,boatPosition,BOAT_SECONDS,harborTideVisual,harborObjectiveText} from '../dist/tide.js';
import {journeySummary} from '../dist/late-state.js';
import {BELROK_CLUE} from '../dist/belrok.js';
const initial=()=>structuredClone(TIDE_INITIAL);
const ready=()=>({...initial(),introduced:true,observations:[true,true,true]});
test('harbor main objective follows the gates regardless of optional pressure observations',()=>{
 const state={...initial(),introduced:true};
 assert.match(harborObjectiveText(state),/서쪽.*동쪽/);
 state.gates=[true,false];
 assert.match(harborObjectiveText(state),/^동쪽/);
 state.gates=[false,true];
 assert.match(harborObjectiveText(state),/^서쪽/);
 state.gates=[true,true];
 assert.match(harborObjectiveText(state),/보행교/);
 state.observations.fill(true);
 assert.match(harborObjectiveText(state),/보행교/);
});
test('harbor display eases the bridge and carries current highlights through a reversal',()=>{
 const sealed=harborTideVisual('sealed'),moving=harborTideVisual('filling',sealed,.1);
 assert(moving.values[0]>sealed.values[0]&&moving.values[0]<.36);
 assert(moving.shutters[0]>0&&moving.shutters[0]<1);assert.equal(moving.shutters[1],0);
 const changed=harborTideVisual('circulation',moving,.1);
 assert(changed.values[3]>0&&changed.values[3]<1);
 assert(changed.shutters[0]>moving.shutters[0]&&changed.shutters[1]>0);
 assert(changed.phase[0]<moving.phase[0]&&changed.phase[1]>moving.phase[1]);
 assert.deepEqual(harborTideVisual('draining',changed,0),changed);
});
test('legacy tide saves migrate without losing main progress or aliasing defaults',()=>{
 const old={v:1,arrival:true,introduced:true,gates:[true,true],observations:[true,false,true],foregate:true};
 const a=decodeTide(old),b=decodeTide(old);a.boat.met=true;
 assert.equal(b.boat.met,false);assert.equal(TIDE_INITIAL.boat.met,false);assert.deepEqual(a.observations,old.observations);assert.equal(a.foregate,true);
});
test('hidden quest cannot skip discovery, safe repair, circulation or return',()=>{
 const s=initial();for(const a of ['chart','repair','launch','claim'])assert.equal(boatAction(s,a),false);
 boatAction(s,'meet');s.introduced=true;s.observations=[true,true,true];assert.equal(boatAction(s,'chart'),false);
 s.gates=[false,true];assert.equal(boatAction(s,'chart'),true);assert.equal(boatAction(s,'repair'),false);
 s.gates=[false,false];assert.equal(boatAction(s,'repair'),true);assert.equal(boatAction(s,'launch'),false);
 s.gates=[true,true];assert.equal(boatAction(s,'launch'),true);assert.equal(boatAction(s,'claim'),false);
 tickBoat(s,5);s.gates=[false,true];tickBoat(s,100);assert.equal(s.boat.elapsed,5);
 const loaded=decodeTide(JSON.stringify(s));loaded.gates=[true,true];assert.equal(tickBoat(loaded,100),true);
 assert.equal(loaded.boat.elapsed,BOAT_SECONDS);assert.equal(boatAction(loaded,'claim'),true);assert.equal(boatAction(loaded,'claim'),false);
 assert.deepEqual(decodeTide(JSON.stringify(loaded)),loaded);
});
test('boat follows a closed route with finite continuous positions',()=>{
 for(let t=0;t<=BOAT_SECONDS;t+=.05){const a=boatPosition(t),b=boatPosition(t+.01);assert(Object.values(a).every(Number.isFinite));assert(Math.hypot(a.x-b.x,a.z-b.z)<.06);}
 const a=boatPosition(0),b=boatPosition(BOAT_SECONDS);assert(Math.hypot(a.x-b.x,a.z-b.z)<1e-8);
});
test('invalid or fabricated boat rewards and timers are rejected',()=>{
 for(const boat of [null,{met:true,stage:'complete',elapsed:0},{met:false,stage:'charted',elapsed:0},{met:true,stage:'unknown',elapsed:2},{met:true,stage:'sailing',elapsed:Infinity}])assert.throws(()=>decodeTide({...ready(),boat}));
 assert.throws(()=>decodeTide({...initial(),boat:{met:true,stage:'complete',elapsed:14}}));
 const s=ready();s.boat={met:true,stage:'sailing',elapsed:2};s.gates=[true,true];tickBoat(s,NaN);tickBoat(s,-1);assert.equal(s.boat.elapsed,2);
});

// Execute the real chapter event handlers and render loop with only graphics/DOM stubbed.
function chapterBoot(saved,records={}){
 const read=p=>fs.readFileSync(new URL('../dist/'+p,import.meta.url),'utf8'),els=new Map(),storage=new Map(Object.entries(records)),events={};
 if(saved)storage.set(TIDE_SAVE_KEY,JSON.stringify(saved));
 for(const m of read('swaehae.html').matchAll(/id="([^"]+)"/g)){const classes=new Set();els.set(m[1],{textContent:'',style:{},classList:{add:s=>classes.add(s),remove:s=>classes.delete(s),toggle:(s,v)=>v?classes.add(s):classes.delete(s)},focus(){},classes});}
 const documentEvents=new Map();
 const doc={getElementById:id=>els.get(id),querySelectorAll:()=>[],addEventListener:(k,f)=>{
  if(!documentEvents.has(k))documentEvents.set(k,[]);
  documentEvents.get(k).push(f);
 }};
 let hostFocused=false;const timers=[];
 const box={console,structuredClone,Math,JSON,Number,Array,Object,Map,Set,document:doc,location:{},localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},performance:{now:()=>0},requestAnimationFrame:()=>1,cancelAnimationFrame(){},addEventListener:(k,f)=>events[k]=f,setTimeout:f=>timers.push(f),top:{document:{hasFocus:()=>hostFocused}}};box.window=box;box.parent=box;vm.createContext(box);
 const graphics='class Geometry{constructor(){this.data=[];}quad(){}tri(){}cone(){}ring(){}disc(){}}class Renderer{texture(k){return k;}upload(g){return g;}begin(){}mesh(){}drawDynamic(){}sprite(){}finish(){}}';
 const source=[read('backup-bridge.js'),read('math.js'),graphics,read('vfx.js'),read('art.js'),read('boss-models.js'),read('tide.js'),read('late-state.js'),read('belrok.js'),read('swaehae.js'),'this.qa={state:seaState,player:seaPlayer,boss:seaBoss,arena:()=>seaArena,attack:seaAttack,interact:seaInteract,advance:seaAdvance,tick:seaTick,draw:seaDraw,nearest:seaNearest,dialog:()=>seaDialog,pause:pauseSea};'].join('\n').replace(/^import .*;\r?\n/gm,'').replace(/\bexport /g,'');vm.runInContext(source,box);
 const close=()=>{let n=0;while(box.qa.dialog()&&n++<30)box.qa.advance();};
 return {a:box.qa,els,storage,close,location:box.location,key:key=>events.keydown({key,preventDefault(){}}),pagehide:()=>events.pagehide(),
  blur:(focused=false)=>{events.blur();hostFocused=focused;for(const run of timers.splice(0))run();},
  hide:()=>{doc.hidden=true;for(const listener of documentEvents.get('visibilitychange'))listener();},paused:()=>box.recommandSea.snapshot().paused,
  visit:(x,z)=>{box.qa.player.x=x;box.qa.player.z=z;box.qa.interact();}};
}

test('Swaehae resumes the harbor position and saves an outside checkpoint during combat',()=>{
 const s={...ready(),arrival:true,foregate:true,gates:[true,true]};
 const older=chapterBoot(s);
 assert.equal(older.a.player.z,10);
 older.visit(0,-32);
 older.close();
 assert(older.a.arena());
 older.pagehide();
 const resumed=chapterBoot(JSON.parse(older.storage.get(TIDE_SAVE_KEY)));
 assert.equal(resumed.a.player.z,-32);
 assert.equal(resumed.a.arena(),false);
 const invalid=chapterBoot({...s,player:{x:0,z:-54}});
 assert.equal(invalid.a.player.z,10);
 assert.equal(invalid.a.state.foregate,true);
});

test('the departure explains the next chapter before moving on, after the harbor story ends',()=>{
 const unfinished=chapterBoot({...initial(),arrival:true});
 unfinished.els.get('seaNextPlanet').onclick();
 assert.equal(unfinished.a.dialog(),null);
 const game=chapterBoot({...ready(),arrival:true,foregate:true,boss:{defeated:true,rewritten:true}});
 game.els.get('seaNextPlanet').onclick();
 assert.match(game.els.get('chapterText').textContent,/무명/);
 assert.equal(game.location.href,undefined);
 game.close();
 assert.equal(game.location.href,'mumyeong.html');
 assert.equal(decodeTide(game.storage.get(TIDE_SAVE_KEY)).boss.rewritten,true);
});

test('Swaehae launcher focus and arrival dialogue do not pause play; manual pause and hidden tabs do',()=>{
 const game=chapterBoot();
 assert.equal(game.els.get('chapterPause').disabled,true);
 game.key('Escape');assert.equal(game.paused(),false);
 game.blur(false);game.close();assert.equal(game.paused(),false);
 assert.equal(game.els.get('chapterPause').disabled,false);
 game.key('w');game.blur(true);game.a.tick(.1);assert.equal(game.a.player.z,10);
 assert.equal(game.paused(),false);
 game.a.pause();game.blur(true);assert.equal(game.paused(),true);
 game.a.pause();game.hide();assert.equal(game.paused(),true);
});

test('Swaehae resumes the last valid save and keeps the damaged primary for recovery',()=>{
 const raw=JSON.stringify({...ready(),arrival:true,foregate:true,boss:{defeated:true,rewritten:true}});
 const game=chapterBoot(null,{[TIDE_SAVE_KEY]:'damaged primary',[TIDE_SAVE_KEY+'.backup']:raw});
 assert.equal(game.a.state.boss.rewritten,true);
 assert.equal(journeySummary(key=>game.storage.get(key)).sea,true);
 game.blur(true);game.a.draw();
 assert.equal(game.storage.get(TIDE_SAVE_KEY+'.unreadable'),'damaged primary');
 assert.equal(game.storage.get(TIDE_SAVE_KEY+'.backup'),raw);
 assert.equal(game.storage.get(TIDE_SAVE_KEY),raw);
 assert.match(game.els.get('chapterSaveNotice').textContent,/이전 자동 저장/);
});

test('Swaehae never replaces unreadable saves after a new arrival dialogue',()=>{
 const game=chapterBoot(null,{[TIDE_SAVE_KEY]:'damaged primary',[TIDE_SAVE_KEY+'.backup']:'damaged backup'});
 const before=[...game.storage];
 game.close();game.blur(true);game.a.draw();
 assert.deepEqual([...game.storage],before);
 assert.match(game.els.get('chapterSaveNotice').textContent,/저장하지 않습니다/);
});

test('the dock worker describes daily life without completing a gate objective',()=>{
 const game=chapterBoot({...initial(),arrival:true});
 game.visit(8,11);assert.match(game.a.dialog().lines[0],/부두마다 다른 색 등을/);
 game.close();
 assert.equal(game.a.state.introduced,false);
 assert.deepEqual([...game.a.state.gates],[false,false]);
});

test('the dock board remains in the journal after loading its save',()=>{
 const game=chapterBoot({...initial(),arrival:true});game.visit(11.4,9);
 assert.match(game.a.dialog().title,/등불 교대표/);assert.equal(game.a.state.dockLogRead,false);
 game.close();const resumed=chapterBoot(game.a.state);
 resumed.els.get('chapterJournal').onclick();assert(resumed.a.dialog().lines.some(line=>line.includes('안개가 두꺼운 날')));
 assert.equal(resumed.a.state.introduced,false);
 resumed.close();resumed.visit(8,11);assert.match(resumed.a.dialog().lines[0],/맨 아래 홈이 제 몫/);
});

test('boss strategy stays behind the completed hidden quest in both arrival and NPC dialogue',()=>{
 const s={...ready(),arrival:true,gates:[true,true]};
 const normal=chapterBoot(s);normal.visit(0,-32);
 const arrival=normal.a.dialog().lines.join('\n');
 for(const answer of['과압 방출 때 공격','정비 통로','정비 장치','가슴에서 물이','좁은 홈'])assert(!arrival.includes(answer),'unearned boss intelligence: '+answer);
 const town=chapterBoot(s);town.visit(4,3);assert(!town.a.dialog().lines.join('\n').includes('좁은 홈'));
 const earned={...s,boat:{met:true,stage:'complete',elapsed:14}};
 const informed=chapterBoot(earned);informed.visit(0,-32);assert(informed.a.dialog().lines.includes(BELROK_CLUE)||informed.a.dialog().lines.some(l=>l.endsWith(BELROK_CLUE)));
 const informedTown=chapterBoot(earned);informedTown.visit(4,3);assert(informedTown.a.dialog().lines.includes(BELROK_CLUE));
});
test('real chapter: discover, repair, launch, pause, reload, return and claim once',()=>{
 const h=chapterBoot({...ready(),arrival:true}),s=h.a.state;
 h.visit(-8.5,-12);assert.equal(h.a.dialog(),null); // hidden before Do-ha
 h.visit(-6,9);h.close();assert.equal(s.boat.met,true);
 s.gates=[false,true];h.visit(-8.5,-12);h.close();assert.equal(s.boat.stage,'charted');
 h.visit(-8.5,-12);h.close();assert.equal(s.boat.stage,'charted');
 s.gates=[false,false];h.visit(-8.5,-12);h.close();assert.equal(s.boat.stage,'repaired');
 s.gates=[true,true];h.visit(-4.7,13);h.close();assert.equal(s.boat.stage,'sailing');
 h.a.tick(4);h.blur();h.a.tick(4);assert.equal(s.boat.elapsed,4);h.a.draw();
 const resumed=chapterBoot(JSON.parse(h.storage.get('recommand-swaehae-v1')));assert.equal(resumed.a.state.boat.elapsed,4); // blur saves mid-voyage progress
 const midway=chapterBoot(JSON.parse(JSON.stringify(s)));midway.a.tick(10);assert.equal(midway.a.state.boat.stage,'returned');
 midway.visit(-6,9);midway.close();assert.equal(midway.a.state.boat.stage,'complete');midway.a.draw();assert.match(midway.els.get('boatProgress').textContent,/물길의 기억/);
 midway.visit(-6,9);midway.close();assert.equal(midway.a.state.boat.stage,'complete');
 midway.visit(0,-32);assert(midway.a.dialog().lines.some(x=>x.includes('물길의 기억이 겹친다')));
});
test('chapter fight pauses, death keeps hidden progress and victory resumes into the ending',()=>{
 const saved={...ready(),arrival:true,foregate:true,gates:[true,true],boat:{met:true,stage:'complete',elapsed:14}};
 const h=chapterBoot(saved);h.visit(0,-32);h.close();assert.equal(h.a.arena(),true);h.a.draw();h.a.tick(.1);const t=h.a.boss.time;h.a.pause();const beforeDash=h.a.boss.dash;h.key('k');assert.equal(h.a.boss.dash,beforeDash);h.a.tick(.1);assert.equal(h.a.boss.time,t);h.key('Escape');h.key('k');assert(h.a.boss.dashing>0);
 h.a.boss.hero=0;h.a.tick(.1);assert.equal(h.a.arena(),false);h.close();assert.equal(h.a.state.boat.stage,'complete');
 h.visit(0,-32);h.close();assert.equal(h.a.boss.hero,100);h.a.boss.phase='open';h.a.boss.hp=18;h.a.player.x=0;h.a.player.z=-51;h.a.player.face={x:0,z:-1};h.a.attack('slash');h.a.tick(.02);assert.equal(h.a.state.boss.defeated,true);h.a.draw();
 const resumed=chapterBoot(JSON.parse(h.storage.get('recommand-swaehae-v1')));resumed.visit(0,-32);resumed.close();assert.equal(resumed.a.boss.hp,0);resumed.visit(0,-51);assert(resumed.a.dialog().lines.some(x=>x.includes('돌아올 길을 지켜라')));resumed.close();assert.equal(resumed.a.state.boss.rewritten,true);assert.equal(resumed.a.arena(),false);resumed.a.draw();assert.match(resumed.els.get('chapterObjective').textContent,/쇄해 1막 완료/);assert.equal(JSON.parse(resumed.storage.get('recommand-swaehae-v1')).boss.rewritten,true);
});
test('practice fight preserves the completed ending and hidden reward',()=>{
 const h=chapterBoot({...ready(),arrival:true,foregate:true,gates:[true,true],boat:{met:true,stage:'complete',elapsed:14},boss:{defeated:true,rewritten:true}});h.a.draw();h.els.get('seaPractice').onclick();assert.equal(h.a.arena(),true);assert.equal(h.a.boss.hp,360);h.a.boss.hero=0;h.a.tick(.02);h.close();assert.equal(h.a.state.boss.rewritten,true);assert.equal(h.a.state.boat.stage,'complete');
});
