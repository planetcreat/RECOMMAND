import {NAME_RECORD,NAME_ACCEPTANCE,ORBIT_FINAL_CALLS,ORBIT_FINAL_ARRIVAL,ORBIT_FINAL_ASSEMBLY,snowObjective} from './late-story.js';
import {revealTravelerName,acceptTravelerName,travelerName,readTravelerName,recordFinalSignal} from './late-state.js';
import {installBackupBridge,chapterSaveGuard,CHAPTER_SAVE_CONFLICT,launcherBackupOpen} from './backup-bridge.js';
import {Renderer,Geometry} from './engine.js';
import {SoftwareRenderer} from './software.js';
import {WorldArt,UI_CANVAS_FONT,whenUiFontReady} from './art.js';
import {CombatVFX,combatSpritePose} from './vfx.js';
import {clamp,distance,normalize,resolveMove,MotionPresenter,CharacterMotor,FixedStepClock,RenderCadence,runVisibleFrames,motionTelemetry} from './math.js';
import {LATE_PLANETS,RELAY_TEXT} from './late-story.js';
import {LATE_KEYS,newLateState,decodeLate,noteEvidence,reconstruct,canEnterLateBoss,canWitness,journeySummary,canShare,loadLate,writeLate} from './late-state.js';
import {LATE_BOSS_CENTER,LATE_DEVICE,ORBIT_FINAL_ANCHORS,createLateBoss,tickLateBoss,hitLateBoss,dashLateBoss,divertLateBoss,latePhaseText,lateWarnDuration} from './late-combat.js';
import {makeLateBossModel} from './late-models.js';

const lateEl=id=>document.getElementById(id),latePlanet=document.documentElement.dataset.planet,lateConfig=LATE_PLANETS[latePlanet],isSnow=latePlanet==='mumyeong';
if(!lateConfig)throw Error('행성 구성을 읽을 수 없습니다.');
document.documentElement.style.setProperty('--accent',lateConfig.color);
let lateRenderer;
if(document.documentElement.dataset.qaRenderer!=='software'){
 try{lateRenderer=new Renderer(lateEl('lateWorld'));lateRenderer.backend='webgl';}catch{}
}
if(!lateRenderer){const c=document.createElement('canvas');c.id='lateWorld';c.tabIndex=0;c.setAttribute('aria-label',lateConfig.name+'의 휘어진 세계');lateEl('lateWorld').replaceWith(c);lateRenderer=new SoftwareRenderer(c);}
const lateSoft=lateRenderer.backend==='software';if(lateSoft)Geometry.lowDetail=true;
const lateArt=new WorldArt(lateRenderer),lateVFX=new CombatVFX(lateRenderer,()=>0),lateKeys=new Set(),lateEffects=[],lateObstacles=[];
const lateSaveGuard=chapterSaveGuard(key=>localStorage.getItem(key),LATE_KEYS[latePlanet]);
const lateLoad=loadLate(localStorage,latePlanet);
let lateState=lateLoad.state||newLateState(latePlanet),lateStarted=false,latePaused=false,lateDialogue=null,lateOverlay=false,lateArena=null,lateClock=0,lateAutosave=0,lateToastClock=0,lateHUDClock=0,lateSaveError=false,backupCanSave=()=>true;
let latePracticeMode=false,lateTrialReturn=null,lateImportPending=null;
const orbitRelays=['garden','sea','snow'];
const orbitSignalColors=[[.62,.88,.66],[.46,.82,.95],[.83,.79,.98]];
const orbitReducedMotion=isSnow?null:window.matchMedia?.('(prefers-reduced-motion: reduce)');
let lateScoreScene=1,lateOrbitWake=-Infinity,orbitConvergence=-Infinity,orbitAudio;
const latePriorName=readTravelerName(k=>localStorage.getItem(k));
const latePlayer={x:lateState.player.x,z:lateState.player.z,hp:lateState.player.hp,face:{x:0,z:-1},walk:0,dash:0,dashing:0,inv:0,slash:0,wave:0};
const lateMotor=new CharacterMotor(),lateMotion=new MotionPresenter(latePlayer);const lateCamera=lateMotion.camera;
function lateSet(id,text){const e=lateEl(id);if(e.textContent!==String(text))e.textContent=String(text);}
function lateToast(text){lateSet('lateToast',text);lateEl('lateToast').hidden=false;lateToastClock=5;}
function lateJourney(){return journeySummary(key=>{try{return localStorage.getItem(key);}catch{return null;}});}
function lateSave(){
 if(!backupCanSave())return true;
 if(!lateStarted)return false;
 if(!lateArena)lateState.player={x:latePlayer.x,z:latePlayer.z,hp:Math.max(1,latePlayer.hp)};
 try{lateSaveGuard.write(()=>writeLate(localStorage,lateState));lateSaveError=false;return true;}catch(e){if(!lateSaveError)lateToast(e.code==='RECOMMAND_SAVE_CONFLICT'?CHAPTER_SAVE_CONFLICT:'자동 저장을 사용할 수 없습니다. 진행 보관에서 파일로 남겨 주세요.');lateSaveError=true;return false;}
}
function lateTalk(title,lines,after=null,choices=null,tag=null){
 lateKeys.clear();lateDialogue={title,lines,index:0,after,choices};const panel=lateEl('lateDialogue');
 panel.hidden=false;panel.classList.toggle('orbit-convergence',tag==='THE LAST RESPONSE');
 lateSet('dialogTag',tag||lateConfig.roman.toUpperCase()+' · FIELD RECORD');lateRenderDialogue();
}
function lateButton(parent,label,handler,primary=false){const b=document.createElement('button');b.textContent=label;if(primary)b.className='primary';b.onclick=handler;parent.append(b);return b;}
function lateRenderDialogue(){
 const d=lateDialogue;if(!d)return;lateSet('lateSpeaker',d.title);lateSet('lateText',d.lines[d.index]);lateSet('latePage',(d.index+1)+' / '+d.lines.length);
 // The two arrivals on this page keep their own timing after the final decision.
 if(!isSnow&&d.lines===lateConfig.endings.shared&&d.index===d.lines.length-3)lateOrbitReplySounds();
 lateEl('lateDialogue').firstElementChild.scrollTop=0;lateEl('lateChoices').replaceChildren();const choices=d.choices&&d.index===d.lines.length-1;lateEl('lateNext').hidden=!!choices;
 if(choices){for(const c of d.choices)lateButton(lateEl('lateChoices'),c.label,()=>{lateCloseTalk();c.action();},c.primary);lateEl('lateChoices').firstElementChild?.focus({preventScroll:true});}
 else lateEl('lateNext').focus({preventScroll:true});
}
function lateCloseTalk(){lateDialogue=null;lateEl('lateDialogue').hidden=true;lateKeys.clear();lateEl('lateWorld').focus();}
function lateAdvance(){if(!lateDialogue||lateDialogue.choices&&lateDialogue.index===lateDialogue.lines.length-1)return;const d=lateDialogue;if(++d.index<d.lines.length)lateRenderDialogue();else{lateCloseTalk();d.after?.();lateSave();lateUpdateHUD();}}
function lateStart(load){
 if(lateStarted)return;
 if(load&&!lateLoad.state){lateToast(lateLoad.error?'기록 확인: '+lateLoad.error:'이 주소에는 저장된 '+lateConfig.name+' 기록이 없습니다.');return;}
 if(!load){let exists=false;try{const key=LATE_KEYS[latePlanet];exists=localStorage.getItem(key)!==null||localStorage.getItem(key+'.backup')!==null;}catch{}
  if(exists&&!confirm('이 행성에서 새 여정을 시작하면 기존 진행을 바꿉니다. 원본은 진행 보관에서 먼저 내보낼 수 있습니다. 계속할까요?'))return;
  lateState=newLateState(latePlanet);Object.assign(latePlayer,{x:0,z:10,hp:100});
 }
 lateStarted=true;lateEl('lateStart').hidden=true;lateCamera.x=latePlayer.x;lateCamera.z=latePlayer.z;
 if(!lateState.arrived)lateTalk(lateConfig.name+' · '+lateConfig.subtitle,lateConfig.arrival,()=>{lateState.arrived=true;lateSave();});
 else{lateEl('lateWorld').focus();if(lateLoad.source==='backup')lateToast('이전 자동 저장으로 복구했습니다. 기존 원본은 진행 보관에서 내보낼 수 있습니다.');}
 lateSave();lateUpdateHUD();
 if(isSnow&&lateState.boss&&!lateState.nameAccepted)lateNameAcceptance(()=>{});
}
function lateTravel(chapter,journey=false){
 if(isSnow&&lateState.boss&&!lateState.nameAccepted){lateNameAcceptance(()=>lateTravel(chapter,journey));return;}
 if(lateStarted&&!lateSave()){lateToast('저장하지 못해 이 행성에 머뭅니다. 진행 보관에서 파일로 남길 수 있습니다.');return;}
 if(window.parent!==window)parent.postMessage({type:'recommand-switch',chapter,journey},'*');
 else location.href=(chapter==='yuon'?'index':chapter)+'.html';
}
function lateNearest(){return lateConfig.objects.filter(o=>o.kind!=='secret'&&distance(o,latePlayer)<3.5&&(o.kind!=='portal'||lateState.ending)).sort((a,b)=>distance(a,latePlayer)-distance(b,latePlayer))[0];}
function lateSecret(){return lateConfig.objects.find(o=>o.kind==='secret'&&distance(o,latePlayer)<1.7);}
function lateInteract(){
 if(!lateStarted||latePaused||lateOverlay)return;if(lateDialogue){lateAdvance();return;}
 if(lateArena){
  if(lateArena.active){if(divertLateBoss(lateArena,latePlayer,isSnow?lateState.compared[1]:lateState.relays[1]))lateToast('갈라진 원 · 역류 우회 성공');return;}
  return;
 }
 const secret=lateSecret();if(secret){lateInteractSecret(secret);return;}
 const o=lateNearest();if(!o)return;
 if(o.kind==='portal'){lateTravelMenu();return;}
 if(o.kind==='field'){
  lateTalk(o.name,o.lines,()=>{lateState.fieldNoteRead=true;},null,'현장 기록');return;
 }
 if(o.topics){
  const topics=o.topics.map(([label,...lines])=>({label,action:()=>lateTalk(o.name,lines)}));
  if(lateState.fieldNoteRead)topics.push({label:'아까 본 기록에 대해 묻는다',action:()=>lateTalk(o.name,[isSnow
   ?'단우: “그 맨 위 줄은 제가 새긴 게 아니에요. 먼저 돌아온 이웃이 자기 키에 맞춰 표시했죠. 덕분에 저도 길을 찾았습니다.”'
   :'서린: “‘수신 대기’를 제가 적었어요. 같은 시간에 대답하라고 하면 가장 멀리 사는 사람부터 사라지거든요.”'])});
  topics.push({label:'다음에 다시 이야기한다',action:()=>{}});
  lateTalk(o.name,[isSnow?'나무 문패를 다듬던 단우가 당신을 돌아본다.':'서린이 통신환에서 눈을 떼고 당신 쪽으로 몸을 돌린다.'],null,topics);
  return;
 }
 if(isSnow)lateSnowInteract(o);else lateOrbitInteract(o);
}
function lateSnowInteract(o){
 const e=lateConfig.evidence[o.id];
 if(e){lateTalk(e.title,e.lines,()=>{noteEvidence(lateState,o.id);lateSave();});return;}
 if(o.id==='weave'){lateBoard();return;}
 if(o.id==='lumi'){
  if(lateState.chime&&!lateState.asked)lateTalk('루미 · 작은 종의 대답',['루미는 종을 쥔 당신의 손을 바라본다. “누군가 돌아왔다는 걸, 이름 없이도 알 수 있었네요.”'],null,[{label:'루미, 어디에 남고 싶어?',primary:true,action:()=>lateTalk('루미가 고른 자리',['“오늘은 여기요. 두 사람이 서로의 기억을 말하는 걸 끝까지 듣고 싶어요.”','주인공은 종을 내려놓고 옆에 앉는다.\n작은 종의 약속 · 이름을 되찾기보다 오늘의 대답을 기억한다.'],()=>{lateState.asked=true;lateSave();})},{label:'종탑으로 먼저 가자',action:()=>lateToast('루미는 종을 잠시 더 바라본다.')}]);
  else lateTalk('루미',[lateState.asked?'“오늘의 대답은 오늘 남길게요. 내일은 또 달라도 괜찮죠?”':'“둘 다 거짓말을 하는 것 같지는 않아요. 보고 싶었던 장면을 먼저 기억한 걸지도 몰라요.”']);return;
 }
 if(o.id==='gate'){
  if(!canEnterLateBoss(lateState)){lateTalk('백면의 문',['[서로 충돌하는 기록 감지.]\n기억을 겹치는 자리에서 세 모순을 대조하면 문을 통과할 수 있다.','증언을 지우거나 한 사람을 가짜로 정할 필요는 없다. 장면이 실제로 무엇을 남겼는지 비교하자.']);return;}
  if(lateState.boss){lateSnowEnding();return;}
  lateTalk(lateConfig.boss,['네벨: [일치하지 않는 기억은 존재하지 않은 것으로 보존한다.]','루미: “빛만 따라가지 마요. 진짜 무게는 눈에 흔적을 남겼어요.”','전투 · J 검격 / L 파동 / K·Space 회피\n푸른 바닥 자국이 있는 공격을 피하고, 가면이 열릴 때 공격하세요.'],()=>lateEnterArena());
 }
}
function lateBoard(){
 const choices=lateConfig.reconstructions.map((r,i)=>({label:(lateState.compared[i]?'✓ ':'')+r.title,action:()=>lateCompare(i)}));choices.push({label:'잠시 떠나기',action:()=>{}});
 lateTalk('기억을 겹치는 자리',['같은 밤을 말하는 증언과 남아 있는 장면을 겹친다.\n대조는 사람을 지우는 일이 아니라, 서로 다르게 기억한 이유를 남기는 일이다.'],null,choices);
}
function lateCompare(i,retry=false){
 const r=lateConfig.reconstructions[i],missing=r.need.filter(id=>!lateState.heard.includes(id));
 if(missing.length){lateTalk(r.title,['아직 대조할 장면이 충분하지 않다.\n확인할 기록: '+missing.map(id=>lateConfig.evidence[id].title).join(' · ')],lateBoard);return;}
 const choices=r.choices.map((label,answer)=>({label,action:()=>{
  if(!reconstruct(lateState,i,answer)){lateCompare(i,true);return;}
  lateSave();
  lateTalk('서로 다른 기억을 잇다',[r.explanation],()=>lateNameReveal(lateBoard));
 }}));
 choices.push({label:'대조 목록으로',action:lateBoard});
 lateTalk(r.title,[retry?r.question+'\n\n기록을 다시 짚어 보세요. '+r.hint:r.question],null,choices);
}
function lateInteractSecret(o){
 if(isSnow){
  if(!lateState.compared.every(Boolean)){lateTalk('눈 아래 작은 소리',['작은 종이 바람에 흔들린다. 누구의 이름도 새겨져 있지 않다.']);return;}
  lateTalk('히든 발견 · 누구도 부르지 않은 이름',['돌아온 발자국이 이 자리에서 멈춰 있다. 종 안쪽에 작은 글씨가 남아 있다.','“내 이름 대신, 돌아왔다는 소리를 기억해 줘.”','루미는 종소리가 그칠 때까지 기다린다. 무슨 말을 해야 하는지 알려 주기보다 어디에 머물고 싶은지 물을 수 있을 것 같다.'],()=>{lateState.chime=true;lateSave();});
 }else{
  lateTalk('내일을 위한 빈 의자',['관리핵의 중심에서 벗어난 작은 의자다. 그 앞에는 명령 입력란 대신 비어 있는 질문 한 줄이 있다.'],null,[{label:'내일은 어디로 가고 싶어?',primary:true,action:()=>lateTalk('루미 · 아직 정하지 않은 내일',['“오늘은 여기 남고 싶어요. 다 끝나는 걸 보고 싶거든요.”','“내일은 또 물어봐 줘요.”'],()=>{lateState.tomorrow=true;lateState.lumi=true;lateSave();})},{label:'지금은 관리핵으로 가자',action:()=>lateToast('질문은 빈 의자 앞에 남아 있다.')}]);
 }
}
function lateOrbitFinale(){return !isSnow&&lateState.boss&&!lateState.ending;}
function lateOrbitReplySounds(notes=[[587,.03,.045,.4],[880,.72,.045,.4]]){
 try{
  orbitAudio??=new (window.AudioContext||window.webkitAudioContext)();
  void orbitAudio.resume().catch(()=>{});
  const now=orbitAudio.currentTime;
  for(const [frequency,delay,volume,length] of notes){
   const tone=orbitAudio.createOscillator(),gain=orbitAudio.createGain(),start=now+delay;
   tone.type='sine';tone.frequency.value=frequency;
   gain.gain.setValueAtTime(.001,start);gain.gain.exponentialRampToValueAtTime(volume,start+.035);
   gain.gain.exponentialRampToValueAtTime(.001,start+length-.02);
   tone.connect(gain);gain.connect(orbitAudio.destination);tone.onended=()=>{tone.disconnect();gain.disconnect();};
   tone.start(start);tone.stop(start+length);
  }
 }catch{/* The text and lights also carry the response. */}
}
function lateOrbitCall(index,after){
 const call=ORBIT_FINAL_CALLS[index],received=lateJourney().completed[index];
 lateTalk(call.title,[received?call.voice:call.trace],()=>{
  recordFinalSignal(lateState,index);
  if(after)after();
  else if(lateState.finalSignals.every(Boolean))lateToast('세 회선을 확인했습니다. 응답의 원탁으로 돌아가세요.');
 },null,'INCOMING RESPONSE');
}
function lateOrbitAssembly(){
 const next=lateState.finalSignals.indexOf(false);
 if(next!==-1){lateOrbitCall(next,lateOrbitAssembly);return;}
 orbitConvergence=lateClock;
 lateOrbitReplySounds([[196,.08,.042,1.22],[293.66,.34,.032,1.12],[392,.68,.028,1.02]]);
 lateTalk('환성 · 돌아온 목소리',ORBIT_FINAL_ASSEMBLY,lateFinalChoice,null,'THE LAST RESPONSE');
}
function lateOrbitInteract(o){
 const index=orbitRelays.indexOf(o.id);
 if(index>=0){if(lateOrbitFinale()&&!lateState.finalSignals[index])lateOrbitCall(index);else lateRelay(index);return;}
 if(o.id==='lookout'){
  lateTalk(o.name,[lateState.boss
   ?'관측석의 등 세 개가 저마다 다른 박자로 켜져 있다. 루미는 당신 옆의 자리를 비워 둔다. “뒤늦게라도 여기까지 오는 사람이 있을 거예요.”'
   :'관측석에 놓인 두 잔 중 하나만 손잡이가 닳아 있다. 잔 밑에는 짧은 메모가 남았다. “오늘은 늦어도 기다릴게.”'],null,null,'관측석');return;
 }
 if(o.id==='lamp'){
  lateTalk(o.name,[lateState.boss
   ?'등 아래 쪽지 꽂이에 새 종이가 끼워져 있다. “아직 돌아오지 않은 곳이 있음. 내일도 불을 켜 둘 것.”'
   :'등 아래 쪽지 꽂이에 이런 글씨가 있다. “마지막 답신이 올 때까지 끄지 말 것.” 오래 켜 두었던 심지 자국이 유리 안쪽에 남아 있다.'],null,null,'갑판 기록');return;
 }
 if(o.id==='lumi'){lateTalk('루미 · 돌아오는 목소리',['“여기서는 우리가 했던 일이 그대로 돌아와요. 위험한 것도, 누군가에게 물어봤던 것도요.”','“아직 연결되지 않은 목소리라면, 제가 대신 대답하지 않을게요. 항로는 열어 둘 수 있잖아요.”']);return;}
 if(o.id==='assembly'){
  if(lateOrbitFinale()){lateOrbitAssembly();return;}
  const j=lateJourney(),names=['유온','쇄해','무명'];lateTalk('응답의 원탁',[
   names.map((name,i)=>name+' · '+(j[['garden','sea','snow'][i]]?'주민의 응답 회선 연결':j.completed[i]?'아직 여행자에게 남은 결정':'이 항로에서 확인된 완료 기록 없음')).join('\n'),
   '응답대의 시험은 이전 명령이 어떤 공격으로 돌아오는지 보여 준다. 시험을 마친 뒤 회선을 주민에게 돌릴지 선택할 수 있다.\n도착하지 않은 응답을 동의로 바꾸지는 않는다.'
  ],null,[{label:'항로를 살펴보기',action:lateTravelMenu},{label:'지금의 응답을 듣고 떠나기',action:()=>{}}]);return;
 }
 if(o.id==='gate'){
  if(!canEnterLateBoss(lateState)){lateTalk('최초 명령의 관리핵',['세 응답대가 아직 동기화되지 않았다. 유온·쇄해·무명의 반응 시험을 직접 통과하자.','세 시험 모두 한 차례의 공격을 견디면 완료된다. 시험 중 기록을 잃지 않는다.']);return;}
  if(lateState.boss){
   if(lateOrbitFinale())lateTalk('최초 명령의 관리핵',['세 회선이 응답의 원탁으로 이어진다. 원탁으로 가서 돌아온 목소리를 듣자.']);
   else lateFinalChoice();
   return;
  }
  lateTalk(lateConfig.boss,['관리핵: [명령권자 귀환 확인. 과거 명령을 순서대로 실행한다.]','유온의 세 파동 → 쇄해의 토출과 회수 → 무명의 진짜 흔적.\n반응은 앞선 행성에 남긴 명령에 따라 달라진다.','주인공: “이번에는 멈추는 것만으로 끝내지 않겠어.”'],()=>lateEnterArena());
 }
}
function lateRelay(index){
 const key=['garden','sea','snow'][index],r=RELAY_TEXT[key];
 const choices=[{label:lateState.relays[index]?'반응 시험 다시 하기':'반응 시험 시작',primary:true,action:()=>lateEnterTrial(key,index)}];
 if(lateState.relays[index])choices.push({label:'응답 회선 선택하기',action:()=>lateRelayChoice(index)});
 choices.push({label:'나중에 돌아오기',action:()=>{}});
 const journey=lateJourney(),variant=key==='garden'?(journey.garden?'주민에게 열어 둔 회선이 중심의 파동을 고정한다.':'고정된 보호 경계가 마지막 파동에 바깥 감시원을 더한다.'):key==='sea'?(journey.patterns.sea==='return'?'되돌림 홈의 서쪽 회선은 이미 열린 길이다.':'닫힌 항로의 회수는 세 홈 모두를 덮는다.'):journey.patterns.snow==='trace'?'대조한 흔적이 진짜 신호의 자국을 푸르게 남긴다.':'이름으로 걸러진 신호에는 더 많은 밝은 잔상이 섞인다.';
 lateTalk(r.title,[r.test+'\n\n이 항로의 반응: '+variant],null,choices,'ORBIT RESPONSE · '+key.toUpperCase());
}
function lateRelayChoice(index){
 const key=['garden','sea','snow'][index],r=RELAY_TEXT[key];
 lateTalk(r.title,[r.question],null,r.choices.map((label,i)=>({label,primary:i===0,action:()=>{
  const valid=lateJourney()[key];lateState.invited[index]=i===0;lateSave();
  lateTalk(r.title,[i===0?(valid?'응답 회선이 주민에게 돌아갔다. 앞선 행성에서 직접 들은 대답이 수신된다.':'질문을 보냈다. 이 항로에는 아직 그 행성의 자발적 응답이 연결되지 않았다.\n회선은 열어 두며, 관리핵이 대답을 대신 채우지 않는다.'):'기존 관리 경로를 유지했다. 다시 찾아와 회선을 바꿀 수 있다.']);
 }})));
}
function lateEnterTrial(key,index){lateTrialReturn={x:latePlayer.x,z:latePlayer.z,index};lateEnterArena(key);}
function lateEnterArena(trial=null,practice=false){
 if(isSnow&&!lateState.nameRevealed&&lateState.compared.every(Boolean)){lateNameReveal(()=>lateEnterArena(trial,practice));return;}
 lateKeys.clear();lateSave();latePracticeMode=practice;lateArena=createLateBoss(latePlanet,lateJourney().patterns,trial);latePlayer.x=0;latePlayer.z=-57;latePlayer.hp=100;latePlayer.face={x:0,z:-1};lateEffects.length=0;lateCamera.x=0;lateCamera.z=-58;lateUpdateHUD();lateEl('lateWorld').focus();
}
function lateLeaveArena(){
 const trial=lateArena?.trial;lateArena=null;lateEffects.length=0;lateKeys.clear();latePlayer.hp=100;
 if(trial&&lateTrialReturn){latePlayer.x=lateTrialReturn.x;latePlayer.z=lateTrialReturn.z;}else{latePlayer.x=0;latePlayer.z=-38;}
 lateTrialReturn=null;lateCamera.x=latePlayer.x;lateCamera.z=latePlayer.z;lateUpdateHUD();
}
function lateNameReveal(after){
 if(!isSnow||!lateState.compared.every(Boolean)||lateState.nameRevealed){after?.();return;}
 lateTalk('기록에 남은 서명',NAME_RECORD,()=>{revealTravelerName(lateState);lateSave();after?.();},null,'A NAME IN THE RECORD');
}
function lateNameAcceptance(after){
 if(!isSnow||!lateState.boss)return;
 if(lateState.nameAccepted){after?.();return;}
 lateNameReveal(()=>lateTalk('루미 · 당신을 부르는 말',NAME_ACCEPTANCE,()=>{acceptTravelerName(lateState);lateSave();lateUpdateHUD();after?.();},null,'A NAME, NOT AN ORDER'));
}
function lateSnowEnding(){
 if(!lateState.nameAccepted){lateNameAcceptance(lateSnowEnding);return;}
 const choices=[{label:'주민의 기록을 복원한다',action:()=>lateFinish('restore')}];
 if(canWitness(lateState))choices.push({label:'이름 없이도 서로의 말을 기억한다',primary:true,action:()=>lateFinish('witness')});
 choices.push({label:'아직 이 설원에 더 머무른다',action:()=>{}});
 lateTalk('무명 · 이름과 목소리',['이름을 되찾아 다시 통제할 수도 있었다. 그러나 주민의 기억을 듣기 위해 그 이름을 돌려받을 필요는 없다.'],null,choices);
}
function lateFinalChoice(){
 if(lateOrbitFinale()&&!lateState.finalSignals.every(Boolean))return;
 const choices=[{label:'공격 명령을 멈추고 응답을 기다린다',action:()=>lateFinish('guarded')}];
 if(canShare(lateState,lateJourney()))choices.push({label:'각자의 내일은, 각자의 선택으로',primary:true,action:()=>lateFinish('shared')});
 choices.push({label:'아직 듣지 못한 목소리에게 돌아간다',action:lateTravelMenu});
 lateTalk('환성 · 최종 명령',['관리핵: “최종 명령을 입력하십시오.”\n'+(latePriorName==='이든'?'루미: “이든. 당신의 대답을 기다릴게요.”':'루미는 당신의 대답을 대신하지 않고 기다린다.')],null,choices,'FINAL COMMAND');
}
function lateFinish(ending){
 // Revalidate the optional route at the action, including any changed prior save.
 if(ending==='shared'&&!canShare(lateState,lateJourney())||ending==='witness'&&!canWitness(lateState))return;
 lateTalk(lateConfig.name+' · '+(ending==='shared'?'RE:COMMAND':'새로운 문장'),lateConfig.endings[ending],()=>{
  lateState.ending=ending;lateSave();lateShowEnding();
 },null,'A CHOICE TO KEEP');
}
function lateShowEnding(){
 lateOverlay=true;lateKeys.clear();lateEl('endingSplash').hidden=false;
 lateSet('endingTitle',isSnow?(lateState.ending==='witness'?'이름 없이 부르는 사이':'지워지지 않는 흔적'):(lateState.ending==='shared'?'내일은 또 물어봐 줘요':'대답을 기다리는 사람'));
 lateSet('endingText',isSnow?'종탑에 남긴 기록이 환성의 궤도에서 응답을 받았습니다.\n이제 그곳으로 가면 누가 세 행성의 목소리를 듣고 있었는지 알 수 있습니다.':'세 행성의 목소리가 환성에 닿았습니다.\n이야기의 끝에서도 항로는 닫히지 않습니다.');
 lateEl('endingExplore').focus();lateUpdateHUD();
}
function lateTravelMenu(){
 const names={yuon:'유온 · 남겨진 숨의 정원',swaehae:'쇄해 · 닫힌 길의 바다',mumyeong:'무명 · 지워진 이름의 설원',hwanseong:'환성 · 돌아온 목소리의 궤도'};
 lateTalk('네 행성의 항로',['각 행성의 기록은 같은 브라우저 주소에서 이어집니다. 아직 듣지 못한 대답이 있다면 돌아갈 수 있습니다.'],null,[...Object.entries(names).filter(([k])=>k!==latePlanet).map(([chapter,label])=>({label,action:()=>lateTravel(chapter)})),{label:'여기 머무르기',action:()=>{}}]);
}
function lateAttack(kind){
 if(!lateStarted||latePaused||lateDialogue||lateOverlay)return;
 if(lateArena){if(!hitLateBoss(lateArena,latePlayer,kind))return;}
 else{const k=kind==='slash'?'slash':'wave';if(latePlayer[k]>0)return;latePlayer[k]=kind==='slash'?.38:3.5;}
 lateEffects.push({kind,x:latePlayer.x,z:latePlayer.z,angle:Math.atan2(latePlayer.face.z,latePlayer.face.x),life:kind==='slash'?.32:.75,max:kind==='slash'?.32:.75});
}
function lateDash(){if(!lateStarted||latePaused||lateDialogue||lateOverlay)return;if(lateArena){dashLateBoss(lateArena);return;}if(latePlayer.dash>0)return;latePlayer.dash=1.15;latePlayer.dashing=.19;latePlayer.inv=.3;}
function lateTick(dt){
 lateMotion.capture(latePlayer);
 lateClock+=dt;if(lateToastClock>0){lateToastClock-=dt;if(lateToastClock<=0)lateEl('lateToast').hidden=true;}
 if(!lateStarted||latePaused||lateDialogue||lateOverlay){lateMotor.stop(latePlayer);return;}
 for(const key of['dash','dashing','inv','slash','wave'])latePlayer[key]=Math.max(0,latePlayer[key]-dt);
 if(lateArena){
  tickLateBoss(lateArena,latePlayer,dt);latePlayer.hp=lateArena.hero;
  if(lateArena.phase==='lost'){const trial=lateArena.trial;lateLeaveArena();lateTalk('돌아오는 길',lateConfig.defeat,()=>lateSave());if(trial)lateToast('시험을 다시 시작할 수 있습니다.');return;}
  if(lateArena.phase==='trialWon'){const index=lateTrialReturn.index;lateState.relays[index]=true;lateLeaveArena();lateSave();lateRelayChoice(index);return;}
  if(lateArena.phase==='won'){
   if(!isSnow&&!latePracticeMode&&!orbitReducedMotion?.matches&&lateArena.time<1.45){
    lateArena.time+=dt;
    return;
   }
   const practice=latePracticeMode;lateLeaveArena();if(practice){lateToast('보스 연습 완료 · 기존 결말과 기록은 유지됩니다.');return;}
   lateState.boss=true;lateSave();
   if(isSnow)lateTalk(lateConfig.boss,lateConfig.victory,lateSnowEnding);
   else{
    lateOrbitWake=lateClock;
    lateTalk('환성 · 세 개의 호출',ORBIT_FINAL_ARRIVAL,null,null,'INCOMING RESPONSE');
   }
   return;
  }
 }
 let dx=Number(lateKeys.has('d')||lateKeys.has('arrowright'))-Number(lateKeys.has('a')||lateKeys.has('arrowleft')),dz=Number(lateKeys.has('s')||lateKeys.has('arrowdown'))-Number(lateKeys.has('w')||lateKeys.has('arrowup')),d=normalize(dx,dz);
 if(dx||dz){latePlayer.face=d;latePlayer.walk+=dt*9;}else if((lateArena?.dashing||latePlayer.dashing)>0)d=latePlayer.face;
 const speed=(lateArena?.dashing||latePlayer.dashing)>0?18:6.2;
 const obstacles=lateArena?[{...LATE_BOSS_CENTER,r:1.5}]:lateObstacles;
 const p=lateMotor.move(latePlayer,d,dt,{speed,dashing:(lateArena?.dashing||latePlayer.dashing)>0,obstacles});latePlayer.x=p.x;latePlayer.z=p.z;
 if(lateArena){const x=p.x,z=p.z+64,len=Math.hypot(x,z),scale=len>11.4?11.4/len:1;latePlayer.x=x*scale;latePlayer.z=-64+z*scale;}
 else{latePlayer.x=clamp(p.x,-26,26);latePlayer.z=clamp(p.z,-46,18);latePlayer.hp=Math.min(100,latePlayer.hp+dt*3);}
 if(lateKeys.has('j'))lateAttack('slash');
 for(let i=lateEffects.length-1;i>=0;i--)if((lateEffects[i].life-=dt)<=0)lateEffects.splice(i,1);
 if((lateAutosave+=dt)>=6){lateAutosave=0;lateSave();}
}

const lateBackdrop=new Geometry(),lateTerrain=new Geometry(),lateArchitecture=new Geometry();
lateBackdrop.softwareLayer=-1;
if(isSnow){
 // Sediment bands and wind shadows run across grid boundaries. Keep the walkable
 // surface just below footprints and roads; let relief rise beyond the routes.
 function snowVertex(x,z){
  const outside=Math.max(0,Math.abs(x)-26,z-19,-73-z);
  const sweep=Math.sin(x*.34+z*.12+.9*Math.sin(z*.17));
  const swell=.5+.5*Math.cos(z*.21+x*.12);
  const ridge=Math.min(1,outside/9)*(.8+3.8*swell);
  const y=-.13+.12*sweep+ridge;
  const shade=.08*sweep+.035*Math.cos(x*.23-z*.39);
  return {point:[x,y,z],color:[.73+shade,.82+shade*.8,.87+shade*.55]};
 }
 for(let x=-60;x<60;x+=3)for(let z=-96;z<36;z+=3){
  const corners=[snowVertex(x,z),snowVertex(x+3,z),snowVertex(x+3,z+3),snowVertex(x,z+3)];
  for(const index of [0,1,2,0,2,3])lateTerrain.data.push(...corners[index].point,...corners[index].color);
 }
 // Wind-polished ice patches have a dark rim and uneven, tapering ends.
 for(const [cx,cz,size] of [[-8,1,2.4],[8,-23,2],[-7,-35,3],[16,9,2.7],[-18,-14,1.8]]){
  for(let i=0;i<12;i++){
   const edge=k=>{const a=k*Math.PI/6,r=size*(1+.13*Math.sin(3*a+cz));return [cx+r*Math.cos(a),.017,cz+r*.48*Math.sin(a)+r*.19*Math.cos(a)];};
   lateTerrain.tri([cx,.02,cz],edge(i),edge(i+1),i%4===0?[.55,.73,.79]:[.61,.77,.82]);
  }
 }
}else{
 // The deck has a real edge above a lower star field. Its concentric courses are
 // subdivided radially to follow the planet's curvature even on the inner floor.
 for(let x=-66;x<66;x+=6)for(let z=-100;z<45;z+=6){
  lateBackdrop.quad([x,-3,z],[x+6,-3,z],[x+6,-3,z+6],[x,-3,z+6],[.065,.085,.16]);
  const seed=Math.sin(x*1.7+z*.87);
  if(seed>0)lateBackdrop.disc(x+2*seed,-2.96,z+2,.05+.1*seed,[.54,.58,.74],4);
 }
 const deckPoint=(angle,t,y)=>{
  const dx=Math.cos(angle),dz=Math.sin(angle);
  const radius=Math.min(30/Math.max(.0001,Math.abs(dx)),51/Math.max(.0001,Math.abs(dz)));
  const lip=1.6*Math.cos(angle*8)+.8*Math.sin(angle*13);
  return [dx*(radius+lip)*t,y,-25+dz*(radius+lip)*t];
 };
 const sectors=64,courses=16;
 for(let i=0;i<sectors;i++){
  const a=i*2*Math.PI/sectors,b=(i+1)*2*Math.PI/sectors;
  for(let j=0;j<courses;j++){
   const inner=j/courses,outer=(j+1)/courses,tone=.018*Math.cos(i*.62)+.019*Math.sin(j*1.7);
   const plate=[.24+tone,.24+tone,.34+tone];
   lateTerrain.quad(deckPoint(a,inner,0),deckPoint(b,inner,0),deckPoint(b,outer,0),deckPoint(a,outer,0),plate);
   if(j%3===2)lateTerrain.quad(deckPoint(a,outer-.003,.012),deckPoint(b,outer-.003,.012),deckPoint(b,outer,.012),deckPoint(a,outer,.012),[.44,.40,.49]);
  }
  lateTerrain.quad(deckPoint(a,1,0),deckPoint(b,1,0),deckPoint(b,1,-1.6),deckPoint(a,1,-1.6),i%4?[.21,.21,.31]:[.45,.38,.34]);
  lateTerrain.quad(deckPoint(a,.993,.02),deckPoint(b,.993,.02),deckPoint(b,1,.02),deckPoint(a,1,.02),[.68,.57,.39]);
 }
}
function latePath(x,z,w,h){
 // Packed snow meanders inside the existing route.
 const vertical=h>=w,length=vertical?h:w,width=vertical?w:h;
 const point=(t,edge)=>{
  const bend=.19*Math.sin((t+(vertical?z:x))*.77);
  const offset=bend+width*edge*(1+.08*Math.sin(t*.48+Math.sign(edge)));
  return vertical?[x+offset,.035,z+t]:[x+t,.035,z+offset];
 };
 for(let t=-length/2;t<length/2;t+=1.8){
  const end=Math.min(t+1.8,length/2);
  for(const [left,right,color] of [[-.53,-.39,[.72,.81,.84]],[-.39,.39,[.64,.74,.79]],[.39,.53,[.72,.81,.84]]]){
   lateArchitecture.quad(point(t,left),point(t,right),point(end,right),point(end,left),color);
  }
 }
}
function stationPath(minX,maxX,minZ,maxZ){
 const point=(x,z)=>[x*(1-.4*clamp((z-13)/3.5,0,1)),.07,z];
 for(let x=minX;x<maxX;x+=1.25)for(let z=minZ;z<maxZ;z+=1.5){
  const right=Math.min(x+1.19,maxX),far=Math.min(z+1.43,maxZ);
  const color=z>=16?[.53,.47,.52]:[.48,.43,.55];
  lateArchitecture.quad(point(x,z),point(right,z),point(right,far),point(x,far),color);
 }
}
if(isSnow){
 latePath(0,-13,4.5,59);
 for(const o of lateConfig.objects){
  if(o.kind==='secret'||o.kind==='portal'||o.kind==='field'||o.topics)continue;
  latePath(o.x/2,o.z,Math.abs(o.x)+4,2.6);
 }
}else{
 const halfWidth=2.25;
 stationPath(-halfWidth,halfWidth,-45.5,16.5);
 // At each junction, the main corridor owns the panels between its edges.
 for(const {x,z,kind,topics} of lateConfig.objects){
  if(x===0||kind==='secret'||kind==='portal'||kind==='field'||topics)continue;
  const [left,right]=x<0?[x-2,-halfWidth]:[halfWidth,x+2];
  stationPath(left,right,z-1.3,z+1.3);
 }
}
if(isSnow){
 // Bury the feet below the wind-scoured surface so the sides meet the snow.
 const buriedFoot=-.34;
 function snowCrystal(x,z,tipY,lean,rimRadius){
  const sides=lateSoft?4:6,rootColor=[.43,.56,.63],iceColor=[.67,.79,.83];
  // Both bands use the same rim vertices. Only the top leans away from the root.
  const corners=Array.from({length:sides},(_,i)=>{
   const angle=i*2*Math.PI/sides,dx=Math.cos(angle),dz=Math.sin(angle);
   return {
    root:[x+dx*1.5,buriedFoot,z+dz*1.5],
    rim:[x+dx*rimRadius,.65,z+dz*rimRadius],
    tip:[x+lean+dx*.12,tipY,z+dz*.12],
    shade:.78+.22*Math.cos(angle-1)
   };
  });
  for(const [i,a] of corners.entries()){
   const b=corners[(i+1)%sides];
   lateArchitecture.quad(a.root,b.root,b.rim,a.rim,rootColor.map(color=>color*a.shade));
   lateArchitecture.quad(a.rim,b.rim,b.tip,a.tip,iceColor.map(color=>color*a.shade));
  }
 }
 for(const side of[-1,1])for(let i=0;i<9;i++){
  const x=side*(20+i%2*3),z=14-i*6.5;
  const tipY=4.77+.85*Math.cos(i*1.63+side);
  const lean=.45*Math.sin(i*2.1+side);
  snowCrystal(x,z,tipY,lean,1.35+.11*Math.cos(i*1.2-side));
  lateObstacles.push({x,z,r:1.35});
 }
 const outcrops=[[-18,5,2.05,.45],[18,-5,2.7,1.2],[-19,-19,1.65,2.1],[19,-30,2.35,2.8]];
 for(const [x,z,height,angle] of outcrops){
  const point=(u,y,v)=>[x+u*Math.cos(angle)-v*Math.sin(angle),y,z+u*Math.sin(angle)+v*Math.cos(angle)];
  const foot=[point(-2.2,buriedFoot,-.9),point(-.4,buriedFoot,-1.8),point(1.97,buriedFoot,-.6),
   point(1.4,buriedFoot,1.25),point(-1.35,buriedFoot,1.46)];
  const crest=[point(-1.54,.48,-.53),point(-.46,height*.69,-1.21),point(1.18,height,-.27),
   point(.64,height*.48,.91),point(-.92,.35,.98)];
  const colors=[[.53,.66,.72],[.42,.53,.61],[.34,.45,.54],[.48,.6,.66],[.57,.68,.72]];
  const top=point(.04,height*.74,-.13);
  for(let i=0;i<foot.length;i++){
   const j=(i+1)%foot.length;
   lateArchitecture.quad(foot[i],foot[j],crest[j],crest[i],colors[i]);
   lateArchitecture.tri(crest[i],crest[j],top,i===2?[.58,.72,.79]:[.82,.89,.92]);
  }
  // Smaller fragments lie along the downwind side of the exposed rock.
  for(const [u,v,r,h] of [[1.8,-.48,.4,.39],[2.3,.4,.46,.26],[-1.7,-1.6,.38,.24]]){
   const [px,y,pz]=point(u,-.24,v);
   lateArchitecture.cone(px,y,pz,r,h,[.61,.73,.78],4,r*.28);
  }
  lateObstacles.push({x,z,r:2.1});
 }
 // Grounded snowbanks replace the temperate rock atlas along the snowfield.
 for(const [x,z,r,h] of [[-17.7,-3.8,1.45,.72],[-19,-14.2,1.9,.52],[-16.8,-33,1.2,.8],
  [17.4,2.1,1.3,.43],[19,-13,1.65,.8],[17.1,-24.4,1.26,.53],[18.4,-37.3,1.9,.61]]){
  const peak=[x+r*.22,h,z-r*.32];
  const rim=[[x-r,-.23,z-r*.14],[x-r*.26,-.23,z-r],[x+r,-.23,z-r*.37],
   [x+r*.88,-.23,z+r*.46],[x-r*.48,-.23,z+r*.71]];
  for(let i=0;i<rim.length;i++)lateArchitecture.tri(rim[i],rim[(i+1)%rim.length],peak,
   i===1?[.86,.91,.93]:[.71+i*.017,.81+i*.012,.87+i*.009]);
 }
}else{
 const steel=[.37,.35,.47],brass=[.61,.52,.38],lens=[.67,.63,.82];
 for(const side of[-1,1])for(let i=0;i<10;i++){
  const x=side*24,z=15-i*6.5;
  const type=(i+(side<0?0:2))%5;
  lateArchitecture.cone(x,0,z,.6,.24,steel,6,.53);
  lateArchitecture.disc(x,.248,z,.53,steel,6);
  if(type<2){
   // Low ventilation housings and thin fins keep the rim readable from the deck.
   const h=type===0?.83:1.34;
   lateArchitecture.cone(x,.24,z,.48,h,steel,4,.43);
   lateArchitecture.disc(x,.25+h,z,.43,brass,4);
   for(const offset of[-.21,0,.21]){
    const face=x-side*(.45-Math.abs(offset));
    lateArchitecture.quad([face,.43,z+offset-.045],[face,.43,z+offset+.045],
     [face,.11+h,z+offset+.045],[face,.11+h,z+offset-.045],lens);
   }
  }else if(type<4){
   // Lean the antenna outward, leaving its footprint on the existing footing.
   const h=type===2?3.6:4.7,top=x+side*.72;
   lateArchitecture.quad([x-.17,.24,z],[x+.17,.24,z],[top+.10,h,z],[top-.10,h,z],brass);
   lateArchitecture.quad([x,.24,z-.16],[x,.24,z+.16],[top,h,z+.09],[top,h,z-.09],steel);
   lateArchitecture.cone(top,h-.18,z,.24,.36,lens,6,.14);
   lateArchitecture.disc(top,h+.182,z,.14,lens,6);
  }else{
   lateArchitecture.cone(x,.24,z,.26,2.15,steel,6,.21);
   lateArchitecture.cone(x,2.24,z,.29,.22,brass,6,.34);
   lateArchitecture.cone(x,2.46,z,.32,.23,lens,6,.24);
   lateArchitecture.cone(x,2.69,z,.27,.15,steel,6,.16);
   lateArchitecture.disc(x,2.845,z,.16,steel,6);
  }
  lateObstacles.push({x,z,r:.6});
 }
 for(const o of lateConfig.objects.filter(o=>o.kind==='relay')){
  const accent={garden:[.44,.68,.63],sea:[.49,.66,.80],snow:[.72,.77,.84]}[o.id];
  lateArchitecture.ring(o.x,.1,o.z,3.7,[.68,.58,.83],48,.08);
  lateArchitecture.cone(o.x,0,o.z,1.3,.23,steel,8,1.2);
  lateArchitecture.cone(o.x,.23,o.z,1.07,.73,steel,8,.87);
  lateArchitecture.cone(o.x,.96,o.z,.94,.14,brass,8,.9);
  lateArchitecture.disc(o.x,1.103,o.z,.90,steel,8);
  for(let i=0;i<4;i++){
   const angle=i*Math.PI/2;
   lateArchitecture.ring(o.x,.105,o.z,3.45,accent,8,.16,angle-.24,angle+.24);
  }
 }
}
for(const o of lateConfig.objects.filter(o=>['echo','console','gate'].includes(o.kind))){
 if(o.kind==='gate')continue;
 lateArchitecture.cone(o.x,0,o.z,.9,o.kind==='console'?.8:1.7,isSnow?[.51,.64,.71]:[.43,.36,.56],7,.55);lateObstacles.push({x:o.x,z:o.z,r:.7});
}
const snowStakes=[[-16,1],[16,-10],[-17,-27],[16,-36]];
// Shallow relief follows the walking surface; keep the approaches to evidence open.
if(isSnow){
 for(const [x,z] of [[8,-11],[-12,-21],[9,-29]]){
  for(let i=0;i<6;i++){
   const px=x+Math.sin(i*.65)*.45+(i%2?.19:-.19),pz=z+i*.68;
   lateArchitecture.cone(px,.083,pz,.17,.024,[.54,.66,.73],5,.12);
  }
 }
 // Avalanche stakes preserve the old snow line even when the trail disappears.
 for(const [x,z] of snowStakes){
  lateArchitecture.cone(x,0,z,.14,1.8,[.36,.32,.29],5,.1);
  for(let band=0;band<3;band++)lateArchitecture.cone(x,.7+band*.4,z,.15,.14,[.92,.58,.29],5,.14);
 }
}else{
 // Broken brass traces connect each relay visually to the assembly.
 for(const relay of lateConfig.objects.filter(o=>o.kind==='relay')){
  const dx=-relay.x,dz=-21-relay.z,length=Math.hypot(dx,dz);
  for(let i=2;i<length-2;i+=1.3){
   const x=relay.x+dx*i/length,z=relay.z+dz*i/length;
   lateArchitecture.disc(x,.103,z,.13,[.74,.59,.43],6);
  }
  for(let k=0;k<3;k++)lateArchitecture.ring(relay.x,.105,relay.z,2.9,[.88,.72,.49],10,.13,k*2.094,k*2.094+1.15);
 }
}
const lateFieldNote=lateConfig.objects.find(o=>o.kind==='field');
{
 const {x,z}=lateFieldNote;
 if(isSnow){
  lateArchitecture.cone(x,-.18,z,.21,1.47,[.35,.27,.22],4,.16);
  for(const y of [.22,.56,.96])lateArchitecture.cone(x,y,z,.185,.06,[.89,.78,.54],4,.182);
 }else{
  lateArchitecture.cone(x,0,z,.38,.65,[.35,.37,.51],6,.24);
  lateArchitecture.quad([x-.57,.63,z+.22],[x+.57,.63,z+.22],[x+.57,.98,z-.21],[x-.57,.98,z-.21],[.39,.49,.62]);
  for(const [i,color]of orbitSignalColors.entries()){
   const px=x-.34+i*.30;
   lateArchitecture.quad([px,.69,z+.17],[px+.075,.69,z+.17],[px+.075,.94,z-.15],[px,.94,z-.15],color);
  }
 }
}
const orbitLampSites=isSnow?[]:[
 [-12.6,8.65,0],[-12.6,8,1],[-12.6,7.35,2],
 [14,-28,1],[4.35,-39.5,0],[0,-41,1],[-4.35,-39.5,2]
];
function orbitBench(g,x,z){
 const wood=[.47,.38,.32],frame=[.25,.25,.37],top=[.68,.54,.39];
 g.quad([x-.44,.62,z-1],[x+.44,.62,z-1],[x+.44,.62,z+1],[x-.44,.62,z+1],top);
 g.quad([x+.38,.16,z-1],[x+.38,.16,z+1],[x+.38,.61,z+1],[x+.38,.61,z-1],wood);
 g.quad([x-.44,.57,z-1],[x-.44,.57,z+1],[x-.44,1.24,z+1],[x-.44,1.24,z-1],wood);
 for(const end of [-.82,.82])g.cone(x,0,z+end,.16,.59,frame,4,.16);
 lateObstacles.push({x,z,r:.66});
}
if(!isSnow){
 const [lookout,lamp]=['lookout','lamp'].map(id=>lateConfig.objects.find(o=>o.id===id));
 const metal=[.38,.37,.5],brass=[.66,.54,.41],deck=[.35,.35,.50];
 const {x,z}=lookout;
 // Recessed viewing bay abuts the branch path. The openings face open space.
 for(let j=0;j<5;j++)for(let k=0;k<4;k++){
  const px=x-7+j,pz=z-3.1+k*1.55,tone=(j+k)%2?.025:0;
  lateArchitecture.quad([px,.081,pz],[px+.97,.081,pz],[px+.97,.081,pz+1.52],[px,.081,pz+1.52],deck.map(v=>v+tone));
 }
 for(const side of [-1,1]){
  const pz=z+side*3.1;
  lateArchitecture.quad([x-7,.093,pz-.08],[x-2,.093,pz-.08],[x-2,.093,pz+.08],[x-7,.093,pz+.08],brass);
 }
 for(const end of [-3.1,0,3.1])lateArchitecture.cone(x-6.75,0,z+end,.22,4.65,metal,6,.15);
 for(const y of [1.05,4.43]){
  lateArchitecture.quad([x-6.88,y,z-3.1],[x-6.88,y,z+3.1],[x-6.88,y+.16,z+3.1],[x-6.88,y+.16,z-3.1],brass);
 }
 orbitBench(lateArchitecture,x-3.2,z-1.65);
 orbitBench(lateArchitecture,x-3.2,z+1.65);
 lateArchitecture.cone(x-1.6,.086,z,.48,.9,metal,6,.40);
 lateArchitecture.disc(x-1.6,.989,z,.49,brass,8);
 lateObstacles.push({x:x-1.6,z,r:.48});
 for(const dz of [-.19,.19])lateArchitecture.cone(x-1.59,.99,z+dz,.09,.16,[.74,.70,.60],6,.11);
 lateArchitecture.ring(lamp.x,.09,lamp.z,1.25,brass,32,.08);
 for(const [lx,lz] of orbitLampSites){
  lateArchitecture.cone(lx,0,lz,.21,.18,brass,6,.18);
  lateArchitecture.cone(lx,.18,lz,.12,1.20,metal,6,.12);
  lateArchitecture.cone(lx,1.67,lz,.21,.13,brass,6,.17);
 }
 // Below the deck, a distant crescent lets the viewing bay look out into space.
 lateBackdrop.disc(-41,-2.82,10,12,[.23,.33,.52],48);
 lateBackdrop.disc(-38,-2.79,8,11,[.13,.19,.33],48);
 lateBackdrop.ring(-41,-2.77,10,14.5,[.44,.43,.57],56,.2,-.45,3.4);
}
const lateBackdropMesh=isSnow?null:lateRenderer.upload(lateBackdrop),lateTerrainMesh=lateRenderer.upload(lateTerrain),lateArchitectureMesh=lateRenderer.upload(lateArchitecture);
const lateFallback=lateRenderer.texture('late-fallback-actor',c=>{
 c.fillStyle='#20304066';c.beginPath();c.ellipse(64,119,27,6,0,0,Math.PI*2);c.fill();c.fillStyle=isSnow?'#536c89':'#76608e';c.beginPath();c.moveTo(43,45);c.lineTo(85,45);c.lineTo(96,111);c.lineTo(32,111);c.fill();c.fillStyle='#e0cfb5';c.beginPath();c.ellipse(64,29,18,23,0,0,Math.PI*2);c.fill();c.fillStyle='#25354a';c.fillRect(43,5,42,16);
});
const lateLabelTextures=new Map();
whenUiFontReady(()=>{
 for(const o of lateConfig.objects){if(o.kind==='secret')continue;lateLabelTextures.set(o.id,lateRenderer.texture('late-label-'+o.id,c=>{c.font='36px '+UI_CANVAS_FONT;c.textAlign='center';c.shadowColor='#132034';c.shadowBlur=7;c.fillStyle=isSnow?'#29485d':'#ece4cf';if(isSnow){c.shadowColor='#fff';c.shadowBlur=5;}c.strokeStyle=isSnow?'#eef7fb':'#20243b';c.lineWidth=5;c.lineJoin='round';c.strokeText(o.name,256,41,480);c.fillText(o.name,256,41,480);},512,64));}
});
function lateGroundDetails(){
 const g=new Geometry(),c=isSnow?[.59,.79,.88]:[.77,.64,.93];
 const finale=lateOrbitFinale();
 if(isSnow){
  for(const [x,z] of snowStakes){
   const flutter=Math.sin(lateClock*2.1+z)*.22;
   g.tri([x,1.65,z],[x,1.35,z],[x+.85,1.45+flutter*.3,z+flutter],[.82,.4,.21]);
  }
 }else{
  for(const [i,[x,z,index]] of orbitLampSites.entries()){
   const lit=lateState.boss?orbitReducedMotion?.matches?1:clamp((lateClock-lateOrbitWake-i*.26)/1.05,0,1):i===1?.37:.10;
   const color=orbitSignalColors[index].map(c=>c*(.24+.76*lit));
   g.cone(x,1.24,z,.17,.44,color,6,.17);
   if(lit>.55){
    g.ring(x,.098,z,.5,color.map(c=>c*.67),18,.075);
    g.ring(x,.098,z,.70,color.map(c=>c*.44),18,.10);
   }
  }
  if(lateState.boss){
   const light=orbitReducedMotion?.matches?1:clamp((lateClock-lateOrbitWake-1.55)/1.25,0,1);
   for(const side of [-1,1])for(let i=0;i<8;i++){
    const x=side*2.42,z=-38+i*2.05,glow=light*clamp(1.18-i*.08,0,1);
    g.quad([x-.055,.088,z],[x+.055,.088,z],[x+.055,.088,z+.88],[x-.055,.088,z+.88],[.72*glow,.60*glow,.40*glow]);
   }
  }
  for(const o of lateConfig.objects){
   if(o.kind!=='relay')continue;
   const t=(lateClock*.24+Math.abs(o.x)*.1)%1;
   const index=orbitRelays.indexOf(o.id);
   if(!finale||lateState.finalSignals[index])g.disc(o.x*(1-t),.125,o.z+(-21-o.z)*t,finale?.24:.19,finale?orbitSignalColors[index]:[.83,.81,.66],6);
  }
 }
 for(const o of lateConfig.objects){
  if(o.kind==='portal'&&!lateState.ending)continue;
  if(o.kind==='secret'){
   if(isSnow){g.cone(o.x,.4,o.z,.2,.35,[.83,.71,.43],8,.07);g.ring(o.x,.07,o.z,.5,[.81,.86,.84],20,.04);}
   else{g.cone(o.x,.05,o.z,.9,.5,[.55,.46,.65],4,.9);g.cone(o.x,.5,o.z-.5,.8,.7,[.63,.52,.72],4,.8);}continue;
  }
  if(o.kind==='gate'||o.kind==='portal'){
   const active=o.kind==='portal'||canEnterLateBoss(lateState);g.ring(o.x,.09,o.z,3,[.7,.72,.8],48,.12);
   for(const side of[-1,1]){g.cone(o.x+side*2.5,0,o.z,.5,4.4,isSnow?[.62,.73,.8]:[.47,.4,.61],7,.32);g.cone(o.x+side*2.5,4.4,o.z,.55,.6,[.84,.74,.5],7);}
   for(let i=0;i<14;i++){const a=i/13*Math.PI;g.cone(o.x+Math.cos(a)*2.5,4.2+Math.sin(a)*2.1,o.z,.29,.45,active?c:[.4,.47,.58],6,.24);}
  }
  if(o.kind==='echo'){g.ring(o.x,1.8,o.z,.7,c,32,.09);g.cone(o.x,1.85,o.z,.19,.65,[.85,.88,.8],5);}
  if(o.kind==='console'){g.ring(o.x,.91,o.z,1.25,[.81,.74,.56],40,.07);g.cone(o.x,1,o.z,.14,.65,c,5);}
  if(finale&&o.id==='assembly'){
   lateState.finalSignals.forEach((received,index)=>{
    if(received)g.ring(o.x,1.05+index*.42,o.z,1.55+index*.3,orbitSignalColors[index],32,.12);
   });
  }
  if(o.kind==='relay'){
   const index=orbitRelays.indexOf(o.id),complete=lateState.relays[index];
   if(finale){
    const received=lateState.finalSignals[index],tone=orbitSignalColors[index];
    const height=received?1.65:1.65+Math.sin(lateClock*2+index)*.22;
    const wake=clamp((lateClock-lateOrbitWake-index*.35)/.6,0,1);
    if(wake>0)g.ring(o.x,height,o.z,(received?2.08:1.7)*wake,tone,32,received?.16:.1);
    if(!received&&wake>0)g.cone(o.x,2.18,o.z,.23,1.2*wake,tone,5);
   }
   for(let k=0;k<3;k++){const a=lateClock*.3+k*Math.PI*2/3;g.cone(o.x+Math.cos(a)*1.7,1.8+Math.sin(a*2)*.3,o.z+Math.sin(a)*1.7,.25,.7,complete?[.59,.93,.82]:c,6);}
   g.ring(o.x,1.2,o.z,1.25,complete?[.57,.92,.8]:[.72,.64,.87],40,.12);
  }
 }
 // Particle positions are deterministic presentation, independent of the gameplay clock and random state.
 for(let i=0;i<(lateSoft?28:65);i++){
  const x=latePlayer.x+Math.sin(i*7.13)*23+Math.sin(lateClock*.18+i)*.6,z=latePlayer.z+Math.cos(i*4.71)*25,y=isSnow?1+((i*1.37+18-lateClock*.65)%12+12)%12:3+(i*.73)%9;
  if(isSnow)g.cone(x,y,z,.035,.065,[.94,.96,.97],3);else g.cone(x,y+Math.sin(lateClock*.6+i)*.3,z,.04,.08,[.88,.79,.99],4);
 }
 lateRenderer.drawDynamic(g);
 for(const o of lateConfig.objects){
  if(o.kind==='npc')lateRenderer.sprite(lateArt.actor(o.actor,lateFallback),o.x,0,o.z,1.85,2.6);
  if(o.kind==='secret'||o.kind==='portal'&&!lateState.ending)continue;
  const label=lateLabelTextures.get(o.id);
  if(label&&distance(o,latePlayer)<17)lateRenderer.sprite(label,o.x,o.kind==='gate'?6.9:o.kind==='npc'?3.4:o.kind==='field'?1.65:2.7,o.z,6.8,1.0);
 }
}
function lateArenaDraw(){
 const b=lateArena,g=new Geometry(),colors=isSnow?[.61,.79,.9]:[.72,.57,.9];
 g.ring(0,.1,-64,12,colors,64,.18);g.ring(0,.13,-64,9.2,[.48,.58,.7],64,.05);
 for(let i=0;i<12;i++){const a=i*Math.PI/6;g.cone(Math.cos(a)*12,.1,-64+Math.sin(a)*12,.34,2.1,i%3?colors:[.87,.74,.47],7,.14);}
 if(!isSnow&&!b.trial){
  const quiet=b.phase==='won';
  for(const [i,anchor] of ORBIT_FINAL_ANCHORS.entries()){
   const lit=b.pattern==='answer'&&b.phase!=='announce'&&b.step===i;
   const tone=orbitSignalColors[i],color=tone.map(v=>v*(quiet||lit?.9:.57));
   g.ring(anchor.x,.095,anchor.z,lit?1.05:.85,color,28,.085);
   g.disc(anchor.x,.099,anchor.z,.2,color,8);
   g.ring(0,.095,-64,11.15,color,16,.17,(i+.1)*Math.PI*2/3,(i+.89)*Math.PI*2/3);
  }
 }
 const d=LATE_DEVICE;g.cone(d.x,.1,d.z,.65,.8,[.57,.55,.54],7,.42);g.ring(d.x,.14,d.z,1.3,b.diverted?[.4,.94,.78]:[.87,.74,.46],32,.09,.35,Math.PI*2-.35);
 if(['warn','strike','returnWarn','returnStrike'].includes(b.phase))for(const h of b.hazards){
  const attacking=b.phase==='strike'||b.phase==='returnStrike';
  if(h.halfWidth){
   const left=h.x-h.halfWidth,right=h.x+h.halfWidth,far=h.z-h.halfLength,near=h.z+h.halfLength;
   const tint=attacking?[1,.7,.47]:[.73,.63,.91];
   g.quad([left,.155,far],[right,.155,far],[right,.155,near],[left,.155,near],attacking?[.7,.37,.28]:[.28,.25,.43]);
   for(const x of [left,right-.12])g.quad([x,.173,far],[x+.12,.173,far],[x+.12,.173,near],[x,.173,near],tint);
   const progress=attacking?1:clamp(b.time/lateWarnDuration(b),0,1),z=far+(near-far)*progress;
   g.quad([left,.18,z-.19],[right,.18,z-.19],[right,.18,z],[left,.18,z],tint);
   continue;
  }
  if(!h.real){for(let i=0;i<8;i++)g.ring(h.x,2.1+Math.sin(lateClock*2)*.2,h.z,h.r,[.8,.88,.96],24,.04,i*Math.PI/4,i*Math.PI/4+.3);continue;}
  g.disc(h.x,.09,h.z,.42,[.19,.37,.51],20);g.ring(h.x,.17,h.z,h.r,attacking?[1,.48,.35]:b.pattern==='snow'||b.pattern==='echo'?[.24,.62,.91]:[.95,.65,.42],48,attacking?.2:.1);
  const fraction=attacking?1:b.time/lateWarnDuration(b);
  if(!attacking)g.ring(h.x,.18,h.z,Math.max(.1,h.r*clamp(fraction,0,1)),[.67,.82,.9],32,.045);
  else for(let i=0;i<12;i++){const a=i/12*Math.PI*2;g.cone(h.x+Math.cos(a)*h.r,.15,h.z+Math.sin(a)*h.r,.1,1.1,[.64,.85,.97],5);}
 }
 lateRenderer.drawDynamic(g);
 lateRenderer.drawDynamic(makeLateBossModel(isSnow?'mumyeong':'hwanseong',0,0,-64,orbitReducedMotion?.matches?0:lateClock,b,lateSoft));
 if((b.pattern==='snow'||b.pattern==='echo')&&b.phase==='warn')for(const h of b.hazards.filter(h=>!h.real))lateRenderer.sprite(lateArt.actor('elder',lateFallback),h.x,.5,h.z,2.4,3.3,.25);
}
function drawOrbitConvergence(){
 const elapsed=lateClock-orbitConvergence;
 if(elapsed>=4.2)return;
 const still=orbitReducedMotion?.matches;
 const g=new Geometry();g.alpha=still?.72:Math.min(1,elapsed*4,(4.2-elapsed)*.85);
 for(const [index,id]of orbitRelays.entries()){
  // Start each ribbon at its physical relay and end above the same table.
  const relay=lateConfig.objects.find(o=>o.id===id),color=orbitSignalColors[index];
  const span=still?1:clamp((elapsed-index*.22)/1.12,0,1);
  const point=(t,offset)=>[relay.x*(1-t)+offset,1.35+5.6*Math.sin(t*Math.PI)+t*(2.03+index*.36),relay.z+(-21-relay.z)*t];
  const pieces=lateSoft?10:18;
  for(let i=0;i<pieces&&i/pieces<span;i++){
   const a=i/pieces,b=Math.min((i+1)/pieces,span),width=.095+.23*Math.sin(b*Math.PI);
   g.quad(point(a,-width),point(a,width),point(b,width),point(b,-width),color);
  }
  if(span===1)g.ring(0,3.38+index*.36,-21,1.05+index*.60,color,32,.14);
 }
 lateRenderer.drawDynamic(g);
}
function lateDraw(alpha=1,dt=1/60){
 const pose=lateMotion.sample(latePlayer,alpha,dt,{frozen:!lateStarted||latePaused||!!lateDialogue||lateOverlay,dashing:(lateArena?.dashing||latePlayer.dashing)>0});
 motionTelemetry(lateEl('lateWorld'),latePlayer,pose,lateSimulationClock);
 lateRenderer.begin(lateCamera.x,lateCamera.z,.011);if(lateBackdropMesh)lateRenderer.mesh(lateBackdropMesh);lateRenderer.mesh(lateTerrainMesh);
 if(lateArena)lateArenaDraw();else{lateRenderer.mesh(lateArchitectureMesh);lateGroundDetails();if(lateOrbitFinale())drawOrbitConvergence();}
 const combatPose=combatSpritePose(lateEffects,alpha,pose.dashBlend,lateArena?.inv||latePlayer.inv,lateClock);
 lateRenderer.sprite(lateArt.hero(pose,lateFallback),pose.x,pose.bob,pose.z,1.9*pose.width*combatPose.width,2.65*pose.height*combatPose.height,combatPose.opacity);
 lateVFX.draw(lateEffects,[],lateClock);lateRenderer.finish();
}
function lateMapDraw(){
 const c=lateEl('lateMap').getContext('2d');if(!c)return;c.clearRect(0,0,180,180);c.fillStyle=isSnow?'#213a5077':'#161a3488';c.beginPath();c.arc(90,90,83,0,Math.PI*2);c.fill();
 const point=(x,z)=>[90+x*2.4,24+(z+46)*2.04];c.strokeStyle='#c2d9dd33';c.beginPath();c.moveTo(...point(0,16));c.lineTo(...point(0,-44));c.stroke();
 const target=isSnow?snowObjective(lateState).marker:lateOrbitFinale()?'assembly':null;
 for(const o of lateConfig.objects){
  if(o.kind==='secret'||o.kind==='portal'&&!lateState.ending)continue;
  const[x,y]=point(o.x,o.z),pending=o.id===target;
  c.fillStyle=pending?'#ffe396':o.kind==='npc'?'#e3d2a8':lateState.heard.includes(o.id)?'#9bcfc7':'#bedce6';
  c.beginPath();c.arc(x,y,pending?5:o.kind==='gate'?4:2.6,0,Math.PI*2);c.fill();
 }
 const[x,y]=point(latePlayer.x,latePlayer.z);c.fillStyle='#fff3c5';c.beginPath();c.arc(x,y,3.3,0,Math.PI*2);c.fill();c.font='12px '+UI_CANVAS_FONT;c.textAlign='center';c.fillStyle='#c8d9dd';c.fillText('N',90,15);
}
function lateUpdateHUD(){
 lateSet('travelerName',isSnow?travelerName(lateState):latePriorName);
 const arena=!!lateArena;lateEl('lateBossHud').hidden=!arena;lateEl('lateObjective').hidden=arena;lateEl('lateMap').hidden=arena;lateEl('lateQuest').hidden=arena||!(isSnow?lateState.chime:lateState.tomorrow);
 const finale=lateOrbitFinale()&&lateStarted&&!arena;
 const received=finale?lateState.finalSignals.filter(Boolean).length:0;
 const endingDialogue=finale&&(lateDialogue?.lines===lateConfig.endings.shared||lateDialogue?.lines===lateConfig.endings.guarded);
 const score=finale?(endingDialogue||received===0?.42:received===3?.85:.62):!isSnow&&lateArena?.phase==='won'?.42:1;
 if(score!==lateScoreScene){
  lateScoreScene=score;
  if(window.parent!==window)window.parent.postMessage({type:'recommand-orbit-score',chapter:latePlanet,level:score},'*');
 }
 lateEl('latePractice').hidden=!lateState.boss||arena;lateSet('latePause',latePaused?'계속하기':'일시정지');
 if(arena){
  const b=lateArena,dodge='K 회피 '+(b.dash>0?b.dash.toFixed(1)+'초':'준비');
  lateSet('lateBossName',b.trial?RELAY_TEXT[b.trial].title+' · 반응 시험':lateConfig.boss);
  lateEl('lateBossHealth').parentElement.hidden=!!b.trial;
  lateEl('lateBossHealth').style.width=(b.hp/b.max*100)+'%';
  lateEl('lateHeroHealth').style.width=b.hero+'%';
  lateSet('lateBossNumbers',(b.trial?'':b.hp+' / '+b.max+' · ')+'여행자 '+b.hero+' / 100');
  lateSet('lateBossPhase',latePhaseText(b));
  lateSet('lateBossMessage',b.message||(b.trial?'바닥 자국을 보고 한 차례의 공격을 피하세요.':'바닥에 자국이 남는 원을 피하고, 명령핵이 열릴 때 공격하세요.'));
  lateSet('lateBossSkills',b.trial?dodge:'J 검격 · L 파동 '+(b.wave>0?b.wave.toFixed(1)+'초':'준비')+' · '+dodge);
  lateSet('latePrompt',b.phase==='returnWarn'&&!b.diverted&&distance(latePlayer,LATE_DEVICE)<3.1?'E · 갈라진 원 / 회수 예고 때 우회':'');
  return;
 }
 let objective,hint;
 if(isSnow){objective=snowObjective(lateState).text;hint='증언 '+lateState.heard.filter(x=>['keeper','walker'].includes(x)).length+' / 2 · 과거 장면 '+lateState.heard.filter(x=>!['keeper','walker'].includes(x)).length+' / 3\n대조 '+lateState.compared.filter(Boolean).length+' / 3';}
 else if(finale){objective=received===3?'응답의 원탁에서 마지막 결정을 내리세요.':'응답의 원탁에서 돌아온 목소리를 들으세요.';hint='마지막 수신 '+received+' / 3';}
 else{const j=lateJourney();objective=lateState.ending?'환성 완료 · 내일을 위한 열린 항로':lateState.relays.every(Boolean)?'최초 명령의 관리핵으로 향하세요.':'세 응답대에서 앞선 명령의 반응을 시험하세요.';hint='반응 시험 '+lateState.relays.filter(Boolean).length+' / 3 · 응답 회선 '+orbitRelays.filter((k,i)=>j[k]&&lateState.invited[i]).length+' / 3\n현재 기록을 바꾸면 귀환 후 반응에도 반영됩니다.';}
 lateSet('objectiveText',objective);lateSet('objectiveHint',hint);
 lateSet('objectiveSave',lateSaveError?'자동 저장 불가 · 진행 보관을 사용하세요.':'');
 [...lateEl('progressDots').children].forEach((e,i)=>e.classList.toggle('done',(isSnow?lateState.compared:finale?lateState.finalSignals:lateState.relays)[i]));
 lateSet('questName',isSnow?'누구도 부르지 않은 이름':'내일을 위한 빈 의자');lateSet('questHint',isSnow?(lateState.asked?'작은 종의 약속 · 오늘의 대답을 기억한다.':'루미에게 어디에 머물고 싶은지 물어보자.'):'“내일은 또 물어봐 줘요.”');
 const o=lateNearest();lateSet('latePrompt',lateDialogue||lateOverlay?'':o?'E · '+o.name:'');lateMapDraw();
}

function latePauseToggle(){if(!lateStarted||lateDialogue||lateOverlay)return;latePaused=!latePaused;lateKeys.clear();lateUpdateHUD();lateEl('lateWorld').focus();}
function lateOpenJournal(){
 if(lateDialogue||lateOverlay||!lateStarted)return;lateOverlay=true;lateKeys.clear();const box=lateEl('journalEntries');box.replaceChildren();
 const entries=isSnow?lateState.heard.map(id=>lateConfig.evidence[id]):['garden','sea','snow'].map((key,i)=>({title:RELAY_TEXT[key].title,lines:[lateState.relays[i]?RELAY_TEXT[key].test:'반응 시험을 아직 마치지 않았다.',lateState.invited[i]?(lateJourney()[key]?'주민의 응답 회선이 연결되었다.':'질문을 보내고 응답을 기다리고 있다.'):'기존 관리 회선 유지 중.']}));
 if(isSnow)lateState.compared.forEach((v,i)=>{if(v)entries.push({title:'대조 · '+lateConfig.reconstructions[i].title,lines:[lateConfig.reconstructions[i].explanation]});});
 if(isSnow&&lateState.nameRevealed)entries.push({title:'기록에 남은 서명',lines:NAME_RECORD});
 if(isSnow&&lateState.nameAccepted)entries.push({title:'당신을 부르는 말',lines:NAME_ACCEPTANCE});
 if(lateState.chime)entries.push({title:'누구도 부르지 않은 이름',lines:[lateState.asked?'“나를 알아보지 못해도 괜찮아. 오늘의 대답부터 기억해 줄래?”':'작은 종에 이름 대신 돌아왔다는 소리를 남겼다.']});
 if(lateState.tomorrow)entries.push({title:'내일을 위한 빈 의자',lines:['루미: “오늘은 여기 남고 싶어요. 내일은 또 물어봐 줘요.”']});
 if(lateState.fieldNoteRead)entries.push({title:lateFieldNote.name,lines:lateFieldNote.lines});
 if(!entries.length)entries.push({title:'첫 발자국',lines:['아직 직접 들은 증언이 없다. 사람에게 말을 걸고 남아 있는 장면을 조사하자.']});
 for(const e of entries){const card=document.createElement('article');card.className='journal-entry';const title=document.createElement('h3'),p=document.createElement('p');title.textContent=e.title;p.textContent=e.lines.join('\n\n');card.append(title,p);box.append(card);}
 lateEl('lateJournal').hidden=false;lateEl('closeLateJournal').focus();
}
function lateCloseOverlay(id){lateEl(id).hidden=true;lateOverlay=false;lateKeys.clear();lateEl('lateWorld').focus();lateUpdateHUD();}
function lateDownload(name,data){const url=URL.createObjectURL(new Blob([data],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);}
function lateOpenFiles(){if(lateDialogue||lateOverlay||lateArena)return;lateOverlay=true;lateKeys.clear();lateEl('lateFilePanel').hidden=false;lateSet('lateFileStatus','다른 주소에서 진행을 이어가려면 내보낸 파일을 이곳에서 가져오세요.');lateEl('lateImportChoices').replaceChildren();lateEl('closeLateFiles').focus();}
lateEl('lateContinue').onclick=()=>lateStart(true);lateEl('lateNew').onclick=()=>lateStart(false);lateEl('lateNext').onclick=lateAdvance;
lateEl('lateInteract').onclick=lateInteract;lateEl('lateSlash').onclick=()=>lateAttack('slash');lateEl('lateWave').onclick=()=>lateAttack('wave');lateEl('lateDash').onclick=lateDash;
lateEl('latePause').onclick=latePauseToggle;lateEl('lateRecords').onclick=lateOpenJournal;lateEl('closeLateJournal').onclick=()=>lateCloseOverlay('lateJournal');lateEl('lateFiles').onclick=lateOpenFiles;lateEl('closeLateFiles').onclick=()=>{lateImportPending=null;lateCloseOverlay('lateFilePanel');};
lateEl('latePractice').onclick=()=>{if(!lateState.boss||lateDialogue||lateOverlay)return;lateEnterArena(null,true);};
lateEl('endingExplore').onclick=()=>lateCloseOverlay('endingSplash');lateEl('endingTravel').onclick=()=>{lateCloseOverlay('endingSplash');if(isSnow)lateTravel('hwanseong',true);else lateTravelMenu();};
function lateShowCredits(open){
 lateEl('endingSplash').hidden=open;
 lateEl('lateCredits').hidden=!open;
 lateEl(open?'creditsClose':'endingCredits').focus();
 if(window.parent!==window)window.parent.postMessage({type:'recommand-orbit-credits',chapter:latePlanet,open},'*');
}
if(!isSnow){
 lateEl('endingCredits').onclick=()=>lateShowCredits(true);
 lateEl('creditsClose').onclick=()=>lateShowCredits(false);
}
lateEl('lateExport').onclick=()=>{if(!lateStarted&&!lateLoad.state){lateSet('lateFileStatus','아직 시작한 진행이 없습니다. 저장 원본 보관을 사용하세요.');return;}lateSave();lateDownload('RECOMMAND-'+latePlanet+'-save.json',JSON.stringify(lateState,null,2));lateSet('lateFileStatus','현재 행성의 진행 파일을 내보냈습니다.');};
lateEl('lateExportRaw').onclick=()=>{
 try{const entries={};for(const suffix of['','.backup','.unreadable'])entries[suffix||'primary']=localStorage.getItem(LATE_KEYS[latePlanet]+suffix);lateDownload('RECOMMAND-'+latePlanet+'-originals.json',JSON.stringify({format:'RECOMMAND-RECOVERY',planet:latePlanet,entries},null,2));lateSet('lateFileStatus','저장 원본과 백업을 변경 없이 보관했습니다.');}catch(e){lateSet('lateFileStatus','저장소 접근 실패: '+e.message);}
};
lateEl('lateImport').onclick=()=>lateEl('lateSaveFile').click();
lateEl('lateSaveFile').onchange=async e=>{
 const file=e.target.files?.[0];if(!file)return;
 try{
  if(file.size>500000)throw Error('파일이 너무 큽니다.');const data=JSON.parse(await file.text());
  if(data.format==='RECOMMAND-RECOVERY'){let valid=null;for(const key of['primary','.backup']){try{if(data.entries?.[key]){valid=decodeLate(data.entries[key],latePlanet);break;}}catch{}}if(!valid)throw Error('원본과 백업에서 유효한 진행을 찾지 못했습니다. 원본은 변경하지 않았습니다.');lateImportPending=valid;}
  else lateImportPending=decodeLate(data,latePlanet);
  lateSet('lateFileStatus','이 파일의 진행으로 현재 행성을 교체할까요? 기존의 읽을 수 있는 진행은 자동 백업됩니다.');const choices=lateEl('lateImportChoices');choices.replaceChildren();
  lateButton(choices,'교체하여 가져오기',()=>{
   const previous=lateState;try{lateSaveGuard.write(()=>writeLate(localStorage,lateImportPending));lateState=lateImportPending;lateImportPending=null;lateStarted=true;Object.assign(latePlayer,lateState.player);lateCamera.x=latePlayer.x;lateCamera.z=latePlayer.z;lateEl('lateStart').hidden=true;lateEl('lateImportChoices').replaceChildren();lateSet('lateFileStatus','가져왔습니다. 돌아가기를 누르면 이어집니다.');lateUpdateHUD();}catch(err){lateState=previous;lateSet('lateFileStatus','저장 실패: '+err.message+' · 기존 화면의 진행을 유지합니다.');}
  },true);lateButton(choices,'취소',()=>{lateImportPending=null;choices.replaceChildren();lateSet('lateFileStatus','취소했습니다. 기존 진행을 유지합니다.');});
 }catch(err){lateImportPending=null;lateEl('lateImportChoices').replaceChildren();lateSet('lateFileStatus','가져오기 실패: '+err.message);}
 e.target.value='';
};
for(const b of document.querySelectorAll('[data-late-key]')){
 b.onpointerdown=e=>{if(!lateStarted||latePaused||lateDialogue||lateOverlay)return;e.preventDefault();b.setPointerCapture(e.pointerId);lateKeys.add(b.dataset.lateKey);};
 b.onpointerup=b.onpointercancel=b.onlostpointercapture=()=>lateKeys.delete(b.dataset.lateKey);
}
document.querySelector('[data-previous]').onclick=e=>{e.preventDefault();lateTravel(lateConfig.previous);};
addEventListener('keydown',e=>{
 const k=e.key.toLowerCase();if(e.target?.tagName==='INPUT')return;if(lateDialogue&&e.repeat&&(k==='enter'||k===' ')){e.preventDefault();return;}
 if(['BUTTON','A','SUMMARY'].includes(e.target?.tagName)&&['enter',' '].includes(k))return;
 if(['arrowup','arrowdown','arrowleft','arrowright',' '].includes(k))e.preventDefault();if(e.repeat)return;
 if(k==='escape'){
  if(lateImportPending){lateImportPending=null;lateEl('lateImportChoices').replaceChildren();return;}
  if(!isSnow&&!lateEl('lateCredits').hidden){lateShowCredits(false);return;}
  if(lateOverlay){for(const id of['lateJournal','lateFilePanel','endingSplash'])if(!lateEl(id).hidden){lateCloseOverlay(id);return;}}latePauseToggle();return;
 }
 if(lateOverlay)return;if(k==='e'||k==='enter'&&lateDialogue){lateInteract();return;}
 if(!lateStarted||latePaused||lateDialogue)return;
 if(k==='m'){lateEl('lateMap').classList.toggle('hidden');return;}
 if(k==='k'||k===' '){lateDash();return;}if(k==='l'){lateAttack('wave');return;}lateKeys.add(k);if(k==='j')lateAttack('slash');
});
addEventListener('keyup',e=>lateKeys.delete(e.key.toLowerCase()));
function lateSuspend(){lateKeys.clear();if(lateStarted&&!lateDialogue&&!lateOverlay)latePaused=true;lateSave();lateUpdateHUD();}
addEventListener('blur',()=>{lateKeys.clear();if(!launcherBackupOpen(window))lateSuspend();});document.addEventListener('visibilitychange',()=>{if(document.hidden)lateSuspend();});addEventListener('pagehide',lateSave);
lateEl('lateWorld').addEventListener('webglcontextlost',e=>{e.preventDefault();latePaused=true;lateSave();lateToast('화면 연결이 중단되었습니다. 진행은 보관했으며 새로고침 후 이어갈 수 있습니다.');});
if(!lateLoad.state)lateEl('lateContinue').hidden=true;
lateSet('saveNotice',lateLoad.error?'기록 확인: '+lateLoad.error+'\n기존 원본은 삭제하지 않았습니다. 상단 진행 보관에서 원본을 남길 수 있습니다.':lateLoad.state?(lateLoad.source==='backup'?'이전 자동 저장을 발견했습니다. 기억 이어가기로 복구합니다.':'이 행성의 저장된 여정을 발견했습니다.'):'이 주소에 저장된 '+lateConfig.name+' 기록이 없습니다. 앞선 행성의 기록은 유지됩니다.');
lateUpdateHUD();
const lateSimulationClock=new FixedStepClock(),lateRender=new RenderCadence();
runVisibleFrames((now,elapsed)=>{
 const step=lateSimulationClock.advance(elapsed,lateTick);
 const dt=lateRender.take(now,!lateStarted||latePaused||lateOverlay?10:lateDialogue?30:60);
 if(dt)lateDraw(step.alpha,dt);
 if((lateHUDClock+=step.dt)>=.1){lateHUDClock=0;lateUpdateHUD();}
});
window.dispatchEvent(new Event('recommand-ready'));

if(window.parent&&window.parent!==window)backupCanSave=installBackupBridge({window,parent:window.parent,chapter:latePlanet,flush:()=>!lateStarted||lateSave(),pause:()=>{const previous=latePaused;latePaused=true;lateKeys.clear();return previous;},resume:previous=>{latePaused=previous;lateKeys.clear();}});
