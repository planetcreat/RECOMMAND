import {readTravelerName} from './late-state.js';
import {installBackupBridge,chapterSaveGuard,CHAPTER_SAVE_CONFLICT} from './backup-bridge.js';
import {Renderer,Geometry} from './engine.js';
import {WorldArt,visualTerrain,UI_CANVAS_FONT,whenUiFontReady} from './art.js';
import {makeBossModel} from './boss-models.js';
import {SoftwareRenderer} from './software.js';
import {CombatVFX,combatSpritePose} from './vfx.js';
import {clamp,normalize,resolveMove,seeded,distance,MotionPresenter,CharacterMotor,FixedStepClock,RenderCadence,runVisibleFrames,motionTelemetry} from './math.js';
import {TIDE_SAVE_KEY,TIDE_INITIAL,HARBOR_START,HARBOR_LIMITS,tideState,harborTideVisual,tideDescription,observeTide,tideIntel,harborObjectiveText,loadTide,writeTide,SWAEHAE_SCENES,boatAction,tickBoat,boatPosition,boatHint} from './tide.js';
import {BELROK,BELROK_PHASES,createBelrok,startBelrok,tickBelrok,hitBelrok,dashBelrok,divertBelrok,belrokPhaseText,BELROK_CLUE,BELROK_ENDING} from './belrok.js';
const el=id=>document.getElementById(id);
let seaRenderer;
if(document.documentElement?.dataset?.qaRenderer!=='software'){
 try{seaRenderer=new Renderer(el('chapterWorld'));seaRenderer.backend='webgl';}catch{}
}
if(!seaRenderer){const c=document.createElement('canvas');c.id='chapterWorld';c.tabIndex=0;c.setAttribute('aria-label','쇄해의 제방 항구');el('chapterWorld').replaceWith(c);seaRenderer=new SoftwareRenderer(c);}
const seaArt=new WorldArt(seaRenderer);
const seaSoft=seaRenderer.backend==='software';if(seaSoft)Geometry.lowDetail=true;
const seaHeight=()=>0,seaVFX=new CombatVFX(seaRenderer,seaHeight),seaKeys=new Set(),seaEffects=[],seaObstacles=[],seaRandom=seeded(56241);
const seaSaveGuard=chapterSaveGuard(key=>localStorage.getItem(key),TIDE_SAVE_KEY);
const seaLoad=loadTide(key=>localStorage.getItem(key));
let seaState=seaLoad.state??structuredClone(TIDE_INITIAL),seaPaused=false,seaDialog=null,seaClock=0,seaCooldown=0,seaSaveFailed=false,seaSaveConflict=false,backupCanSave=()=>true;
const seaPlayer={...(seaState.player??HARBOR_START),face:{x:0,z:-1},walk:0};
const seaMotion=new MotionPresenter(seaPlayer),seaMotor=new CharacterMotor();let seaVisual=seaMotion.sample(seaPlayer);
const seaBoss=createBelrok();let seaArena=false,seaTideVisual=harborTideVisual(tideState(seaState.gates));
const seaSaveBlocked=seaLoad.unreadable&&!seaLoad.state;
function saveSea(){
 if(!backupCanSave())return true;
 if(seaSaveBlocked)return false;
 if(!seaArena&&(seaState.player||seaPlayer.x!==HARBOR_START.x||seaPlayer.z!==HARBOR_START.z))
  seaState.player={x:seaPlayer.x,z:seaPlayer.z};
 try{seaSaveGuard.write(()=>writeTide(localStorage,seaState));seaSaveFailed=seaSaveConflict=false;return true;}
 catch(error){seaSaveFailed=true;seaSaveConflict=error.code==='RECOMMAND_SAVE_CONFLICT';return false;}
}
function seaSaveNotice(){
 if(seaSaveBlocked)return window.parent===window
  ?'쇄해 기록을 읽을 수 없어 이 세션은 저장하지 않습니다.'
  :'쇄해 기록을 읽을 수 없어 이 세션은 저장하지 않습니다. 진행 보관에서 기존 기록을 확인하세요.';
 if(seaSaveConflict)return CHAPTER_SAVE_CONFLICT;
 if(seaSaveFailed)return '쇄해 진행을 저장하지 못했습니다.';
 return seaLoad.source==='backup'?'이전 자동 저장에서 쇄해 기록을 불러왔습니다.':'';
}
function seaTalk(title,lines,after){seaKeys.clear();seaDialog={title,lines,index:0,after};el('chapterPause').disabled=true;el('chapterSpeaker').textContent=title;el('chapterText').textContent=lines[0];el('chapterDialog').classList.remove('hidden');el('chapterDialog').scrollTop=0;el('chapterNext').focus({preventScroll:true});}
function seaAdvance(){if(!seaDialog)return;if(++seaDialog.index<seaDialog.lines.length){el('chapterText').textContent=seaDialog.lines[seaDialog.index];el('chapterDialog').scrollTop=0;return;}const cb=seaDialog.after;seaDialog=null;el('chapterPause').disabled=false;el('chapterDialog').classList.add('hidden');cb?.();saveSea();if(!seaDialog)el('chapterWorld').focus();}
const dockWorker={x:8,z:11,kind:'dockworker',name:'해온 · 부두 정비공'};
const dockLog={x:11.4,z:9,kind:'docklog',name:'부두 등불 교대표'};
const dockLogLines=['판자를 긁어 색 대신 홈을 새겼다. “안개가 두꺼운 날엔 색을 못 보니, 줄을 잡은 사람이 홈을 만져 확인한다.”','출항 명단이 비어 있는 날에도 등불 교대는 적혀 있다. 해온은 “돌아올 사람이 없는지 어떻게 알아요?”라고 덧붙였다.'];
const seaObjects=[dockWorker,dockLog,{x:4,z:3,kind:'naru',name:'나루 · 제방지기'},{x:-6,z:9,kind:'child',name:'도하 · 작은 배의 주인'},{x:-12,z:-4,kind:'gate',index:0,name:'서쪽 저류 수문'},{x:12,z:-15,kind:'gate',index:1,name:'동쪽 배수 수문'},{x:0,z:-14,kind:'gauge',name:'중앙 수압계'},{x:0,z:-32,kind:'foregate',name:'문지기의 수문'},{x:-8.5,z:-12,kind:'return',name:'오래된 되돌림 수로'},{x:-4.7,z:13,kind:'launch',name:'작은 배의 선착장'}];
function seaVisible(o){return o.kind==='return'?(seaState.boat.stage!=='unknown'||seaState.boat.met&&tideIntel(seaState)&&tideState(seaState.gates)==='draining'):o.kind==='launch'?['repaired','sailing','returned','complete'].includes(seaState.boat.stage):true;}
function seaNearest(){return seaObjects.filter(o=>seaVisible(o)&&distance(o,seaPlayer)<3.7).sort((a,b)=>distance(a,seaPlayer)-distance(b,seaPlayer))[0];}
function seaInteract(){if(seaPaused)return;if(seaDialog){seaAdvance();return;}
 if(seaArena){
  if(seaBoss.active){divertBelrok(seaBoss,seaPlayer,seaState.boat.stage==='complete');return;}
  if(seaState.boss.defeated&&!seaState.boss.rewritten&&distance(seaPlayer,BELROK)<4){seaTalk('RE:COMMAND · 돌아올 길을 지켜라',BELROK_ENDING,()=>{seaState.boss.rewritten=true;saveSea();seaArena=false;seaPlayer.x=0;seaPlayer.z=10;seaEffects.length=0;});return;}
  if(distance(seaPlayer,BELROK.entry)<4){seaArena=false;seaPlayer.x=0;seaPlayer.z=-29;seaEffects.length=0;saveSea();}return;
 }
 const o=seaNearest();if(!o)return;
 if(o.kind==='docklog'){seaTalk(o.name,dockLogLines,()=>{seaState.dockLogRead=true;});return;}
 if(o.kind==='dockworker'){
  if(seaState.dockLogRead){seaTalk(o.name,[seaState.boss.rewritten
   ?'해온이 나무판 옆에 새 밧줄을 감아 둔다. “오늘은 두 집이 등불을 맡았어요. 둘 다 떠나지 않는 사람들이지만, 돌아올 배는 같이 기다리겠대요.”'
   :'해온은 당신 손끝을 보고 판자의 홈을 가리킨다. “맨 아래 홈이 제 몫이에요. 배가 없어도 교대하는 건, 누가 돌아오면 혼자 맞지 않으려고요.”']);return;}
  seaTalk(o.name,seaState.boss.rewritten
   ?['“오래 묶어 둔 밧줄부터 바꿔야죠. 떠날 배와 기다릴 배를 구분하는 건, 오늘부터 우리 일이에요.”']
   :['해온은 밧줄에서 하얗게 굳은 소금을 턴다. “예전엔 바깥물이 들어오는 시간에 부두마다 다른 색 등을 달았어요. 배끼리 말이 안 통해도 어디에 묶을지 알 수 있었죠.”','“지금은 물이 차도 등이 바뀌질 않아요. 문이 닫힌 뒤부터는 배 대신 비에 젖은 그물만 말려요.”']);return;
 }
 if(o.kind==='naru'){if(!seaState.introduced)seaTalk(o.name,SWAEHAE_SCENES.naru,()=>{seaState.introduced=true;saveSea();});else seaTalk(o.name,[seaState.boss.rewritten?'나루: “돌아올 길은 열어 두었어요. 언제 출항할지는 우리가 정할게요.”':seaState.boat.stage==='complete'?BELROK_CLUE:seaState.foregate?'“물을 내보내는 것과, 길을 열어 두는 건 다르죠. 문 너머에서도 그걸 잊지 말아요.”':tideIntel(seaState)?'“직접 물을 살펴봤군요. 항구에서 기다리는 사람들에게도 저마다의 사정이 있어요. 수압계에는 남지 않는 이야기도 있겠죠.”':'“저류지만 열 때, 배수로만 열 때, 둘 다 열 때. 수압계에 직접 남긴 관측이 있나요? 같은 파도도 돌아오는 길은 달라요.”']);}
 if(o.kind==='child'){
  if(seaState.boat.stage==='returned')seaTalk('돌아오는 배',[
   '종이배가 도하의 손끝으로 돌아왔다. 접힌 돛에는 낯선 물때가 묻어 있지만, 배는 아직 물 위에 떠 있다.',
   '도하: “돌아왔어요! 이제 어디로 갔다 왔는지 물어볼 수 있겠네요.”\n루미: “목적지를 정해 주지 않아도, 돌아올 길을 만들어 줄 수는 있군요.”',
   '히든 퀘스트 「돌아오는 배」 완료\n물길의 기억 획득 · 밀려나는 물과 돌아오는 물은 서로 다른 홈을 따른다. 문지기 앞의 정비 수로에도 같은 표식이 있다.',BELROK_CLUE
  ],()=>{boatAction(seaState,'claim');saveSea();});
  else if(seaState.boat.stage==='complete')seaTalk(o.name,['도하: “다음에는 제가 띄울 거예요. 돌아올 길은 이제 아니까요.”\n물길의 기억은 발견 기록에 남아 있다.']);
  else if(seaState.boat.met)seaTalk(o.name,[boatHint(seaState)]);
  else seaTalk(o.name,[...SWAEHAE_SCENES.child,'도하: “돌아올 길이 있는지, 먼저 물을 봐 줄래요?”'],()=>{boatAction(seaState,'meet');saveSea();});
 }
 if(o.kind==='return'){
  if(seaState.boat.stage==='unknown'){if(boatAction(seaState,'chart')){saveSea();seaTalk('히든 퀘스트 발견 · 돌아오는 배',['빠져나간 물 아래에 갈라진 원의 표식이 나타났다. 세 관측의 눈금과 맞아떨어진다. 항구로 돌아오는 작은 수로다.','통로를 막은 돌과 묵은 밧줄이 보인다. 두 수문을 모두 닫아 물을 멈춘 뒤 수리하자.']);}}
  else if(seaState.boat.stage==='charted'){if(boatAction(seaState,'repair')){saveSea();seaTalk(o.name,['물살이 멎었다. 끼어 있던 돌을 빼고 묵은 밧줄을 걷어냈다. 되돌림 수로가 항구의 물길과 이어진다.','두 수문을 열어 순환을 회복한 뒤, 도하 옆 작은 선착장에서 종이배를 띄워 보자.']);}else seaTalk(o.name,['흐르는 물에 손을 넣기에는 위험하다. 서쪽과 동쪽 수문을 모두 닫은 뒤 수리하자.']);}
  else seaTalk(o.name,['복구된 홈을 따라 물이 돌아온다.\n'+boatHint(seaState)]);
 }
 if(o.kind==='launch'){
  if(seaState.boat.stage==='repaired'){if(boatAction(seaState,'launch')){saveSea();seaTalk('작은 배의 첫 항해',['도하가 종이배를 물 위에 내려놓았다. 배가 서쪽 홈을 따라 멀어진다.','수로를 따라 나갔다가 반대편 홈으로 돌아온다. 물이 순환하는 동안 항해가 이어진다.']);}else seaTalk(o.name,['물이 한쪽으로만 흐른다. 두 수문을 모두 열어 순환시킨 뒤 띄우자.']);}
  else seaTalk(o.name,[seaState.boat.stage==='returned'?'종이배가 무사히 돌아왔다. 도하에게 소식을 전하자.':boatHint(seaState)]);
 }
 if(o.kind==='gate'){if(!seaState.introduced){seaTalk(o.name,['레버에는 제방지기의 봉인이 걸려 있다. 먼저 나루와 이야기하자.']);return;}seaState.gates[o.index]=!seaState.gates[o.index];saveSea();seaTalk(o.name,[(seaState.gates[o.index]?'수문을 열었다.':'수문을 닫았다.')+'\n'+tideDescription(seaState.gates),'눈금의 변화는 중앙 수압계에서 기록할 수 있다.']);}
 if(o.kind==='gauge'){observeTide(seaState);saveSea();seaTalk(o.name,[tideDescription(seaState.gates),tideIntel(seaState)?'세 관측이 하나로 이어진다.\n같은 수로도 밀려갈 때와 되돌아올 때 물의 힘이 다르다. 보스가 흐름을 뒤집을 때, 안전한 곳도 바뀔 것이다.':'흐름을 바꾸어 다시 관측하면, 수로가 어느 방향으로 힘을 전달하는지 비교할 수 있다.']);}
 if(o.kind==='foregate'){if(!seaState.introduced)return;if(tideState(seaState.gates)!=='circulation'){seaTalk(o.name,['보행교가 들려 있다. 한쪽에 고인 수압 때문에 내릴 수 없다.\n저류지와 배수로를 함께 열어 물이 순환하게 해야 한다.']);return;}
  if(seaState.boss.rewritten){seaTalk('귀환 항로의 수호자',['벨로크: [귀환 항로 보호 중. 출항 여부는 주민에게 위임.]','나루가 마지막 계류줄을 풀려다 도하를 본다. 도하가 고개를 젓는다. “오늘은 묶어 둘래요. 제가 풀 수 있는 매듭으로요.” 나루는 줄 끝을 아이 손에 건넨다.']);return;}
  const enter=()=>{seaState.foregate=true;saveSea();seaArena=true;seaEffects.length=0;if(seaState.boss.defeated){seaBoss.active=false;seaBoss.hp=0;seaBoss.hero=100;seaBoss.phase='won';seaPlayer.x=0;seaPlayer.z=-50;}else startBelrok(seaBoss,seaPlayer);seaPlayer.face={x:0,z:-1};};
  seaTalk('역류의 문지기 · 벨로크',[...SWAEHAE_SCENES.foregate,...(seaState.boat.stage==='complete'?['물길의 기억이 겹친다. 종이배가 돌아왔던 홈과 같은 갈라진 원이다.\n'+BELROK_CLUE]:[]),'문지기가 고개를 든다. 방 안의 오래된 명령이 다시 울린다.\nJ 검격 · L 파동 · K / Space 회피'],enter);
 }
}
const seaBed=new Geometry(),seaGround=new Geometry(),seaProps=new Geometry(),seaBase=new Geometry();
const harborSluices=seaObjects.filter(o=>o.kind==='gate');
function drawHarborShutter(g,{x,z},lift){
 const base=.22+lift*1.28,top=base+1.02,front=z+.14,back=z-.14;
 const a=[x-.59,base,front],b=[x+.59,base,front],c=[x+.59,top,front],d=[x-.59,top,front];
 g.quad(a,b,c,d,[.34,.48,.51]);
 g.quad(d,c,[c[0],top,back],[d[0],top,back],[.61,.68,.61]);
 g.quad(b,[b[0],base,back],[c[0],top,back],c,[.23,.34,.39]);
 g.quad([a[0],base,back],a,d,[d[0],top,back],[.29,.40,.44]);
 g.quad([a[0],base,back],[b[0],base,back],[c[0],top,back],[d[0],top,back],[.36,.45,.47]);
 for(const y of [base+.2,base+.76])g.quad([x-.52,y,front+.015],[x+.52,y,front+.015],[x+.52,y+.065,front+.015],[x-.52,y+.065,front+.015],[.66,.63,.44]);
 const wheel=(angle,r)=>[x+.69+Math.cos(angle)*r,1.17+Math.sin(angle)*r,z+.28];
 const brass=[.84,.67,.35];
 for(let i=0;i<10;i++){
  const a=i*Math.PI/5,b=(i+1)*Math.PI/5;
  g.quad(wheel(a,.33),wheel(b,.33),wheel(b,.27),wheel(a,.27),brass);
 }
 for(let i=0;i<3;i++){
  const angle=i*Math.PI*2/3+lift*Math.PI*1.7;
  g.tri(wheel(angle,0),wheel(angle-.1,.29),wheel(angle+.1,.29),brass);
 }
 g.cone(x,2.64,z+.03,.11,.22,lift>.8?[.46,.92,.78]:[.88,.59,.32],6,.09);
}
for(const {x,z} of harborSluices){
 for(const side of [-1,1]){
  seaBase.cone(x+side*.72,0,z,.38,.27,[.35,.40,.40],6,.27);
  seaBase.cone(x+side*.72,.25,z,.22,2.37,[.41,.52,.51],4,.17);
 }
 seaBase.quad([x-.89,2.45,z+.17],[x+.89,2.45,z+.17],[x+.89,2.71,z+.17],[x-.89,2.71,z+.17],[.59,.54,.37]);
 seaBase.quad([x-.89,2.71,z+.17],[x+.89,2.71,z+.17],[x+.89,2.71,z-.23],[x-.89,2.71,z-.23],[.65,.61,.43]);
}
{
 const {x,z}=dockLog;
 for(const side of [-1,1])seaBase.cone(x+side*.37,0,z,.075,1.42,[.36,.24,.15],5,.055);
 seaBase.quad([x-.56,.84,z+.08],[x+.56,.84,z+.08],[x+.5,1.36,z+.08],[x-.52,1.36,z+.08],[.53,.36,.22]);
 for(const [i,color] of [[0,[.75,.59,.29]],[1,[.52,.72,.62]],[2,[.74,.48,.39]]]){
  const top=1.23-i*.13;
  seaBase.quad([x-.35,top,z+.09],[x+.32,top,z+.09],[x+.32,top-.045,z+.09],[x-.35,top-.045,z+.09],color);
 }
}
// Draw the submerged bed below the land even when the CPU sorts large triangles by centroid.
seaBed.softwareLayer=-1;
// Build the headland in cross sections. The outer strips follow the same coast as
// the dry stone, so beach, submerged shelves and breakers meet along one contour.
function harborPoint(u,v,margin=0,y=0){
 const z=-27+v*50;
 const coast=20.6+1.4*Math.sin(z*.18+u)+.65*Math.cos(z*.49-u)
  +2.5*Math.max(0,Math.sin(z*.12+u*2));
 return [u*(coast+margin),y,z+v*(2.7*Math.cos(u*3.8)+1.1*Math.sin(u*7)+margin)];
}
for(let x=-78;x<78;x+=6)for(let z=-108;z<60;z+=6){
 const light=.035*Math.sin(x*.21+z*.11)+.018*Math.cos(x*.34-z*.15);
 seaBed.quad([x,-1.12,z],[x+6,-1.12,z],[x+6,-1.12,z+6],[x,-1.12,z+6],[.07+light,.28+light,.37+light]);
}
const harborOutline=[];
for(let i=0;i<48;i++)harborOutline.push([1,-1+2*i/48]);
for(let i=0;i<20;i++)harborOutline.push([1-2*i/20,1]);
for(let i=0;i<48;i++)harborOutline.push([-1,1-2*i/48]);
for(let i=0;i<20;i++)harborOutline.push([-1+2*i/20,-1]);
const shoreBands=[[0,0],[.55,-.38],[1.25,-.55],[2.3,-.65],[4,-.73],[8,-.88],[14,-1.06]];
const shoreColors=[[.34,.39,.34],[.57,.54,.38],[.68,.68,.48],[.37,.65,.6],[.22,.55,.55],[.14,.42,.48]];
for(let i=0;i<harborOutline.length;i++){
 const a=harborOutline[i],b=harborOutline[(i+1)%harborOutline.length];
 for(let j=0;j<shoreColors.length;j++){
  const near=shoreBands[j],far=shoreBands[j+1];
  const col=shoreColors[j].map(v=>v+.017*Math.sin(i*1.7+j));
  seaGround.quad(harborPoint(...a,...near),harborPoint(...b,...near),harborPoint(...b,...far),harborPoint(...a,...far),col);
 }
}
for(let i=0;i<20;i++)for(let j=0;j<48;j++){
 const u=i/10-1,v=j/24-1,a=harborPoint(u,v),b=harborPoint(u+.1,v);
 const c=harborPoint(u+.1,v+1/24),d=harborPoint(u,v+1/24);
 seaGround.quad(a,b,c,d,visualTerrain(a[0],a[2],'harbor'));
}
const seaRoad=(x,z,w,l)=>{for(let px=x-w/2;px<x+w/2;px+=1.1)for(let pz=z-l/2;pz<z+l/2;pz+=1.45){const ex=Math.min(px+1.04,x+w/2),ez=Math.min(pz+1.38,z+l/2),n=Math.sin(px*8+pz*3)*.035;seaBase.quad([px,.1,pz],[ex,.1,pz],[ex,.1,ez],[px,.1,ez],[.6+n,.59+n,.49+n]);}};seaRoad(0,-9,5,52);seaRoad(-6,-4,18,3);seaRoad(6,-15,18,3);
for(const [x,z,size] of [[-6.4,5.2,.65],[6.6,1,.8],[-6.7,-9.1,.5],[6.5,-26,1],[-6.6,-34,.72]]){
 const lean=Math.sign(x)*.23*size;
 for(let i=0;i<7;i++){
  const a=i*2.4+z,px=x+Math.cos(a)*.28*size,pz=z+Math.sin(a)*.52*size;
  const tip=size*(.46+.42*(1+Math.sin(a*1.3)));
  seaBase.tri([px-.038,-.06,pz],[px+.038,-.06,pz],[px+lean,tip,pz+.16],i%3?[.35,.5,.32]:[.51,.56,.34]);
 }
 seaBase.cone(x+lean,-.08,z+.41,.25*size,.24*size,[.34,.43,.41],5,.08);
}
for(const x of[-20,20])for(let z=-43;z<18;z+=3){seaProps.cone(x,0,z,.65,.85,[.47,.5,.43],4,.6);seaObstacles.push({x,z,r:.6});}
for(const side of[-1,1])for(let z=-39;z<14;z+=7){const x=side*17;seaProps.cone(x,0,z,.18,2.7,[.28,.32,.29],6,.12);seaProps.cone(x,2.7,z,.34,.5,[.9,.74,.43],6,.24);seaProps.cone(x,3.2,z,.43,.25,[.28,.41,.4],6);seaObstacles.push({x,z,r:.3});}
for(const o of harborSluices)seaObstacles.push({x:o.x,z:o.z,r:.9});
for(const o of seaObjects)if(o.kind==='gauge'){seaProps.cone(o.x,0,o.z,.65,1.45,[.4,.51,.49],6,.45);seaProps.cone(o.x,1.45,o.z,.8,.12,[.75,.72,.48],8,.75);seaObstacles.push({x:o.x,z:o.z,r:.8});}
// At a side edge u is fixed, so harborPoint is linear in v along z.
const harborBerths=[[-1,6],[1,-7],[-1,-23],[1,-34]].map(([side,z])=>{
 const south=harborPoint(side,-1)[2],north=harborPoint(side,1)[2];
 const v=2*(z-south)/(north-south)-1;
 const bank=harborPoint(side,v)[0];
 return {side,z,bank,hull:bank+side*6.4,water:-.83};
});
// Docks, moored hulls, awnings, rope posts and layered masonry make the harbor feel inhabited.
for(const {hull:x,z,water} of harborBerths){
 seaProps.cone(x,water,z,2.3,.65,[.33,.28,.22],6,1.5);
 seaProps.cone(x,water+.6,z,.09,5,[.55,.48,.32],6,.06);
 seaProps.quad([x,water+.8,z],[x,water+5.4,z],[x+2.5,water+3.7,z],[x+2.5,water+1.1,z],[.78,.73,.54]);
}
for(const [x,z]of[[-11,3],[10,7],[-12,-24],[10,-26]]){seaProps.cone(x,0,z,1.5,.6,[.34,.33,.27],4,1.5);for(const dx of[-1.4,1.4])seaProps.cone(x+dx,.5,z,.08,2.5,[.4,.37,.26],4);seaProps.quad([x-1.7,3.1,z-1.2],[x+1.7,3.1,z-1.2],[x+1.7,2.8,z+1.2],[x-1.7,2.8,z+1.2],[.43,.63,.6]);seaObstacles.push({x,z,r:1.4});}
for(let i=0;i<90;i++){const x=(seaRandom()>.5?1:-1)*(6+seaRandom()*9),z=seaRandom()*52-39;if(seaObjects.some(o=>distance({x,z},o)<4))continue;seaProps.cone(x,0,z,.2+seaRandom()*.25,.2+seaRandom()*.45,i%3?[.42,.45,.38]:[.68,.61,.43],5,.12);}
// Timber landings and mooring posts face the boats beyond the walkable quay.
for(const {side,z,bank} of harborBerths){
 for(let i=0;i<7;i++){
  const x=bank+side*(-.5+i*.62);
  for(const edge of [-1,1]){
   seaBase.quad([x-.28,.24,z+edge],[x+.28,.24,z+edge],[x+.28,.09,z+edge],[x-.28,.09,z+edge],[.34,.23,.16]);
  }
  if(i===3 || i===6)for(const edge of [-.76,.76])seaBase.cone(x,-.9,z+edge,.13,1.01,[.31,.23,.17],5,.13);
  seaBase.quad([x-.28,.24,z-1],[x+.28,.24,z-1],[x+.28,.24,z+1],[x-.28,.24,z+1],[.48+i%2*.035,.34,.22]);
 }
 for(const offset of [-1,1]){
  const x=bank+side*3.2;
  seaBase.cone(x,-.86,z+offset,.2,2.01,[.35,.25,.17],7,.18);
  seaBase.cone(x,.7,z+offset,.24,.23,[.75,.64,.44],7,.24);
 }
}
const seaBedMesh=seaRenderer.upload(seaBed),seaGroundMesh=seaRenderer.upload(seaGround),seaPropsMesh=seaRenderer.upload(seaProps),seaBaseMesh=seaRenderer.upload(seaBase);
function seaSprite(key,color,hat=false){return seaRenderer.texture('sea-person-'+key,c=>{c.fillStyle='#102d3955';c.beginPath();c.ellipse(64,116,31,7,0,0,Math.PI*2);c.fill();c.fillStyle='#263b43';c.fillRect(44,92,15,23);c.fillRect(69,92,15,23);c.fillStyle=color;c.beginPath();c.moveTo(43,53);c.lineTo(85,53);c.lineTo(91,96);c.lineTo(36,96);c.fill();c.fillStyle='#e4c69c';c.beginPath();c.ellipse(64,37,20,24,0,0,Math.PI*2);c.fill();c.fillStyle=hat?'#bdad78':'#29414a';c.beginPath();c.ellipse(64,21,26,13,0,0,Math.PI*2);c.fill();if(hat)c.fillRect(31,27,66,7);c.fillStyle='#263c42';c.fillRect(53,38,4,5);c.fillRect(73,38,4,5);c.fillStyle='#dfc984';c.fillRect(42,58,45,5);});}
const seaHero=seaSprite('hero','#466974'),seaNaru=seaSprite('naru','#7e7860',true),seaChild=seaSprite('child','#8c8f60');
let seaLabels=[];
whenUiFontReady(()=>{
 seaLabels=seaObjects.map(o=>seaRenderer.texture('sea-label-'+o.kind+o.index,c=>{c.font='36px '+UI_CANVAS_FONT;c.textAlign='center';c.shadowColor='#0b2330';c.shadowBlur=5;c.fillStyle='#f0d9a2';c.strokeStyle='#112934';c.lineWidth=5;c.lineJoin='round';c.strokeText(o.name,256,41,480);c.fillText(o.name,256,41,480);},512,64));
});
const seaGlow=seaRenderer.texture('sea-glow',c=>{const a=c.createRadialGradient(64,64,0,64,64,60);a.addColorStop(0,'#fff0ba');a.addColorStop(.25,'#dac38299');a.addColorStop(1,'#e3ce9700');c.fillStyle=a;c.fillRect(0,0,128,128);});
function drawSeaHero(alpha,invulnerable){
 const combatPose=combatSpritePose(seaEffects,alpha,seaVisual.dashBlend,invulnerable,seaClock);
 seaRenderer.sprite(seaArt.hero(seaVisual,seaHero),seaVisual.x,seaVisual.bob,seaVisual.z,
  1.9*seaVisual.width*combatPose.width,2.6*seaVisual.height*combatPose.height,combatPose.opacity);
}
function drawBelrokArena(alpha){
 const g=new Geometry(),b=seaBoss,open=b.phase==='open'||seaState.boss.defeated;
 g.disc(0,.12,-54,12,[.28,.36,.36],64);g.ring(0,.15,-54,12,[.75,.66,.43],64,.17);
 for(const x of[-7,7])for(let z=-64;z<-43;z+=2)g.quad([x-.45,.16,z],[x+.45,.16,z],[x+.45,.16,z+2],[x-.45,.16,z+2],[.22,.49,.54]);
 for(let i=0;i<12;i++){const a=i*Math.PI/6,x=Math.cos(a)*12,z=-54+Math.sin(a)*12;g.cone(x,.1,z,.45,2.8,[.36,.48,.47],6,.3);g.cone(x,2.9,z,.24,.4,[.77,.71,.48],5);}
 const d=BELROK.device;g.cone(d.x,.2,d.z,.7,1.1,[.57,.56,.4],7,.5);g.ring(d.x,.22,d.z,1.4,b.diverted?[.4,.95,.8]:[.92,.77,.41],32,.1,.35,Math.PI*2-.35);
 // Broken-circle mark is shared with the repaired paper-boat channel.
 g.ring(d.x,1.32,d.z,.6,[.96,.87,.57],28,.1,.35,Math.PI*2-.35);
 for(const h of b.hazards){
  if(h.done)continue;
  const warning=b.phase.endsWith('Warn'),waiting=warning&&h.at>0||!warning&&b.time<h.at;
  const tint=b.diverted&&b.phase==='back'?[.3,.85,.72]:waiting?[.86,.68,.43]:[1,.4,.24];
  const r=h.r+.35;
  g.ring(h.x,.24,h.z,r,tint,40,waiting?.08:.13);
  if(warning||waiting){
   const warningPhase=warning?b.phase:b.phase==='out'?'outWarn':'lockWarn';
   const duration=BELROK_PHASES[warningPhase][1];
   const progress=(b.time+(warning?0:duration))/(duration+h.at);
   g.ring(h.x,.245,h.z,Math.max(.1,r*progress),tint,32,.055);
  }
 }
 if(b.phase==='returnWarn')for(let i=0;i<6;i++){const a=i*Math.PI/3+seaClock;g.cone(Math.cos(a)*2,3.2+Math.sin(a*3)*.3,-54+Math.sin(a)*2,.12,.5,[.3,.85,.95],5);}
 seaRenderer.drawDynamic(g);seaVFX.draw(seaEffects,[],seaClock);
 seaRenderer.drawDynamic(makeBossModel('belrok',0,0,-54,seaClock,b,seaSoft));drawSeaHero(alpha,b.invul);seaRenderer.finish();
 el('chapterPrompt').textContent=b.active?(distance(seaPlayer,d)<3?'E · '+(seaState.boat.stage==='complete'?'갈라진 원 · 정비 장치':'낯선 정비 표식'):''):distance(seaPlayer,BELROK)<4&&!seaState.boss.rewritten?'E · 명령을 다시 쓰기':distance(seaPlayer,BELROK.entry)<4?'E · 항구로 돌아가기':'';
 el('bossName').textContent='역류의 문지기 · 벨로크';el('bossHealth').style.width=b.hp/BELROK.hp*100+'%';el('heroHealth').style.width=b.hero+'%';el('bossNumbers').textContent=b.hp+' / '+BELROK.hp+' · 여행자 '+b.hero+' / 100';el('bossPhase').textContent=belrokPhaseText(b)+(b.diverted?' · 우회 성공':'');el('bossMessage').textContent=b.message||'바닥의 원을 피하고, 과압 방출 때 가슴을 공격하세요.';el('bossSkills').textContent='J 검격 · L 파동 '+(b.wave>0?b.wave.toFixed(1)+'초':'준비')+' · K 회피 '+(b.dash>0?b.dash.toFixed(1)+'초':'준비');
}
const harborWaterStops=[-38,-37,-36,-35];
for(let z=-33.5;z<12;z+=1.5)harborWaterStops.push(z);
harborWaterStops.push(12,13,-19.7,-19.05,-18.4,8.3,8.95,9.6);
harborWaterStops.sort((a,b)=>a-b);

function drawHarborWater(g,level,clock,flow,phases=[clock*flow,clock*flow],currents=[flow,flow]){
 const height=(x,z)=>level+.012*Math.sin(z*.62+x*.78-clock*.95);
 const vertex=(x,z,edge)=>{
  const light=.018*Math.sin(z*.91-clock*flow*1.3+x*.51);
  return [x,height(x,z),z,.19+edge*.18+light,.47+edge*.12+light,.52+edge*.06+light];
 };
 const channelX=(side,z,edge)=>{
  const taper=clamp(Math.min(z+38,13-z)/1.6,.12,1);
  const center=side*4.7+.17*Math.sin(z*.34+side)+.095*Math.cos(z*.69-side);
  return center+edge*taper*(.69+.095*Math.sin(z*.47+side));
 };
 const channel=(side,z,edge)=>vertex(channelX(side,z,edge),z,Math.abs(edge)**2);
 const face=(a,b,c,d)=>g.data.push(...a,...b,...c,...a,...c,...d);
 const bands=[-1,-.64,0,.64,1];
 for(const side of [-1,1]){
  for(let i=1;i<harborWaterStops.length;i++){
   const near=harborWaterStops[i-1],far=harborWaterStops[i];
   for(let j=1;j<bands.length;j++){
    const a=bands[j-1],b=bands[j];
    face(channel(side,near,a),channel(side,near,b),channel(side,far,b),channel(side,far,a));
   }
  }
  // Narrow, irregular highlights follow the signed current instead of repeating circular rings.
  for(let i=0;i<14;i++){
   const index=side<0?0:1,strength=Math.min(1,Math.abs(currents[index]));
   const z=-36+((i*3.31+phases[index]*1.65)%47+47)%47;
   const edge=.43*Math.sin(i*2.4+side),x=channelX(side,z,edge);
   const length=(.38+.34*(1+Math.sin(i*1.9)))*(1+strength*.56),endX=channelX(side,z+length,edge+.09);
   const a=[x-.06,height(x,z)+.025,z],b=[x+.035,height(x,z)+.025,z+.13];
   g.quad(a,b,[endX+.04,height(endX,z+length)+.025,z+length*.84],[endX,height(endX,z+length)+.025,z+length],[.42+strength*.24,.66+strength*.16,.65+strength*.20]);
  }
 }
 // Cross channels share their complete edge with the two long ribbons.
 for(const [min,max] of [[-19.7,-18.4],[8.3,9.6]]){
  const rows=harborWaterStops.filter(z=>z>=min&&z<=max);
  const cross=(z,t)=>{
   const left=channelX(-1,z,1),right=channelX(1,z,-1);
   const bank=Math.abs(z-(min+max)/2)/((max-min)/2);
   return vertex(left+(right-left)*t,z,Math.max(bank*bank,Math.abs(2*t-1)**3));
  };
  for(let i=1;i<rows.length;i++)for(let col=1;col<=6;col++){
   const a=(col-1)/6,b=col/6,near=rows[i-1],far=rows[i];
   face(cross(near,a),cross(near,b),cross(far,b),cross(far,a));
  }
 }
}
function seaDraw(alpha=1,dt=1/60){seaVisual=seaMotion.sample(seaPlayer,alpha,dt,{frozen:seaPaused||!!seaDialog,dashing:seaArena&&seaBoss.dashing>0});motionTelemetry(el('chapterWorld'),seaPlayer,seaVisual,seaSimulationClock);el('seaNextPlanet').classList.toggle('hidden',!seaState.boss.rewritten||seaArena);el('seaPractice').classList.toggle('hidden',!seaState.boss.defeated||seaArena);el('bossHud').classList.toggle('hidden',!seaArena);el('harborObjective').classList.toggle('hidden',seaArena);el('boatQuest').classList.toggle('hidden',seaArena||!seaState.boat.met);seaRenderer.begin(seaVisual.cameraX,seaVisual.cameraZ,.012);seaRenderer.mesh(seaBedMesh);seaRenderer.mesh(seaGroundMesh);if(seaArena){drawBelrokArena(alpha);return;}seaRenderer.mesh(seaBaseMesh);if(!seaArt.propReady)seaRenderer.mesh(seaPropsMesh);const g=new Geometry(),status=tideState(seaState.gates);
 seaTideVisual=harborTideVisual(status,seaTideVisual,seaPaused?0:dt);
 const [waterY,west,east,bridgeLift]=seaTideVisual.values;
 harborSluices.forEach((sluice,index)=>drawHarborShutter(g,sluice,seaTideVisual.shutters[index]));
 // Foam starts beside each moored hull and thins as it drifts away from the landing.
 for(const {hull,z,side,water} of harborBerths){
  for(let k=0;k<2;k++){
   const phase=(seaClock*.32+k*.5+Math.abs(z)*.07)%1;
   const x=hull+side*(1.05+phase*1.35),y=water+.08;
   const end=z+1.2-phase*.35,start=z-1.15+phase*.45;
   const width=.08+.18*Math.sin(Math.PI*phase);
   const fade=1-phase;
   g.quad([x,y,start],[x+side*width*.4,y,start+.2],
    [x+side*(.22+width),y,end-.15],[x+side*.22,y,end],
    [.38+.36*fade,.65+.22*fade,.65+.16*fade]);
  }
 }
 // Broken foam crests move shoreward and fade into the shallow shelf.
 for(const side of [-1,1])for(let i=0;i<26;i++){
  const v=-.93+i*.073,phase=(seaClock*.23+i*.37)%1;
  const margin=3.9-phase*1.45,thickness=.03+.11*Math.sin(phase*Math.PI);
  const a=harborPoint(side,v,margin,-.60),b=harborPoint(side,v+.024,margin+.15,-.60);
  g.quad(a,b,harborPoint(side,v+.024,margin+.15+thickness,-.60),harborPoint(side,v,margin+thickness,-.60),[.62,.82,.76]);
 }
 drawHarborWater(g,waterY,seaClock,(west+east)/2,seaTideVisual.phase,[west,east]);
 for(let i=0;i<13;i++){const x=-3+i*.5,z=-24,y=.12+(.18+Math.abs(x)*.65)*bridgeLift;g.cone(x,y,z,.21,.13,[.6,.57,.44],4,.2);}
 g.ring(0,.15,-32,3.3,[.64,.7,.58],48,.12);for(let i=0;i<8;i++){const a=i/8*Math.PI*2;g.cone(Math.cos(a)*3.3,.1,-32+Math.sin(a)*3.3,.35,2.1+(i%2)*.7,[.39,.49,.46],5,.26);}
 // The hidden channel is revealed by drained water; repairs and the paper boat persist.
 const returnSite=seaObjects.find(o=>o.kind==='return'),b=seaState.boat;
 if(seaVisible(returnSite)){g.ring(-8.5,.17,-12,1.25,[.9,.77,.46],24,.07,.35,Math.PI*2-.35);for(let i=0;i<5;i++)g.cone(-8.5+i*.65,.1,-12,.1,.12,[.89,.78,.5],3,.04);}
 if(['repaired','sailing','returned','complete'].includes(b.stage)){
  g.quad([-9,.13,-12.6],[-4.7,.13,-12.6],[-4.7,.13,-11.4],[-9,.13,-11.4],[.3,.58,.57]);
  for(let i=0;i<5;i++)g.cone(-4.7+i*.15,.2,12.1,.16,.15,[.7,.6,.4],4,.16);
 }
 if(['sailing','returned','complete'].includes(b.stage)){
  const p=boatPosition(b.elapsed),co=Math.cos(p.angle),si=Math.sin(p.angle),q=(x,y,z)=>[p.x+x*co-z*si,.48+y,p.z+x*si+z*co];
  g.tri(q(-.65,0,0),q(.65,0,0),q(0,.33,.38),[.95,.89,.68]);g.tri(q(.65,0,0),q(-.65,0,0),q(0,.33,-.38),[.75,.79,.68]);g.tri(q(-.35,.15,0),q(.35,.15,0),q(0,1.05,0),[1,.95,.78]);g.ring(p.x,.26,p.z,.65,[.69,.85,.79],18,.035);
 }
 seaRenderer.drawDynamic(g);seaVFX.draw(seaEffects,[],seaClock);drawSeaHero(alpha,0);seaRenderer.sprite(seaArt.actor('naru',seaNaru),4,0,3,1.9,2.6);seaRenderer.sprite(seaArt.actor('doha',seaChild),-6,0,9,1.5,2.05);seaRenderer.sprite(seaArt.actor('worker',seaNaru),dockWorker.x,0,dockWorker.z,1.8,2.5);
 for(const {hull,z,water} of harborBerths)seaArt.drawProp('boat',hull,water+.06*Math.sin(seaClock*1.15+z),z,7);for(const [x,z]of[[-11,3],[10,7],[-12,-24],[10,-26]]){seaArt.drawProp('stall',x,0,z,4.5);seaArt.drawProp('cargo',x+2.8,0,z+1,2);}
 for(const side of[-1,1])for(let z=-39;z<14;z+=7)seaArt.drawProp('lamp',side*17,0,z,3.7);for(const o of seaObjects){if(o.kind==='gauge')seaArt.drawProp('gauge',o.x,0,o.z,2.9);}
 for(let i=0;i<16;i++)for(const side of[-1,1])seaArt.drawProp(i%3?'shrub':'rock',side*(14.7+Math.sin(i)*.5),0,-39+i*3.3,1.8);seaArt.drawProp('arch',0,0,-32,5.5);
 seaObjects.forEach((o,i)=>{if(seaLabels[i]&&seaVisible(o)&&distance(o,seaPlayer)<23)seaRenderer.sprite(seaLabels[i],o.x,o.kind==='docklog'?1.75:o.kind==='gate'?3:3.2,o.z,6.6,.94);});for(const side of[-1,1])for(let z=-39;z<14;z+=7)seaRenderer.sprite(seaGlow,side*17,2.2,z,1.6,1.6,.5);seaRenderer.finish();
 const nearest=seaNearest();el('chapterPrompt').textContent=nearest&&!seaDialog?'E · '+nearest.name:'';el('tideStatus').textContent=tideDescription(seaState.gates);const notice=el('chapterSaveNotice'),saveMessage=seaSaveNotice();if(notice.textContent!==saveMessage)notice.textContent=saveMessage;el('chapterRecord').textContent='선택 조사 · 수압 관측 '+seaState.observations.filter(Boolean).length+' / 3'+(tideIntel(seaState)?' · 역류 원리 발견':'');el('chapterObjective').textContent=harborObjectiveText(seaState);
 el('boatQuest').classList.toggle('hidden',!b.met);el('boatTitle').textContent=b.stage==='unknown'?'도하의 작은 부탁':b.stage==='complete'?'돌아오는 배 · 완료':'히든 퀘스트 · 돌아오는 배';el('boatHint').textContent=boatHint(seaState);el('boatProgress').textContent=b.stage==='sailing'?Math.floor(b.elapsed/14*100)+'%':b.stage==='complete'?'획득: 물길의 기억':'';
}
function seaTick(dt){seaMotion.capture(seaPlayer);if(seaPaused||seaDialog){seaMotor.stop(seaPlayer);return;}if(seaArena){seaArenaTick(dt);return;}seaClock+=dt;if(tickBoat(seaState,dt))saveSea();seaCooldown=Math.max(0,seaCooldown-dt);let x=Number(seaKeys.has('d')||seaKeys.has('arrowright'))-Number(seaKeys.has('a')||seaKeys.has('arrowleft')),z=Number(seaKeys.has('s')||seaKeys.has('arrowdown'))-Number(seaKeys.has('w')||seaKeys.has('arrowup'));const d=normalize(x,z);if(x||z){seaPlayer.face=d;seaPlayer.walk+=dt*9;}const blockers=tideState(seaState.gates)==='circulation'?seaObstacles:[...seaObstacles,...Array.from({length:13},(_,i)=>({x:-3+i*.5,z:-24,r:.42}))];const p=seaMotor.move(seaPlayer,d,dt,{obstacles:blockers});seaPlayer.x=clamp(p.x,-HARBOR_LIMITS.width,HARBOR_LIMITS.width);seaPlayer.z=clamp(p.z,HARBOR_LIMITS.far,HARBOR_LIMITS.near);for(let i=seaEffects.length-1;i>=0;i--)if((seaEffects[i].life-=dt)<=0)seaEffects.splice(i,1);}
function seaAttack(kind){if(seaPaused||seaDialog)return;if(seaArena){if(!hitBelrok(seaBoss,seaPlayer,kind))return;}else{if(seaCooldown>0)return;seaCooldown=kind==='wave'?.75:.38;}seaEffects.push({kind,x:seaPlayer.x,z:seaPlayer.z,angle:Math.atan2(seaPlayer.face.z,seaPlayer.face.x),life:kind==='wave'?.75:.32,max:kind==='wave'?.75:.32});}
function seaArenaTick(dt){
 const b=seaBoss;seaClock+=dt;tickBelrok(b,seaPlayer,dt);
 if(b.phase==='lost'){seaArena=false;seaEffects.length=0;seaPlayer.x=0;seaPlayer.z=-29;seaKeys.clear();seaTalk('제방 앞에서 다시',['루미: “괜찮아요. 돌아오는 길은 남아 있어요.”\n히든 퀘스트와 관측 기록은 유지됩니다. 수문을 조사하면 체력을 회복한 상태로 재도전합니다.']);return;}
 if(b.phase==='won'&&!seaState.boss.defeated){seaState.boss.defeated=true;seaEffects.length=0;seaKeys.clear();saveSea();}
 let x=Number(seaKeys.has('d')||seaKeys.has('arrowright'))-Number(seaKeys.has('a')||seaKeys.has('arrowleft')),z=Number(seaKeys.has('s')||seaKeys.has('arrowdown'))-Number(seaKeys.has('w')||seaKeys.has('arrowup'));let d=normalize(x,z);if(x||z){seaPlayer.face=d;seaPlayer.walk+=dt*9;}else if(b.dashing>0)d=seaPlayer.face;
 const p=seaMotor.move(seaPlayer,d,dt,{speed:b.dashing>0?18:6.2,dashing:b.dashing>0,obstacles:[{x:0,z:-54,r:1.7}]}),dx=p.x,dz=p.z+54,len=Math.hypot(dx,dz),factor=len>11.4?11.4/len:1;seaPlayer.x=dx*factor;seaPlayer.z=-54+dz*factor;
 if(seaKeys.has('j'))seaAttack('slash');
 for(const h of b.bursts.splice(0))seaEffects.push({kind:'enemy',boss:true,water:true,x:h.x,z:h.z,r:h.r,life:.65,max:.65});
 for(let i=seaEffects.length-1;i>=0;i--)if((seaEffects[i].life-=dt)<=0)seaEffects.splice(i,1);
}
function pauseSea(){
 if(seaDialog)return;
 seaPaused=!seaPaused;seaKeys.clear();
 el('chapterPause').textContent=seaPaused?'계속하기':'일시정지';
 el('seaNextPlanet').disabled=seaPaused;
}
function seaPauseInBackground(){
 if(!seaPaused&&!seaDialog)pauseSea();
}
function seaBlur(){
 seaKeys.clear();saveSea();
 // A click in the launcher moves focus out of this frame without leaving the game.
 setTimeout(()=>{
  if(document.hidden){seaPauseInBackground();return;}
  try{if(window.top.document.hasFocus())return;}catch{/* A cross-origin host cannot report focus. */}
  seaPauseInBackground();
 },0);
}
el('chapterJournal').onclick=()=>{if(seaDialog||seaPaused||seaArena)return;const s=seaState,b=s.boat;seaTalk('쇄해 · 발견 기록',[
 '수압 관측 '+s.observations.filter(Boolean).length+' / 3\n'+s.observations.map((v,i)=>(v?'● ':'○ ')+['저류: 들어오는 물의 압력','배수: 되돌림 표식','순환: 물이 돌아오는 경로'][i]).join('\n'),
 b.met?(b.stage==='unknown'?'도하의 작은 부탁':'돌아오는 배')+'\n'+boatHint(s):'아직 주민들의 작은 부탁을 기록하지 않았다.',
 b.stage==='complete'?'물길의 기억\n'+BELROK_CLUE:'획득한 물길의 기억이 없다.',
 ...(s.dockLogRead?[dockLog.name+'\n\n'+dockLogLines.join('\n\n')]:[])
]);};
el('seaSlash').onpointerdown=e=>{e.preventDefault();seaAttack('slash');};el('seaWave').onclick=()=>seaAttack('wave');el('seaDash').onclick=()=>{if(seaArena&&!seaDialog&&!seaPaused)dashBelrok(seaBoss);};
el('seaPractice').onclick=()=>{if(!seaState.boss.defeated||seaArena||seaDialog||seaPaused)return;saveSea();seaArena=true;seaEffects.length=0;seaKeys.clear();startBelrok(seaBoss,seaPlayer);seaPlayer.face={x:0,z:-1};};
el('chapterPause').onclick=pauseSea;el('chapterNext').onclick=seaAdvance;el('chapterInteract').onclick=seaInteract;
for(const b of document.querySelectorAll('[data-sea-key]')){b.onpointerdown=e=>{e.preventDefault();b.setPointerCapture(e.pointerId);seaKeys.add(b.dataset.seaKey);};b.onpointerup=b.onpointercancel=b.onlostpointercapture=()=>seaKeys.delete(b.dataset.seaKey);}
addEventListener('keydown',e=>{const k=e.key.toLowerCase();if(seaDialog&&e.repeat&&(k==='enter'||k===' ')){e.preventDefault();return;}if(['BUTTON','A','SUMMARY'].includes(e.target?.tagName)&&['enter',' '].includes(k))return;if(['arrowup','arrowdown','arrowleft','arrowright',' '].includes(k))e.preventDefault();if(e.repeat)return;if(k==='escape'){pauseSea();return;}if(seaPaused)return;if(k==='e'||k==='enter'&&seaDialog){seaInteract();return;}if(seaDialog)return;seaKeys.add(k);if(seaArena&&(k==='k'||k===' '))dashBelrok(seaBoss);if(k==='j')seaAttack('slash');if(k==='l')seaAttack('wave');});addEventListener('keyup',e=>seaKeys.delete(e.key.toLowerCase()));addEventListener('blur',seaBlur);document.addEventListener('visibilitychange',()=>{if(document.hidden){seaKeys.clear();seaPauseInBackground();saveSea();}});addEventListener('pagehide',saveSea);
const seaSimulationClock=new FixedStepClock(),seaRender=new RenderCadence();
runVisibleFrames((now,elapsed)=>{
 const step=seaSimulationClock.advance(elapsed,seaTick),dt=seaRender.take(now,seaPaused?10:seaDialog?30:60);
 if(dt)seaDraw(step.alpha,dt);
});
if(!seaState.arrival)seaTalk('쇄해 · 닫힌 길의 바다',SWAEHAE_SCENES.arrival,()=>{seaState.arrival=true;saveSea();});
window.recommandSea={snapshot:()=>JSON.parse(JSON.stringify({state:seaState,player:seaPlayer,paused:seaPaused,tide:tideState(seaState.gates),vfxReady:seaVFX.ready,backend:seaRenderer.backend}))};

if(typeof window.dispatchEvent==='function')window.dispatchEvent(new Event('recommand-ready'));

el('seaNextPlanet').onclick=()=>{
 if(seaPaused||seaDialog||seaArena||!seaState.boss.rewritten)return;
 seaTalk('무명으로 가는 항로',SWAEHAE_SCENES.departure,()=>{
  if(!saveSea())return;
  if(window.parent!==window)parent.postMessage({type:'recommand-switch',chapter:'mumyeong',journey:true},'*');
  else location.href='mumyeong.html';
 });
};

if(window.parent&&window.parent!==window)backupCanSave=installBackupBridge({window,parent:window.parent,chapter:'swaehae',flush:()=>seaSaveBlocked||saveSea(),pause:()=>{const previous=seaPaused;seaPaused=true;seaKeys.clear();return previous;},resume:previous=>{seaPaused=previous;seaKeys.clear();}});

el('travelerName').textContent=readTravelerName(k=>localStorage.getItem(k));
