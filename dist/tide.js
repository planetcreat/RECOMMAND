export const TIDE_SAVE_KEY='recommand-swaehae-v1';
export const HARBOR_START={x:0,z:10};
export const HARBOR_LIMITS={width:18.5,far:-40,near:16};
export const TIDE_INITIAL={v:1,arrival:false,introduced:false,gates:[false,false],observations:[false,false,false],foregate:false,dockLogRead:false,boat:{met:false,stage:'unknown',elapsed:0},boss:{defeated:false,rewritten:false}};
export const BOAT_SECONDS=14;
export const BOAT_STAGES=['unknown','charted','repaired','sailing','returned','complete'];
export function boatAction(s,action){
 const b=s.boat,flow=tideState(s.gates);
 if(action==='meet'){b.met=true;return true;}
 if(action==='chart'&&b.stage==='unknown'&&b.met&&s.introduced&&tideIntel(s)&&flow==='draining'){b.stage='charted';return true;}
 if(action==='repair'&&b.stage==='charted'&&flow==='sealed'){b.stage='repaired';return true;}
 if(action==='launch'&&b.stage==='repaired'&&flow==='circulation'){b.stage='sailing';b.elapsed=0;return true;}
 if(action==='claim'&&b.stage==='returned'){b.stage='complete';return true;}
 return false;
}
export function tickBoat(s,dt){if(s.boat.stage!=='sailing'||tideState(s.gates)!=='circulation'||!Number.isFinite(dt)||dt<=0)return false;s.boat.elapsed=Math.min(BOAT_SECONDS,s.boat.elapsed+dt);if(s.boat.elapsed>=BOAT_SECONDS){s.boat.stage='returned';return true;}return false;}
export function boatPosition(elapsed){const points=[[-4.7,9],[-4.7,-19],[4.7,-19],[4.7,9],[-4.7,9]],lengths=[28,9.4,28,9.4];let d=Math.max(0,Math.min(1,elapsed/BOAT_SECONDS))*74.8;for(let i=0;i<4;i++){if(d<=lengths[i]||i===3){const t=Math.min(1,d/lengths[i]);return{x:points[i][0]+(points[i+1][0]-points[i][0])*t,z:points[i][1]+(points[i+1][1]-points[i][1])*t,angle:Math.atan2(points[i+1][1]-points[i][1],points[i+1][0]-points[i][0])};}d-=lengths[i];}}
export function boatHint(s){if(!s.boat.met)return '';return{unknown:tideIntel(s)?'물이 빠질 때 드러나는 표식을 찾아보자.':'세 흐름을 관측하면 배가 돌아올 길을 알 수 있을까?',charted:'두 수문을 닫고 되돌림 수로를 안전하게 수리하자.',repaired:'두 수문을 열고 도하 옆 선착장에서 배를 띄우자.',sailing:tideState(s.gates)==='circulation'?'종이배가 되돌림 수로를 따라 항해 중이다.':'물이 멈췄다. 두 수문을 열면 배가 다시 움직인다.',returned:'돌아온 배를 도하와 함께 확인하자.',complete:'물길의 기억 · 획득 완료'}[s.boat.stage];}
export function tideState(gates){return gates[0]?(gates[1]?'circulation':'filling'):(gates[1]?'draining':'sealed');}
const TIDE_DISPLAY={sealed:[.14,0,0,1],filling:[.36,-1.4,-.18,1],draining:[.04,.18,1.4,1],circulation:[.24,-1.35,1.35,0]};
const TIDE_SHUTTERS={sealed:[0,0],filling:[1,0],draining:[0,1],circulation:[1,1]};
export function harborTideVisual(status,previous,dt=0){
 const target=TIDE_DISPLAY[status];
 const elapsed=Number.isFinite(dt)?Math.min(.1,Math.max(0,dt)):0;
 const blend=1-Math.exp(-3.4*elapsed);
 const [level,west,east,bridge]=previous?target.map((value,i)=>previous.values[i]+(value-previous.values[i])*blend):target;
 const shutters=TIDE_SHUTTERS[status].map((value,i)=>previous?previous.shutters[i]+(value-previous.shutters[i])*blend:value);
 return {values:[level,west,east,bridge],shutters,phase:[(previous?.phase[0]??0)+west*elapsed,(previous?.phase[1]??0)+east*elapsed]};
}
export function tideDescription(gates){return{sealed:'두 수문이 닫혀 있다. 항구 쪽 수압만 높아진다.',filling:'서쪽 저류지로 물이 들어간다. 오래된 벽면의 눈금이 잠긴다.',draining:'동쪽 배수로로 물이 빠진다. 물 아래에 묻혔던 되돌림 표식이 나타난다.',circulation:'물이 고이지 않고 순환한다. 중앙 보행교의 잠금이 풀렸다.'}[tideState(gates)];}
export function observeTide(state){const i=['filling','draining','circulation'].indexOf(tideState(state.gates));if(i>=0)state.observations[i]=true;return state;}
export function tideIntel(state){return state.observations.every(Boolean);}
export function harborObjectiveText(state){
 if(state.boss.rewritten)return '쇄해 1막 완료 · 무명으로 출항하세요.';
 if(state.boss.defeated)return '문지기의 수문에서 남은 명령을 다시 쓰세요.';
 if(!state.introduced)return '제방지기 나루와 대화하세요.';
 if(tideState(state.gates)==='circulation')return '보행교를 건너 북쪽 수문으로 가세요.';
 if(state.gates[0])return '동쪽 배수 수문을 열어 주세요.';
 if(state.gates[1])return '서쪽 저류 수문을 열어 주세요.';
 return '서쪽 저류 수문과 동쪽 배수 수문을 여세요.';
}
function harborPosition(player){
 if(!Number.isFinite(player?.x)||!Number.isFinite(player?.z))return null;
 const {x,z}=player;
 if(Math.abs(x)>HARBOR_LIMITS.width||z<HARBOR_LIMITS.far||z>HARBOR_LIMITS.near)return null;
 return{x,z};
}
export function decodeTide(raw){
 const s=typeof raw==='string'?JSON.parse(raw):raw, bools=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(x=>typeof x==='boolean');
 if(s?.v!==1||!['arrival','introduced','foregate'].every(k=>typeof s[k]==='boolean')||!bools(s.gates,2)||!bools(s.observations,3)||s.foregate&&!s.introduced||s.dockLogRead!==undefined&&typeof s.dockLogRead!=='boolean')throw Error('쇄해의 기록을 읽을 수 없습니다.');
 const b=s.boat===undefined?TIDE_INITIAL.boat:s.boat;
 if(!b||typeof b.met!=='boolean'||!BOAT_STAGES.includes(b.stage)||!Number.isFinite(b.elapsed)||b.elapsed<0||b.elapsed>BOAT_SECONDS||b.stage!=='unknown'&&(!b.met||!s.introduced||!s.observations.every(Boolean))||['returned','complete'].includes(b.stage)&&b.elapsed!==BOAT_SECONDS||['unknown','charted','repaired'].includes(b.stage)&&b.elapsed!==0)throw Error('종이배의 기록을 읽을 수 없습니다.');
 const boss=s.boss===undefined?TIDE_INITIAL.boss:s.boss;
 if(!boss||typeof boss.defeated!=='boolean'||typeof boss.rewritten!=='boolean'||boss.defeated&&!s.foregate||boss.rewritten&&!boss.defeated)throw Error('벨로크의 기록을 읽을 수 없습니다.');
 const player=harborPosition(s.player);
 return{v:1,arrival:s.arrival,introduced:s.introduced,gates:[...s.gates],observations:[...s.observations],foregate:s.foregate,dockLogRead:s.dockLogRead??false,boat:{met:b.met,stage:b.stage,elapsed:b.elapsed},boss:{defeated:boss.defeated,rewritten:boss.rewritten},...(player?{player}:{})};
}
export function loadTide(read){
 let unreadable=false;
 for(const [suffix,source] of [['','primary'],['.backup','backup']]){
  try{
   const raw=read(TIDE_SAVE_KEY+suffix);
   if(raw!=null)return {state:decodeTide(raw),source,unreadable};
  }catch{unreadable=true;}
 }
 return {state:null,source:null,unreadable};
}
export function writeTide(store,state){
 const next=JSON.stringify(decodeTide(state)),old=store.getItem(TIDE_SAVE_KEY);
 if(old===next)return next;
 if(old!=null){
  let valid=true;
  try{decodeTide(old);}catch{valid=false;}
  if(valid)store.setItem(TIDE_SAVE_KEY+'.backup',old);
  else{
   const key=TIDE_SAVE_KEY+'.unreadable',held=store.getItem(key);
   if(held!=null&&held!==old)throw Error('쇄해의 읽을 수 없는 기록이 여러 개 있습니다.');
   store.setItem(key,old);
  }
 }
 store.setItem(TIDE_SAVE_KEY,next);
 return next;
}
export const SWAEHAE_SCENES={
 arrival:['발밑의 관문은 바닷물이 말라붙은 계단 위에 열렸다. 계단 끝에는 배들이 한 줄로 묶여 있다.','[제방 안전 확인. 외부 항로 봉쇄 유지.]\n사람을 반기는 말보다, 오래된 안내 방송이 먼저 들렸다.','루미: “방송은 안전하다고만 하네요. 그동안 누가 항구에서 기다렸는지, 나루에게 물어봐요.”'],
 naru:['나루: “파도가 길을 삼킨 날, 명령권자가 제방을 닫았어요. 그 덕분에 살아남았죠.”','나루가 소매를 걷는다. 손목에 밧줄이 파고든 자국이 희다. “그날 마지막 배를 제가 당겼어요. 안에 몇 사람이 있는지 몰라서, 손에 닿는 줄은 다 잡았죠.”','주인공: “그 뒤로 한 번도 열지 않았나요?”\n나루: “닫아야 한다는 명령은 남았는데, 언제 열어도 되는지는 없었거든요.”','나루: “명령을 가진 사람이라면 열 수 있겠죠. 하지만 먼저 저 물을 봐요. 문만 연다고 길이 돌아오지는 않아요.”\n서쪽은 저류지, 동쪽은 배수로다. 두 수문과 중앙 수압계를 직접 살펴보자.'],
 child:['도하: “이 배는 바다에 띄우려고 만든 거예요. 어른들은 책장으로 쓰면 튼튼하겠대요.”','주인공: “어디로 가고 싶은데?”\n도하: “저도 아직 몰라요. 그래도 배가 어느 쪽으로 가는지는, 물에 놓아 봐야 알잖아요.”','루미는 기록장에 목적지를 쓰려다 멈춘다. 대신 ‘배를 띄워 보고 싶다’고 적는다.'],
 foregate:['중앙 보행교가 내려앉으며 수문 안쪽의 원형 방이 드러났다.\n벽에 걸린 문장은 파도에 닳아 있었다. [안전은 정지된 상태로 유지한다.]','녹슨 문틀에는 오래된 출항 통지서가 붙어 있다.\n허가를 기다리는 날짜는 적혀 있지만, 기다림이 끝나는 날은 비어 있다.','루미: “이 문 앞에서 얼마나 오래 기다렸을까요.”\n주인공은 닳아 버린 통지서에서 손을 뗀다. 방 안에서 낮은 울림이 돌아온다.','문지기의 수압계가 붉게 기울어진다.\n[외부 항로 봉쇄. 접근하는 압력을 배출한다.]'],
 departure:['나루가 출항 게시판에 무명으로 이어지는 옛 항로를 펼친다. “이 노선은 돌아오는 사람을 종소리로 맞았어요. 배는 다시 띄울 수 있는데, 지금은 저쪽에서 부르는 소리를 들을 수가 없네요.”','루미: “이제 쇄해에서는 누가 떠날지 주민에게 물을 수 있어요. 무명에 가면 무슨 일이 있었는지 그곳 사람에게 직접 들어 봐요.”\n다음 장 · 무명']
};
