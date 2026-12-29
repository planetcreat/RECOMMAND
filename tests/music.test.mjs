import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {setImmediate as settle} from 'node:timers/promises';
import {PlanetMusic,PLANET_TRACKS,MUSIC_LOOP_PADDING,MUSIC_LOOP_SECONDS,readMusicSettings} from '../dist/music.js';
import {launcherHarness} from './launcher-harness.mjs';

function harness(){
 const ramps=[],sources=[],delays=[],decoded=[];
 const holds=new Map(),failures=[];
 const param=()=>({value:0,cancelScheduledValues(){},setTargetAtTime(v,t,c){ramps.push({v,t,c});}});
 const ctx={
  currentTime:0,destination:{},state:'suspended',
  async resume(){this.state='running';},
  async suspend(){this.state='suspended';},
  async decodeAudioData(bytes){
   const chapter=new TextDecoder().decode(bytes);
   decoded.push(chapter);
   if(holds.has(chapter))await holds.get(chapter);
   return {chapter,duration:chapter==='theme'?64.24:32};
  },
  createGain(){return{gain:param(),connect(){},disconnect(){}};},
  createBufferSource(){
   const source={connect(){},disconnect(){},start(when,offset){this.started=true;this.offset=offset;},stop(){this.stopped=true;}};
   sources.push(source);
   return source;
  }
 };
 const clips=Object.fromEntries(Object.keys(PLANET_TRACKS).map(chapter=>[chapter,btoa(chapter)]));
 let created=0;
 const music=new PlanetMusic({clips,contextFactory(){created++;return ctx;},delay:f=>delays.push(f),onError:()=>failures.push('error')});
 return{music,ctx,ramps,sources,delays,decoded,holds,failures,get created(){return created;}};
}

test('finale music level composes with narration and resets without changing saved volume',async()=>{
 const {music,ramps}=harness();
 music.setVolume(.5);await music.enable(true);
 music.setSceneLevel(.42);assert.equal(ramps.at(-1).v,.21);
 music.duck(true);assert.equal(ramps.at(-1).v,.21*.24);
 music.duck(false);music.setSceneLevel(1);assert.equal(ramps.at(-1).v,.5);
});

test('the theme and four planet recordings are embedded byte-for-byte in the offline launcher',()=>{
 const launcher=fs.readFileSync(new URL('../release/PLAY-RECOMMAND.html',import.meta.url),'utf8');
 const embedded=JSON.parse(launcher.match(/,musicClips=(\{[^\r\n]+\});/)[1]);
 assert.deepEqual(Object.keys(embedded),Object.keys(PLANET_TRACKS));
 const tracks=Object.keys(embedded).map(chapter=>{
  const file=fs.readFileSync(new URL('../dist/audio/music/'+chapter+'.ogg',import.meta.url));
  assert.equal(file.toString('ascii',0,4),'OggS');
  assert(file.includes('OpusHead'));
  assert(Buffer.from(embedded[chapter],'base64').equals(file));
  return file.length;
 });
 assert.equal(new Set(tracks).size,5);
});

test('the opening leads to Yuon and trusted credits messages select and restore the score',()=>{
 const {elements,events,buttons}=launcherHarness({seenAll:true});
 assert.match(elements.musicStatus.textContent,/첫 신호/);
 elements.openOpening.onclick();
 assert.equal(elements.titleOpening.open,true);
 elements.openingStart.onclick();
 assert.equal(elements.titleOpening.open,false);
 assert.match(elements.musicStatus.textContent,/남겨진 숨/);
 buttons.find(button=>button.dataset.chapter==='hwanseong').onclick();
 const message=(open,source)=>events.message({source,data:{type:'recommand-orbit-credits',chapter:'hwanseong',open}});
 message(true,{});
 assert.match(elements.musicStatus.textContent,/대답이 닿는 궤도/);
 message(true,elements.gameFrame.contentWindow);
 assert.match(elements.musicStatus.textContent,/첫 신호/);
 message(false,elements.gameFrame.contentWindow);
 assert.match(elements.musicStatus.textContent,/대답이 닿는 궤도/);
});

test('every track starts and repeats inside its encoder padding',async()=>{
 const {music}=harness();
 assert.deepEqual(Object.keys(MUSIC_LOOP_SECONDS).sort(),Object.keys(PLANET_TRACKS).sort());
 await music.enable(true);
 for(const chapter of Object.keys(PLANET_TRACKS)){
  music.select(chapter);await settle();
  const {source}=music.track;
  assert.equal(music.track.chapter,chapter);
  assert.equal(source.offset,MUSIC_LOOP_PADDING);
  assert.equal(source.loopStart,MUSIC_LOOP_PADDING);
  assert(Math.abs(source.loopEnd-source.loopStart-MUSIC_LOOP_SECONDS[chapter])<1e-8);
 }
});

test('each recording holds its whole loop with padding on both sides',()=>{
 for(const [chapter,seconds] of Object.entries(MUSIC_LOOP_SECONDS)){
  const ogg=fs.readFileSync(new URL('../dist/audio/music/'+chapter+'.ogg',import.meta.url));
  const preSkip=ogg.readUInt16LE(ogg.indexOf('OpusHead')+10);
  const granule=Number(ogg.readBigInt64LE(ogg.lastIndexOf('OggS')+6));
  const duration=(granule-preSkip)/48000;
  assert(Math.abs(duration-seconds-MUSIC_LOOP_PADDING*2)<.005,chapter+' '+duration);
 }
});

test('the loop blend lands on the audio that precedes its start in both channels',async()=>{
 const h=harness(),rate=1000,length=Math.round((MUSIC_LOOP_SECONDS.mumyeong+MUSIC_LOOP_PADDING*2)*rate);
 const channels=[0,1].map(c=>Float32Array.from({length},(_,i)=>i<200?.5+c*.1:-.5));
 h.ctx.decodeAudioData=async()=>({sampleRate:rate,length,numberOfChannels:2,getChannelData:c=>channels[c]});
 h.music.select('mumyeong');await h.music.enable(true);
 const end=Math.round(MUSIC_LOOP_PADDING*rate)+Math.round(MUSIC_LOOP_SECONDS.mumyeong*rate);
 for(const [c,samples] of channels.entries()){
  assert(Math.abs(samples[end-1]-(.5+c*.1))<1e-6);
  assert.equal(samples[end-13],-.5);
 }
});

test('music waits for enable, loops decoded recordings, crossfades and caches revisited chapters',async()=>{
 const h=harness();h.music.select('mumyeong');assert.equal(h.created,0);
 assert.equal(await h.music.enable(true),true);
 const first=h.music.track;
 assert.equal(first.source.buffer.chapter,'mumyeong');
 assert(first.source.loop&&first.source.started);
 h.music.select('swaehae');await settle();
 assert.equal(h.music.track.source.buffer.chapter,'swaehae');
 assert(h.ramps.some(r=>r.v===0&&r.c===.3));
 assert.equal(h.delays.length,1);h.delays.shift()();assert(first.source.stopped);
 h.music.select('mumyeong');await settle();
 assert.deepEqual(h.decoded,['mumyeong','swaehae']);
 await h.music.enable(false);assert.equal(h.music.track,null);
});

test('hiding stops playback, restoring resumes, narration ducks and volume clamps',async()=>{
 const h=harness();await h.music.enable(true);h.music.setVolume(.5);h.music.duck(true);assert.equal(h.ramps.at(-1).v,.12);
 await h.music.visibility(true);
 assert.equal(h.ctx.state,'suspended');assert.equal(h.music.track,null);
 await h.music.visibility(false);
 assert.equal(h.ctx.state,'running');assert(h.music.track.source.started);
 h.music.duck(false);h.music.setVolume(9);assert.equal(h.music.volume,1);
 h.music.setVolume(NaN);assert.equal(h.music.volume,1);
});

test('late-decoding music cannot start after a fast switch or after turning music off',async()=>{
 const h=harness();
 let first,second;
 h.holds.set('swaehae',new Promise(resolve=>{first=resolve;}));
 h.holds.set('mumyeong',new Promise(resolve=>{second=resolve;}));
 await h.music.enable(true);
 h.music.select('swaehae');h.music.select('hwanseong');await settle();
 first();await settle();assert.equal(h.music.track.chapter,'hwanseong');
 h.music.select('mumyeong');await h.music.enable(false);
 second();await settle();assert.equal(h.music.track,null);
 assert.deepEqual(h.sources.map(source=>source.buffer.chapter),['yuon','hwanseong']);
});

test('turning off during resume prevents playback and unavailable audio fails safely',async()=>{
 const h=harness();let resolve;h.ctx.resume=()=>new Promise(r=>{resolve=r;});
 const enabling=h.music.enable(true);await h.music.enable(false);resolve();await enabling;
 assert.equal(h.sources.length,0);
 const bad=harness();bad.ctx.decodeAudioData=async()=>{throw Error('decode failed');};
 assert.equal(await bad.music.enable(true),false);assert.equal(bad.failures.length,1);assert.equal(bad.music.enabled,false);
});

test('settings survive blocked or malformed storage without touching game saves',()=>{
 assert.deepEqual(readMusicSettings(()=>{throw Error('blocked');}),{enabled:false,volume:.35});
 assert.deepEqual(readMusicSettings(()=>'null'),{enabled:false,volume:.35});
 assert.deepEqual(readMusicSettings(()=>'invalid'),{enabled:false,volume:.35});
 assert.deepEqual(readMusicSettings(()=>'{"enabled":true,"volume":-1}'),{enabled:true,volume:0});
});
