import {createScopedStorage,chapterDocument} from './storage-scope.js';
import {createJourneyBackupUI} from './journey-backup-ui.js';
import {PROLOGUE,ARRIVAL_BRIEFINGS,BRIEFING_KEY,readBriefingSeen,pendingBriefing} from './briefing.js';
import {PlanetMusic,PLANET_TRACKS,MUSIC_KEY,readMusicSettings} from './music.js';
import {NarrationPlayer} from './narration.js';
import {journeyStory,journeyRoute,readJourneyChapter} from './journey-story.js';
// chapters, assets and names are embedded by build-launcher.mjs.
const launchParams=new URLSearchParams(window.location?.search||'');
const qaNames=launchParams.getAll('qa');
if(qaNames.length && (qaNames.length!==1 || !/^[a-z0-9-]{1,48}$/.test(qaNames[0]))){
 const notice=document.getElementById('qaNotice');
 notice.hidden=false;
 notice.textContent='QA 주소를 확인해 주세요. ?qa=이름 형식으로 한 번만 입력하세요. 이름에는 영문 소문자, 숫자, 하이픈을 1~48자 사용할 수 있습니다.';
 throw new Error('Invalid QA save scope');
}
const qaScope=qaNames[0]||'';
const rendererOptions=launchParams.getAll('renderer');
const qaSoftware=!!qaScope&&rendererOptions.length===1&&rendererOptions[0]==='software';
const journeyStorage=qaScope?createScopedStorage(localStorage,qaScope):localStorage;
if(qaScope){const note=document.getElementById('qaNotice');if(note){note.hidden=false;note.textContent='별도 검증 저장 · '+qaScope+' · 기존 플레이 기록과 분리'+(qaSoftware?' · CPU 3D':'');}}
const frame=document.getElementById('gameFrame'),status=document.getElementById('launcherStatus'),modal=document.getElementById('briefing');
const fontCss=document.getElementById('uiFont').textContent;
const readProgress=key=>journeyStorage.getItem(key);
const seen=readBriefingSeen(readProgress);
let selected=null,childReady=false,loadTimer,pages=[],pageIndex=0,pendingChapter=null,pendingEntry='manual',entry='manual',replaying=false,voiceOn=false;
const musicPrefs=readMusicSettings(k=>journeyStorage.getItem(k));
const music=new PlanetMusic({contextFactory:()=>new (window.AudioContext||window.webkitAudioContext)(),clips:musicClips,delay:(f,ms)=>setTimeout(f,ms),onError:()=>{document.getElementById('musicStatus').textContent='음악을 재생할 수 없습니다. 음악 켜기를 다시 눌러 주세요.';document.getElementById('musicToggle').textContent='음악 켜기';document.getElementById('musicToggle').setAttribute?.('aria-pressed','false');}});
music.setVolume(musicPrefs.volume);
music.select('theme');
const musicToggle=document.getElementById('musicToggle'),musicVolume=document.getElementById('musicVolume');
const opening=document.getElementById('titleOpening'),openingMusic=document.getElementById('openingMusic');
musicVolume.value=Math.round(musicPrefs.volume*100);
function saveMusic(){try{journeyStorage.setItem(MUSIC_KEY,JSON.stringify({enabled:music.enabled,volume:music.volume}));}catch{}}
function musicLabel(){musicToggle.textContent=music.enabled?'음악 끄기':'음악 켜기';musicToggle.setAttribute?.('aria-pressed',String(music.enabled));openingMusic.textContent=music.enabled?'메인 테마 끄기':'메인 테마 듣기';document.getElementById('musicStatus').textContent=(music.enabled?'재생 · ':'선택한 곡 · ')+PLANET_TRACKS[music.chapter];}
musicLabel();
musicToggle.onclick=async()=>{musicPrefs.enabled=false;const ok=await music.enable(!music.enabled);if(ok)musicLabel();saveMusic();};
document.getElementById('openOpening').onclick=()=>{renderJourneyRoute();opening.showModal();};
document.getElementById('openingClose').onclick=()=>opening.close();
document.getElementById('openingStart').onclick=()=>{opening.close();playJourney();};
openingMusic.onclick=()=>musicToggle.onclick();
musicVolume.oninput=()=>{music.setVolume(Number(musicVolume.value)/100);saveMusic();};
function selectMusic(chapter){music.select(chapter);if(musicPrefs.enabled&&!music.enabled){musicPrefs.enabled=false;void music.enable(true).then(ok=>{if(ok)musicLabel();});}musicLabel();}
const backupUI=createJourneyBackupUI({document,window,store:journeyStorage,frame,names,current:()=>selected,ready:()=>childReady,reload:reloadAfterRestore,status:setStatus,onRestored:renderJourneyRoute});
function setStatus(message){status.hidden=false;document.getElementById('loadRetry').hidden=!selected;document.getElementById('loadMessage').textContent=message;}
function loadChapter(name,mode='manual'){
 childReady=false;entry=mode;music.setSceneLevel(1);
 if(music.chapter!==name)selectMusic(name);
 selected=name;clearTimeout(loadTimer);setStatus('행성을 여는 중입니다…');
 document.getElementById('welcome').hidden=true;frame.hidden=false;
 const html=chapters[name].replace('__RECOMMAND_UI_FONT_CSS__',()=>fontCss).replace('<html ','<html data-launch-chapter="'+name+'" ');
 frame.srcdoc=chapterDocument(html,assets,qaScope,qaSoftware);
 document.title=names[name]+' · RE:COMMAND '+version;
 loadTimer=setTimeout(()=>setStatus('시작이 지연되고 있습니다. Chrome 또는 Edge에서 실행하거나 다시 열기를 눌러 주세요.'),15000);
}
function reloadAfterRestore(name,result){
 const {mode}=readJourneyChapter(readProgress,name);
 if(mode!=='start'){loadChapter(name,mode);return;}
 clearTimeout(loadTimer);
 selected=null;childReady=false;entry='manual';
 frame.hidden=true;frame.removeAttribute('srcdoc');
 document.getElementById('welcome').hidden=false;
 document.title='RE:COMMAND '+version+' · 네 행성';
 selectMusic('theme');
 setStatus(result+' 첫 화면에서 여정을 이어가세요.');
 document.getElementById('playJourney').focus();
}
function openChapter(name,mode='manual'){
 if(backupUI.blocked||backupUI.isOpen()||!Object.hasOwn(chapters,name))return;
 selectMusic(name);
 if(mode==='resume'||mode==='review'||mode==='unavailable'){loadChapter(name,mode);return;}
 const next=pendingBriefing(name,mode==='start'&&name!=='yuon'?{...seen,intro:true}:seen);
 if(next.length){showBriefing(next,name,false,mode);return;}
 loadChapter(name,mode);
}
function renderJourneyRoute(){
 const route=journeyRoute(readProgress),name=names[route.chapter];
 let label='여정 시작',hint='유온에서 첫 이야기가 시작됩니다.';
 if(route.mode==='review'){label=name+' 기록 확인';hint='이 행성의 기록을 읽을 수 없습니다. 진행 보관에서 원본을 확인할 수 있습니다.';}
 else if(route.mode==='unavailable'){label='게임 열기';hint='브라우저 저장소에 접근할 수 없습니다.';}
 else if(route.finished){label=name+' 다시 둘러보기';hint='완료한 여정을 이어서 탐험할 수 있습니다.';}
 else if(route.next){label='다음 행성 · '+name;hint='앞선 장을 마쳤습니다.';}
 else if(route.mode==='resume'){label=name+' 이어가기';hint='저장된 진행에서 이어갑니다.';}
 document.getElementById('playJourney').textContent=label;
 document.getElementById('openingStart').textContent=label;
 document.getElementById('journeyProgress').textContent=route.completed?
  '완료한 행성 '+route.completed+' / '+Object.keys(chapters).length+' · '+hint:hint;
 return route;
}
function playJourney(){const {chapter,mode}=renderJourneyRoute();openChapter(chapter,mode);}
function startJourneyEntry(){
 if(entry!=='start'&&entry!=='resume')return;
 const requested=entry;entry='manual';
 if(selected==='swaehae')return; // This chapter already enters play when it loads.
 const mode=readJourneyChapter(readProgress,selected).mode;
 if(mode!=='resume'&&!(mode==='start'&&requested==='start'))return;
 const id=selected==='yuon'?(mode==='resume'?'continue':'start'):(mode==='resume'?'lateContinue':'lateNew');
 frame.contentDocument?.getElementById(id)?.click();
}
const narrator=new NarrationPlayer({makeAudio:src=>new window.Audio(src),duck:v=>music.duck(v),status:state=>{document.getElementById('voiceStatus').textContent=state==='playing'?'한국어 나레이션을 재생 중입니다.':state==='ended'?'음성 안내를 마쳤습니다.':'음성을 재생하지 못했습니다. 글로 계속할 수 있습니다.';}});
function cancelVoice(){narrator.stop();}
function voiceAvailability(){const available=typeof window.Audio==='function'&&!!narrationClips[pages[pageIndex]?.tag];document.getElementById('briefVoice').disabled=!available;document.getElementById('briefVoice').hidden=!available;document.getElementById('voiceStatus').hidden=!available;document.getElementById('briefVoice').textContent=voiceOn?'음성 끄기':'음성 듣기';document.getElementById('voiceStatus').textContent=available?'선택하면 내장된 한국어 나레이션을 재생합니다.':'이 장면의 나레이션은 준비 중입니다. 글로 안내합니다.';return available;}
function narrate(){cancelVoice();const available=voiceAvailability();if(voiceOn&&available&&modal.open)void narrator.play(narrationClips[pages[pageIndex].tag]);}
function renderBriefing(){const p=pages[pageIndex];document.getElementById('briefTag').textContent=p.tag;document.getElementById('briefTitle').textContent=p.title;document.getElementById('briefBody').textContent=p.body;document.getElementById('briefGoal').textContent=p.goal;document.getElementById('briefCount').textContent=(pageIndex+1)+' / '+pages.length;document.getElementById('briefBack').disabled=pageIndex===0;document.getElementById('briefNext').textContent=pageIndex===pages.length-1?(replaying?'안내 닫기':names[pendingChapter]+(pendingChapter==='swaehae'?'로':'으로')+' 출발'):'다음';document.getElementById('briefTitle').focus();narrate();}
function showBriefing(next,chapter,replay,mode='manual'){cancelVoice();pages=next;pageIndex=0;pendingChapter=chapter;pendingEntry=mode;replaying=replay;modal.dataset.chapter=chapter||'yuon';voiceAvailability();modal.showModal();renderBriefing();}
function finishBriefing(){cancelVoice();modal.close();if(!replaying){seen.intro=true;seen[pendingChapter]=true;try{journeyStorage.setItem(BRIEFING_KEY,JSON.stringify(seen));}catch{}loadChapter(pendingChapter,pendingEntry);}else document.getElementById('journeyHelp').focus();}
document.getElementById('briefNext').onclick=()=>{if(pageIndex===pages.length-1)finishBriefing();else{pageIndex++;renderBriefing();}};
document.getElementById('briefBack').onclick=()=>{if(pageIndex){pageIndex--;renderBriefing();}};
document.getElementById('briefSkip').onclick=finishBriefing;
document.getElementById('briefVoice').onclick=()=>{voiceOn=!voiceOn;document.getElementById('briefVoice').textContent=voiceOn?'음성 끄기':'음성 듣기';narrate();};
modal.addEventListener('cancel',e=>{e.preventDefault();finishBriefing();});
const storyPanel=document.getElementById('journeyStory');
const journeyHelp=document.getElementById('journeyHelp');
journeyHelp.onclick=()=>{
 const list=document.getElementById('journeyChapters');
 const entries=journeyStory(key=>journeyStorage.getItem(key)).map(({title,premise,outcome})=>{
  const chapter=document.createElement('li');
  const heading=document.createElement('h3');
  const body=document.createElement('p');
  heading.textContent=title;
  body.textContent=premise;
  chapter.append(heading,body);
  if(outcome){
   const result=document.createElement('p');
   result.className='storyOutcome';
   result.textContent='남긴 결정 · '+outcome;
   chapter.append(result);
  }
  return chapter;
 });
 list.replaceChildren(...entries);
 storyPanel.showModal();
 document.getElementById('journeyStoryTitle').focus();
 storyPanel.scrollTop=0;
};
document.getElementById('closeJourneyStory').onclick=()=>storyPanel.close();
document.getElementById('replayBriefing').onclick=()=>{storyPanel.close();showBriefing([...PROLOGUE,...(ARRIVAL_BRIEFINGS[selected]||[])],selected||'yuon',true);};
document.getElementById('loadRetry').onclick=()=>{if(selected)loadChapter(selected,entry);};
for(const button of document.querySelectorAll('[data-chapter]')){button.onclick=()=>openChapter(button.dataset.chapter);button.disabled=false;}
document.getElementById('journeyHelp').disabled=false;
renderJourneyRoute();
document.getElementById('playJourney').onclick=playJourney;
document.getElementById('playJourney').disabled=false;
window.addEventListener('storage',()=>{if(!selected)renderJourneyRoute();});
window.addEventListener('message',e=>{
 if(e.source!==frame.contentWindow||!e.data)return;
 if(backupUI.handleMessage(e.data))return;
 if(e.data.type==='recommand-switch'){
  const chapter=e.data.chapter;
  if(Object.hasOwn(chapters,chapter))openChapter(chapter,e.data.journey===true?readJourneyChapter(readProgress,chapter).mode:'manual');
  return;
 }
 if(e.data.chapter!==selected)return;
 if(selected==='hwanseong'&&e.data.type==='recommand-orbit-score'&&[1,.42,.62,.85].includes(e.data.level)){music.setSceneLevel(e.data.level);return;}
 if(selected==='hwanseong'&&e.data.type==='recommand-orbit-credits'&&typeof e.data.open==='boolean'){music.setSceneLevel(1);selectMusic(e.data.open?'theme':selected);return;}
 if(e.data.type==='recommand-child-ready'){
  if(frame.contentDocument&&frame.contentDocument.documentElement?.dataset.launchChapter!==selected)return;
  childReady=true;clearTimeout(loadTimer);status.hidden=true;frame.focus();startJourneyEntry();
 }
 if(e.data.type==='recommand-child-error'){clearTimeout(loadTimer);setStatus('불러오기 실패: '+e.data.message);}
});
window.addEventListener('pagehide',()=>{cancelVoice();void music.visibility(true);});document.addEventListener('visibilitychange',()=>{if(document.hidden)cancelVoice();void music.visibility(document.hidden);});
