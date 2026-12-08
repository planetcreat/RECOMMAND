import test from 'node:test';import assert from 'node:assert/strict';
import {PROLOGUE,ARRIVAL_BRIEFINGS,BRIEFING_KEY,readBriefingSeen,pendingBriefing} from '../dist/briefing.js';
import {launcherHarness} from './launcher-harness.mjs';
import {boot} from './harness.mjs';
import {newLateState} from '../dist/late-state.js';
import {TIDE_INITIAL} from '../dist/tide.js';
import fs from 'node:fs';
test('first journey explains context and first objective before loading gameplay',()=>{
 const h=launcherHarness();h.buttons[0].onclick();const e=h.elements;assert(e.briefing.open);assert.equal(e.gameFrame.srcdoc,undefined);assert.equal(e.briefCount.textContent,'1 / 4');
 for(let i=0;i<3;i++)e.briefNext.onclick();assert.match(e.briefNext.textContent,/유온/);assert(e.briefing.open);e.briefNext.onclick();assert.equal(e.briefing.open,false);assert(e.gameFrame.srcdoc.includes('heroBack0'));assert.equal(h.storage.get('recommand-save-v1'),'existing-user-save');
 const seen=JSON.parse(h.storage.get(BRIEFING_KEY));assert(seen.intro&&seen.yuon);assert.equal(seen.swaehae,undefined);
});
test('chapter travel shows its own briefing, and replay leaves gameplay and saves in place',()=>{
 const h=launcherHarness();h.buttons[0].onclick();h.elements.briefSkip.onclick();const first=h.elements.gameFrame.srcdoc;
 h.events.message({source:h.elements.gameFrame.contentWindow,data:{type:'recommand-switch',chapter:'swaehae'}});assert(h.elements.briefing.open);assert.equal(h.elements.gameFrame.srcdoc,first);assert.match(h.elements.briefTitle.textContent,/쇄해/);h.elements.briefSkip.onclick();const sea=h.elements.gameFrame.srcdoc;
 const before=JSON.stringify([...h.storage]);h.elements.journeyHelp.onclick();assert(h.elements.journeyStory.open);h.elements.replayBriefing.onclick();assert(!h.elements.journeyStory.open);h.elements.briefNext.onclick();h.elements.briefBack.onclick();h.elements.briefSkip.onclick();assert.equal(h.elements.gameFrame.srcdoc,sea);assert.equal(JSON.stringify([...h.storage]),before);
});

test('journey recap reveals only validated outcomes from the active save scope',()=>{
 const h=launcherHarness({qaScope:'story-test'});
 const key='recommand-hwanseong-v1';
 const state={...newLateState('hwanseong'),arrived:true,relays:[true,true,true],boss:true,finalSignals:[true,true,true],ending:'guarded'};
 const view=()=>{h.elements.journeyHelp.onclick();const chapters=h.elements.journeyChapters.children;h.elements.closeJourneyStory.onclick();return Array.from(chapters,c=>Array.from(c.children,n=>n.textContent));};
 h.storage.set(key,JSON.stringify(state));
 assert.deepEqual(view().map(chapter=>chapter.length),[2,2,2,2]);
 h.storage.set('recommand-qa:story-test:'+key,'unreadable');
 h.storage.set('recommand-qa:story-test:'+key+'.backup',JSON.stringify(state));
 const before=JSON.stringify([...h.storage]);
 const chapters=view();
 assert.deepEqual(chapters.map(chapter=>chapter.length),[2,2,2,3]);
 assert.match(chapters[3][2],/최종 결정의 책임/);
 assert.equal(JSON.stringify([...h.storage]),before);
});

test('the primary journey button resumes a valid backup and never starts over if the record changes',()=>{
 const h=launcherHarness({qaScope:'resume-test'}),e=h.elements;
 const prefix='recommand-qa:resume-test:',key=prefix+'recommand-mumyeong-v1';
 h.storage.set(key,'unreadable');
 h.storage.set(key+'.backup',JSON.stringify({...newLateState('mumyeong'),arrived:true}));
 const before=JSON.stringify([...h.storage]);
 h.events.storage();
 assert.equal(e.playJourney.textContent,'무명 이어가기');
 e.playJourney.onclick();
 assert(!e.briefing.open);
 const clicks=[];
 e.gameFrame.contentDocument={documentElement:{dataset:{launchChapter:'mumyeong'}},getElementById:id=>({click:()=>clicks.push(id)})};
 const ready=()=>h.events.message({source:e.gameFrame.contentWindow,data:{type:'recommand-child-ready',chapter:'mumyeong'}});
 ready();ready();
 assert.deepEqual(clicks,['lateContinue']);
 assert.equal(JSON.stringify([...h.storage]),before);
});

test('the guided start advances after completion and checks the destination again before starting',()=>{
 const h=launcherHarness({qaScope:'route-test'}),e=h.elements;
 const prefix='recommand-qa:route-test:',key=prefix+'recommand-mumyeong-v1';
 assert.equal(e.playJourney.textContent,'여정 시작');
 h.storage.set(prefix+'recommand-swaehae-v1',JSON.stringify({...TIDE_INITIAL,arrival:true,introduced:true,foregate:true,boss:{defeated:true,rewritten:true}}));
 h.events.storage();
 assert.equal(e.playJourney.textContent,'다음 행성 · 무명');
 assert.match(e.journeyProgress.textContent,/1 \/ 4/);
 e.playJourney.onclick();
 assert.equal(e.briefCount.textContent,'1 / 1');
 e.briefSkip.onclick();
 h.storage.set(key,'now unreadable');
 const clicks=[];
 e.gameFrame.contentDocument={documentElement:{dataset:{launchChapter:'mumyeong'}},getElementById:id=>({click:()=>clicks.push(id)})};
 h.events.message({source:e.gameFrame.contentWindow,data:{type:'recommand-child-ready',chapter:'mumyeong'}});
 assert.deepEqual(clicks,[]);
 assert.equal(h.storage.get(key),'now unreadable');
});
test('blocked storage and unavailable speech never prevent starting or skipping',()=>{
 const h=launcherHarness({failStorage:true});h.buttons[0].onclick();assert.equal(h.elements.briefVoice.disabled,true);h.elements.briefSkip.onclick();assert(h.elements.gameFrame.srcdoc);assert.equal(h.storage.get('recommand-save-v1'),'existing-user-save');
});
test('briefing records are whitelisted, malformed records are harmless and the hero name stays unrevealed',()=>{
 for(const raw of['{bad','null','[]','42'])assert.deepEqual(readBriefingSeen(()=>raw),{});
 assert.deepEqual(readBriefingSeen(()=>'{"intro":true,"yuon":1,"arbitrary":true}'),{intro:true});assert.deepEqual(pendingBriefing('yuon',{intro:true,yuon:true}),[]);
 for(const chapter of Object.keys(ARRIVAL_BRIEFINGS)){
  const pages=pendingBriefing(chapter,{intro:true});assert.equal(pages.length,1);
  assert(pages[0].title&&pages[0].body.length<32&&pages[0].goal);
 }
 assert(!JSON.stringify([PROLOGUE,ARRIVAL_BRIEFINGS]).includes('이든'));
});

test('public guidance leaves boss intelligence and puzzle recipes to discovery',()=>{
 const guidance=JSON.stringify([PROLOGUE,ARRIVAL_BRIEFINGS]);
 for(const secret of['오르문','벨로크','네벨','아르케','물길이 순환하면','몸을 열었다','열린 틈','세 번의 파동','가짜 신호'])assert(!guidance.includes(secret),'Spoiler in briefing: '+secret);
 const readme=fs.readFileSync(new URL('../README.md',import.meta.url),'utf8');
 for(const secret of['세 번의 파동','몸이 열리는 때','물길이 순환하면'])assert(!readme.includes(secret),'Walkthrough in README: '+secret);
 for(const [chapter,person]of Object.entries({yuon:'루미',swaehae:'나루',mumyeong:'시온'}))assert(ARRIVAL_BRIEFINGS[chapter][0].goal.includes(person));
});

test('Yuon resident supplies optional world context without replacing Lumi’s first objective',()=>{
 const h=boot();h.a.start();h.a.player.x=-7;h.a.player.z=-5;h.a.interact();
 assert.match(h.get('speaker').textContent,/정원지기/);
 assert.equal(h.get('dialogTag').textContent,'주민과의 대화');
 assert.match(h.get('dialogText').textContent,/뿌리와 저장고/);
 while(h.a._dialog())h.a.advance();
 assert.equal(h.a.state().quest,0);
 h.a.player.x=-12;h.a.player.z=-5;h.a.interact();
 assert.equal(h.get('dialogTag').textContent,'현장 기록');
 assert(h.a.journal().some(entry=>entry.name==='물 나눔 장부'));
 while(h.a._dialog())h.a.advance();
 h.a.player.x=-7;h.a.player.z=-5;h.a.interact();
 assert.match(h.get('dialogText').textContent,/한 그릇/);
});
