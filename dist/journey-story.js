import {JOURNEY_KEYS,validateJourneyRecord} from './journey-backup.js';

const STORY_CHAPTERS=[
 {id:'yuon',title:'유온 · 보호가 가둔 정원',
  premise:'숲을 지키던 장치가 숲의 생명을 공격한다. 루미와 함께 무엇을 지키라는 명령이었는지 알아본다.',
  outcomes:{preserve:'공격은 멈췄지만 숲의 경계는 닫힌 채 남았다. 위험을 막는 결정이 주민의 길도 막을 수 있다는 첫 질문을 남겼다.',rewrite:'공격을 멈추고 숲의 경계를 주민 응답에 따라 정하기로 했다. 보호의 기준을 그곳에 사는 사람에게 되돌려 주었다.'}},
 {id:'swaehae',title:'쇄해 · 항구를 살린 닫힌 문',
  premise:'거센 파도를 막은 제방이 이제는 배의 출항도 막고 있다. 항구 사람들에게 왜 문을 다시 열지 못했는지 묻는다.',
  outcomes:{released:'돌아올 물길을 열어 두고, 배를 띄울 때는 주민이 정하도록 했다. 항구는 다음 출항을 스스로 결정할 수 있다.'}},
 {id:'mumyeong',title:'무명 · 이름이 비어 있는 기록',
  premise:'마을 사람들은 같은 밤을 다르게 기억한다. 증언과 남은 흔적을 맞춰 보며 기록에서 무엇이 빠졌는지 살핀다.',
  outcomes:{restore:'주민의 기록을 복원했다. 서로 다른 기억도 각자의 말로 기록할 자리가 생겼다.',witness:'주민은 이름을 밝히지 않아도 자신이 본 일을 남길 수 있게 됐다. 누구의 말인지보다 어떤 말을 했는지가 먼저였다.'}},
 {id:'hwanseong',title:'환성 · 다음 명령을 쓰는 자리',
  premise:'세 행성에서 온 신호가 한 궤도에 모인다. 그 목소리를 듣고 앞으로 오래된 명령을 어떻게 다룰지 정한다.',
  outcomes:{guarded:'공격을 멈추고 주민이 답할 회선을 열어 두었다. 최종 결정의 책임은 아직 여행자에게 남았다.',shared:'주민의 판단을 대신하던 명령을 거두었다. 네 행성은 각자 응답하고, 다시 서로에게 물을 수 있게 됐다.'}}
];

export function readJourneyChapter(read,chapter){
 let present=false,unavailable=false;
 for(const suffix of ['','.backup']){
  let raw;
  try{raw=read(JOURNEY_KEYS[chapter]+suffix);}catch{unavailable=true;continue;}
  if(raw===null||raw===undefined)continue;
  present=true;
  try{
   const record=validateJourneyRecord(chapter,raw);
   const ending=chapter==='yuon'?record.state.ending:chapter==='swaehae'?(record.boss.rewritten?'released':null):record.ending;
   return {mode:'resume',ending};
  }catch{}
 }
 return {mode:present?'review':unavailable?'unavailable':'start',ending:null};
}

export function journeyRoute(read){
 const chapters=Object.keys(JOURNEY_KEYS);
 const progress=chapters.map(id=>readJourneyChapter(read,id));
 const reached=progress.findLastIndex(step=>step.mode==='resume'||step.mode==='review');
 const here=progress[reached];
 const next=!!here?.ending&&reached<chapters.length-1;
 const index=next?reached+1:Math.max(0,reached);
 return {chapter:chapters[index],mode:progress[index].mode,next,finished:!next&&!!here?.ending,completed:progress.filter(step=>step.ending).length};
}

export function journeyStory(read){
 return STORY_CHAPTERS.map(({id,title,premise,outcomes})=>{
  const {ending}=readJourneyChapter(read,id);
  const outcome=Object.hasOwn(outcomes,ending)?outcomes[ending]:null;
  return {title,premise,outcome};
 });
}
