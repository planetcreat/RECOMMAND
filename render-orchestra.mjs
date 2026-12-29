// Renders the four planet scores for a small orchestra from the CC0 VSCO 2 CE recordings.
// Usage: node render-orchestra.mjs <VSCO-2-CE folder> [ffmpeg] [planet] [stem folder]
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {MUSIC_LOOP_PADDING,MUSIC_LOOP_SECONDS} from './dist/music.js';

const [library,ffmpeg='ffmpeg',planet,stemFolder]=process.argv.slice(2);
if(!library)throw Error('Usage: node render-orchestra.mjs <VSCO-2-CE folder> [ffmpeg] [planet] [stem folder]');
const rate=48000,TAU=Math.PI*2;

// The library names octaves two ways: `octave` 2 reads C3 as middle C, 1 reads C4 as middle C.
// Each entry places a player on the stage: pan, distance (hall share) and bow/breath shape.
// `ceiling` removes finger ticks above a low instrument's own range.
const instruments={
 violin1:{dir:'Strings/Violin Section/susVib',octave:2,layers:['_v1','_v2'],pan:-.42,hall:.34,attack:.11,release:.34,lead:.07,gain:1},
 violin2:{dir:'Strings/Violin Section/susVib',octave:2,layers:['_v1','_v2'],pan:-.16,hall:.4,attack:.16,release:.4,lead:.08,gain:.9,cents:4},
 tremolo:{dir:'Strings/Violin Section/Trem',octave:2,layers:['_v1','_v2'],pan:-.3,hall:.42,attack:.3,release:.5,lead:.06,gain:.8},
 viola:{dir:'Strings/Viola Section/susvib',octave:2,layers:['_v1','_v2'],pan:.2,hall:.4,attack:.16,release:.4,lead:.08,gain:.95},
 cello:{dir:'Strings/Cello Section/susvib',octave:2,layers:['_v1','_v3'],pan:.38,hall:.34,attack:.12,release:.4,lead:.07,gain:1.05},
 bass:{dir:'Strings/Solo Contrabass/SusVib',octave:2,layers:['_v1','_v3'],pan:.5,hall:.3,attack:.1,release:.35,lead:.05,gain:1.1},
 violinPizz:{dir:'Strings/Violin Section/Pizz',octave:2,layers:['_v1','_v2'],pluck:true,pan:-.34,hall:.36,release:.5,gain:.9},
 violaPizz:{dir:'Strings/Viola Section/pizz',octave:2,layers:['_v1','_v2'],pluck:true,pan:.16,hall:.36,release:.5,gain:.9},
 celloPizz:{dir:'Strings/Cello Section/pizzT',octave:2,layers:['_v1','_v2'],pluck:true,pan:.36,hall:.32,release:.7,gain:1.05},
 bassPizz:{dir:'Strings/Solo Contrabass/Pizz',octave:2,layers:['_v3'],pluck:true,pan:.48,hall:.24,release:.8,gain:1.25,ceiling:2200},
 soloViolin:{dir:'Strings/Solo Violin/Arco Vib',octave:1,layers:['_p','_f'],pan:-.2,hall:.42,attack:.12,release:.35,lead:.05,gain:.95},
 harp:{dir:'Strings/Harp',octave:1,layers:[''],pluck:true,pan:-.56,hall:.36,release:1.4,gain:1,cents:9},
 flute:{dir:'Woodwinds/Flute/susvib',octave:2,layers:[''],pan:-.1,hall:.4,attack:.06,release:.2,lead:.03,gain:.95},
 piccolo:{dir:'Woodwinds/Piccolo/Sus',octave:2,layers:[''],pan:-.18,hall:.46,attack:.05,release:.2,lead:.03,gain:.6},
 oboe:{dir:'Woodwinds/Oboe/Vib',octave:2,layers:['_v1','_v3'],pan:.1,hall:.4,attack:.06,release:.2,lead:.02,gain:.8},
 clarinet:{dir:'Woodwinds/Clarinet/susLong',octave:2,layers:['_v1','_v2'],skip:/F#5/,pan:-.04,hall:.42,attack:.07,release:.22,lead:.04,gain:.9},
 bassoon:{dir:'Woodwinds/Bassoon/vib',octave:2,layers:['_v1','_v2'],pan:.18,hall:.42,attack:.06,release:.22,lead:.03,gain:.85},
 horn:{dir:'Brass/F Horn/sus',octave:2,layers:['_v1','_v2'],pan:-.36,hall:.58,attack:.12,release:.4,lead:.04,gain:.95},
 piano:{dir:'Keys/Upright Nr1',octave:1,layers:['_pp','_mf'],pluck:true,pan:-.24,hall:.34,release:.6,gain:2},
 glock:{dir:'Percussion/Glock',octave:2,layers:[''],pluck:true,pan:.3,hall:.5,release:1.6,gain:1,cents:-10},
 marimba:{dir:'Percussion/Marimba',octave:2,layers:[''],pluck:true,pan:.34,hall:.36,release:.7,gain:.8},
 timpani:{pluck:true,pan:.1,hall:.6,release:1.4,gain:1.1,files:[[41.5,'Percussion/Timpani/Timpani1_Hit_v3_rr1_Sum.wav'],[46.9,'Percussion/Timpani/Timpani2_Hit_v3_rr1_Sum.wav'],[49.5,'Percussion/Timpani/Timpani3_Hit_v3_rr1_Sum.wav']]},
 percussion:{pluck:true,pan:.26,hall:.44,release:1.2,gain:.5,exact:true,files:[
  [1,'VSCO 1 Percussion/varMetal/triangle/2/triangle2_hit_p.wav'],
  [2,'Miscellania Raw/Misc 2/tamb2_1.wav'],
  [3,'Miscellania Raw/Misc 2/tamb2_2.wav'],
  [4,'Miscellania Raw/Misc 2/sleighbell1_hit_1.wav'],
  [5,'Miscellania Raw/Misc 2/sleighbell1_hit_quiet.wav'],
  [6,'VSCO 1 Percussion/varMetal/Cymbals/susp/susp_hit_softmall_roll2_cresc.wav'],
  [7,'VSCO 1 Percussion/varMetal/Cymbals/susp/susp_hit_softmall_p.wav']]}
};
const TRIANGLE=1,TAMB=2,TAMB_SOFT=3,SLEIGH=4,SLEIGH_SOFT=5,CYMBAL_ROLL=6,CYMBAL=7;

const pitchClass={C:0,D:2,E:4,F:5,G:7,A:9,B:11};
const qualities={'':[0,4,7],m:[0,3,7],maj7:[0,4,7,11],m7:[0,3,7,10],7:[0,4,7,10],m9:[0,3,7,10,14],maj9:[0,4,7,11,14],9:[0,4,7,10,14],'7sus':[0,5,7,10],'9sus':[0,5,7,10,14],add9:[0,4,7,14]};

function parsePitch(text){
 const m=/^([A-G])([#b]?)(-?\d)$/.exec(text);
 if(!m)throw Error('Bad note '+text);
 return 12*(+m[3]+1)+pitchClass[m[1]]+(m[2]==='#'?1:m[2]==='b'?-1:0);
}
function parseChord(text){
 const m=/^([A-G][#b]?)([^/]*)(?:\/([A-G][#b]?))?$/.exec(text),pc=name=>(parsePitch(name+'4'))%12;
 if(!m||!qualities[m[2]])throw Error('Bad chord '+text);
 const root=pc(m[1]);
 return {root,bass:m[3]?pc(m[3]):root,tones:qualities[m[2]].map(i=>(root+i)%12),third:(root+qualities[m[2]][1])%12};
}

function random(seed){return()=>{seed=(Math.imul(seed,1664525)+1013904223)|0;return(seed>>>0)/4294967296;};}

function score(beats,bars,{seed,sway=.012,settle=[]}){
 const rnd=random(seed),wobble=()=>(rnd()+rnd()+rnd()-1.5)/1.5,notes=[];
 // Conductor's breathing: phrases lean forward, then settle. Scaled to the loop length later.
 const starts=[0];
 for(let bar=0;bar<bars;bar++)starts.push(starts[bar]+1+sway*Math.sin((bar+.5)/4*Math.PI)+(settle.includes(bar+1)?.05:0));
 const time=(bar,beat)=>{
  const at=bar+beat/beats,k=Math.min(bars-1,Math.max(0,Math.floor(at)));
  return starts[k]+(at-k)*(starts[k+1]-starts[k]);
 };
 const play=(voice,midi,bar,beat,length,velocity,{pan=0,loose=1,swell=.12}={})=>{
  if(!instruments[voice])throw Error('Unknown voice '+voice);
  notes.push({voice,midi,start:time(bar-1,beat),end:time(bar-1,beat+length),velocity:velocity*(1+.07*wobble()),late:.011*loose*wobble(),pan,swell});
 };
 // Bars are separated by "|", each token is Pitch:beats ("r" rests). Phrase arcs shape the line.
 const line=(voices,bar,text,velocity,{shift=0,legato=.06,...options}={})=>{
  const bars=text.split('|');
  for(const [i,source] of bars.entries()){
   let beat=0;
   for(const token of source.trim().split(/\s+/)){
    const [pitch,length]=token.split(':');
    const arc=.86+.18*Math.sin(Math.PI*((i+beat/beats)%4+.4)/4.4);
    if(pitch!=='r')for(const [k,voice] of [].concat(voices).entries())
     play(voice,parsePitch(pitch)+[].concat(shift)[k%[].concat(shift).length],bar+i,beat,+length+(instruments[voice].pluck?0:legato),velocity*arc*(k?.8:1),options);
    beat+=+length;
   }
   if(Math.abs(beat-beats)>.001)throw Error('Bar '+(bar+i)+' has '+beat+' beats');
  }
 };
 const near=(pc,low)=>low+((pc-low)%12+12)%12;
 // Moves each inner voice to its closest chord tone while keeping the harmony complete.
 const ranges=[[50,64],[57,70],[62,76],[67,81]];
 let previous=[55,62,67,72];
 const rubs=v=>v.some((x,i)=>v.slice(i+1).some(y=>y-x===1||y-x===13));
 const voicing=chord=>{
  let best=null,cost=Infinity;
  const pools=ranges.map(([lo,hi])=>{const out=[];for(let n=lo;n<=hi;n++)if(chord.tones.includes(n%12))out.push(n);return out;});
  for(const a of pools[0])for(const b of pools[1])if(b>a)for(const c of pools[2])if(c>b)for(const d of pools[3])if(d>c){
   const set=new Set([a%12,b%12,c%12,d%12]),v=[a,b,c,d];
   const value=v.reduce((s,n,i)=>s+Math.abs(n-previous[i])**1.3,0)+(set.has(chord.third)?0:14)+(4-set.size)*4+(b-a<3?3:0)+(rubs(v)?30:0);
   if(value<cost){cost=value;best=v;}
  }
  return previous=best;
 };
 const each=(bar,names,visit)=>names.trim().split(/\s+/).forEach((name,i)=>visit(parseChord(name),bar+i,i));
 return {beats,bars,notes,play,line,near,voicing,each,finish:seconds=>{
  const scale=seconds/starts[bars];
  for(const n of notes){n.start=n.start*scale;n.end=n.end*scale;}
  return notes;
 }};
}

// Sustained strings: four inner voices over cello and bass.
function strings(s,bar,chords,velocity,{low=true,top=true,tremolo=false,bass=.9}={}){
 s.each(bar,chords,(chord,at,i)=>{
  const [a,b,c,d]=s.voicing(chord),v=velocity*(.92+.1*Math.sin(Math.PI*(i%4+.5)/4)),hold=s.beats+.12;
  s.play('viola',a,at,0,hold,v);
  s.play('violin2',b,at,0,hold,v*.92);
  s.play(tremolo?'tremolo':'violin2',c,at,0,hold,v*.86,{pan:-.08});
  if(top)s.play(tremolo?'tremolo':'violin1',d,at,0,hold,v*.8);
  if(low){
   s.play('cello',s.near(chord.bass,38),at,0,hold,v*bass);
   s.play('bass',s.near(chord.bass,29),at,0,hold,v*bass*.95);
  }
 });
}

function garden(){
 const s=score(4,32,{seed:1207,settle:[16,24,32]});
 const A='Fmaj7 C/E Dm7 Gm7 Bbmaj7 Am7 Gm7 C9',B='Bbmaj7 C7 Am7 Dm7 Gm7 A7 G9 C9sus';
 const theme='r:.5 A4:1 C5:1 D5:1.5|C5:2.5 G4:1.5|r:.5 A4:1 F4:1 D4:1.5|F4:1.5 G4:2.5|C5:1 D5:1.5 F5:1.5|E5:2 C5:2|r:.5 Bb4:1 A4:1 F4:1.5|G4:2 E4:2';
 const answer='r:.5 A4:.5 C5:1 D5:.5 C5:.5 A4:1|C5:1.5 D5:.5 C5:.5 G4:1.5|r:.5 A4:.5 A4:.5 G4:.5 F4:1 D4:1|F4:1 G4:.5 A4:.5 G4:2|Bb4:.5 C5:.5 D5:1.5 F5:1.5|E5:1.5 D5:.5 C5:2|r:.5 Bb4:.5 D5:.5 C5:.5 A4:1 F4:1|G4:1 C5:1 D5:1 E5:1';
 const middle='F5:1.5 D5:.5 F5:1 G5:1|E5:2 C5:1 r:1|E5:1.5 C5:.5 E5:1 F5:1|D5:3 r:1|D5:1.5 Bb4:.5 D5:1 F5:1|E5:1 C#5:1 A4:1 C#5:1|D5:2 F5:1 A5:1|G5:2 E5:1 D5:1';
 const counter='A3:3 G3:1|G3:3 E3:1|F3:2 A3:2|Bb3:3 A3:1|D4:3 C4:1|C4:2 E4:2|D4:2 Bb3:2|Bb3:2 G3:2';
 // Bouncing plucked strings: bass on the strong beats, chords skipping between them.
 const bounce=(bar,chords,level,busy)=>s.each(bar,chords,(chord,at)=>{
  const [a,b,c,d]=s.voicing(chord),fifth=chord.tones[2];
  s.play('bassPizz',s.near(chord.bass,29),at,0,1.2,.62*level);
  s.play('celloPizz',s.near(chord.bass,41),at,0,1,.44*level);
  s.play('bassPizz',s.near(fifth,31),at,2,1.1,.5*level);
  s.play('celloPizz',s.near(fifth,43),at,2,.9,.36*level);
  for(const [beat,accent] of busy?[[1,1],[1.5,.6],[2.5,.62],[3,1],[3.5,.55]]:[[1,1],[3,.9]]){
   s.play('violaPizz',a,at,beat,.5,.34*level*accent);
   s.play('violinPizz',b,at,beat,.5,.3*level*accent);
   s.play('violinPizz',c,at,beat,.5,.28*level*accent,{pan:.1});
   if(busy&&accent===1)s.play('violinPizz',d,at,beat,.5,.22*level);
  }
 });
 const ripple=(bar,chords,velocity)=>s.each(bar,chords,(chord,at)=>{
  const tones=[0,2,1,3,2,1,2,3].map(k=>chord.tones[k%chord.tones.length]);
  let last=55;
  tones.forEach((pc,k)=>{last=s.near(pc,k%4===0?53:last-4);s.play('harp',last,at,k*.5,1.4,velocity*(k%4?.72:1));});
 });
 const sparkle=(bar,chords,velocity)=>s.each(bar,chords,(chord,at,i)=>{
  if(i%2)[2.5,3,3.5].forEach((beat,k)=>s.play('glock',s.near(chord.tones[(k+1)%chord.tones.length],84),at,beat,.6,velocity*(1-k*.12)));
 });
 // 1–8: flute and harp over plucked strings.
 bounce(1,A,.8,false);ripple(1,A,.22);
 s.line('flute',1,theme,.42,{shift:12});
 strings(s,1,A,.13,{low:false,top:false});
 sparkle(1,A,.13);
 // 9–16: the violins take the tune, oboe and glockenspiel brighten it.
 bounce(9,A,1,true);strings(s,9,A,.17,{low:false,top:false});
 s.line(['violin1','oboe'],9,answer,.45,{shift:[12,0]});
 s.line('glock',9,answer,.13,{shift:12});
 s.line('bassoon',9,counter,.2);
 s.line('marimba',9,'r:.5 F4:.5 A4:.5 C5:.5 r:.5 A4:.5 C5:.5 F5:.5|r:.5 E4:.5 G4:.5 C5:.5 r:.5 G4:.5 C5:.5 E5:.5|r:.5 F4:.5 A4:.5 D5:.5 r:.5 A4:.5 C5:.5 F5:.5|r:.5 G4:.5 Bb4:.5 D5:.5 r:.5 Bb4:.5 D5:.5 F5:.5|r:.5 F4:.5 A4:.5 D5:.5 r:.5 A4:.5 D5:.5 F5:.5|r:.5 E4:.5 G4:.5 C5:.5 r:.5 G4:.5 A4:.5 E5:.5|r:.5 F4:.5 G4:.5 D5:.5 r:.5 Bb4:.5 D5:.5 F5:.5|r:.5 E4:.5 G4:.5 D5:.5 r:.5 Bb4:.5 C5:.5 E5:.5',.2);
 // 17–24: warm middle; oboe asks, clarinet answers, horn holds the light.
 strings(s,17,B,.29);ripple(17,B,.26);
 s.line('oboe',17,middle,.4);
 s.line('clarinet',17,'r:4|r:3 E4:.5 G4:.5|A4:2 G4:2|r:1 F4:.5 A4:.5 C5:1 A4:1|Bb4:3 r:1|G4:2 E4:2|B4:2 D5:2|C5:2 Bb4:2',.26);
 s.line('horn',17,'D4:4|C4:4|C4:4|F4:4|D4:4|C#4:4|B3:4|C4:2 D4:2',.2);
 sparkle(17,B,.1);
 s.line('violin1',21,'G5:4|G5:4|F5:2 A5:2|G5:4',.2);
 s.play('percussion',CYMBAL_ROLL,24,1,3,.16);
 // 25–32: everyone, then the garden thins so the loop can begin again.
 bounce(25,'Fmaj7 C/E Dm7 Gm7 Bbmaj7 Am7',1.02,true);bounce(31,'Gm7 C9',.8,false);strings(s,25,A,.19,{low:false,top:false});ripple(25,A,.25);
 s.line('violin1',25,answer.split('|').slice(0,6).join('|'),.48,{shift:12});
 s.line('flute',25,answer.split('|').slice(0,6).join('|')+'|r:.5 Bb4:1 A4:1 F4:1.5|G4:2 E4:2',.38,{shift:12});
 s.line('oboe',25,answer.split('|').slice(0,6).join('|'),.24);
 s.line('piccolo',25,'r:4|r:2 E5:.5 G5:.5 C6:1|r:4|r:2 D5:.5 G5:.5 Bb5:1|r:4|r:2 E5:.5 A5:.5 C6:1',.2,{shift:12});
 s.line(['cello','horn'],25,counter.split('|').slice(0,6).join('|'),.34);
 s.line('clarinet',25,'C4:2 E4:2|E4:2 G4:2|F4:4|D4:2 F4:2|F4:2 A4:2|G4:4|F4:4|E4:4',.17);
 sparkle(25,A,.15);
 for(const [from,to] of [[9,16],[25,30]])for(let bar=from;bar<=to;bar++){
  s.play('percussion',TAMB_SOFT,bar,1,.4,.12);s.play('percussion',TAMB_SOFT,bar,3,.4,.14);
  if(bar%2)s.play('percussion',TRIANGLE,bar,0,2,.12);
 }
 return s;
}

function harbor(){
 // Beats are eighth notes in six; the harp keeps the tide moving.
 const s=score(6,44,{seed:408,sway:.016,settle:[12,24,32,44]});
 const A='Dm C Bb Am7 Dm7 Gm7 Bb A Dm C Gm7 Dm',A7='Dm C Bb Am7 Dm7 Gm7 Bb A Dm C Gm7 A7',B='Bb C Dm Am7 Bb Gm7 A7sus A7';
 const song='A3:4 F3:2|E3:3 G3:3|Bb3:6|A3:3 E3:3|C4:4 D4:2|Bb3:4 G3:2|r:1 F4:5|E4:3 C#4:3|A3:3 F3:3|G3:6|F3:3 G3:3|D3:6';
 const reply='A4:3 D5:2 F5:1|E5:2 G4:4|Bb4:3 D5:3|C5:2 A4:4|r:1 F5:2 E5:1 D5:2|Bb4:3 D5:3|F5:4 D5:2|E5:3 C#5:3|D5:3 A4:3|G4:3 C5:3|Bb4:3 G4:3|A4:6';
 const tide=(bar,chords,velocity,wide)=>s.each(bar,chords,(chord,at,i)=>{
  const t=chord.tones,low=s.near(chord.bass,38),up=[low];
  for(const pc of [t[2],t[0],t[1],t[2],t[0]])up.push(s.near(pc,up.at(-1)+1));
  const shape=wide?[0,1,2,3,4,3]:[0,1,2,3,2,1];
  shape.forEach((k,j)=>s.play('harp',up[k],at,j,2.6,velocity*(j===0?1:j===3?.85:.68)));
 });
 // 1–12: cellos sing alone over the harp.
 tide(1,A,.26,false);s.line('cello',1,song,.48);
 s.each(1,A,(chord,at)=>s.play('bass',s.near(chord.bass,29),at,0,6.1,.26));
 strings(s,5,'Dm7 Gm7 Bb A Dm C Gm7 Dm',.15,{low:false,top:false});
 // 13–24: oboe and clarinet answer from the quay.
 tide(13,A7,.27,true);strings(s,13,A7,.21,{top:false});
 s.line('oboe',13,reply,.38);
 s.line('clarinet',13,'F4:6|E4:6|D4:3 F4:3|E4:6|F4:6|D4:3 G4:3|F4:6|G4:6|F4:6|E4:3 G4:3|D4:6|E4:3 G4:3',.21);
 s.line('flute',19,'r:2 D5:1 F5:1 Bb5:2|A5:6|r:2 F5:1 A5:1 D6:2|C6:3 G5:3|Bb5:3 D5:3|C#5:6',.21);
 // 25–32: the swell. Horns lead, the strings shiver, the drum rolls in under them.
 tide(25,B,.3,true);strings(s,25,B,.3,{tremolo:true});
 s.line('horn',25,'D4:3 F4:3|G4:4 E4:2|A4:6|E4:3 C4:3|D4:3 Bb3:3|Bb3:2 D4:2 G4:2|A4:4 G4:2|E4:3 C#4:3',.42);
 s.line('bassoon',25,'Bb2:6|C3:6|D3:6|A2:6|Bb2:6|G2:6|A2:6|A2:3 C#3:3',.26);
 s.line('flute',27,'r:3 D5:1 F5:1 A5:1|G5:6|r:3 D5:1 F5:1 A5:1|Bb5:6|A5:3 G5:3|E5:6',.25);
 for(const bar of [25,27,29,31])s.play('timpani',s.near([10,2,10,9][(bar-25)/2],38),bar,0,3,.26);
 s.play('timpani',45,32,3,2,.24);s.play('timpani',45,32,4.5,2,.3);
 s.play('percussion',CYMBAL_ROLL,32,1.5,4,.2);
 // 33–44: both songs together, then only the tide remains.
 tide(33,A,.32,true);strings(s,33,A,.24,{top:false});
 const last=reply.split('|').slice(0,11).join('|')+'|D5:6';
 s.line('violin1',33,last,.44);s.line('violin2',33,last,.22,{shift:-12,pan:-.1});
 s.line(['cello','horn'],33,song,.4);
 s.line('flute',33,last.split('|').slice(0,8).join('|'),.24,{shift:12});
 s.line('oboe',41,'F4:6|E4:6|D4:6|F4:6',.17);
 for(const bar of [33,37])s.play('timpani',38,bar,0,3,.24);
 for(const bar of [34,38,42])s.play('glock',s.near(7,84),bar,3,2,.09);
 return s;
}

function snowfield(){
 const s=score(3,36,{seed:5701,sway:.014,settle:[16,24,36]});
 const A='Em9 Cmaj7 G Am7 Em7 Cmaj7 G D',B='Cmaj7 D Bm7 Em7 Am7 D7 Gmaj7 B7',end='Em9 Cmaj7 Am7 B7sus';
 const theme='r:.5 B4:1 F#4:1.5|r:1 D5:2|B4:1.5 G4:1.5|r:1 E4:2|r:1 E5:2|D5:1.5 B4:1.5|r:.5 G4:2.5|A4:3';
 const dance='r:.5 B4:.5 E5:1 F#5:1|D5:2 E5:1|B4:1 D5:1 G4:1|E4:1 G4:1 C5:1|B4:1 E5:1 G5:1|F#5:1 D5:1 B4:1|B4:1 A4:1 G4:1|A4:2 D5:1';
 const snow=(bar,chords,velocity)=>s.each(bar,chords,(chord,at)=>{
  const t=chord.tones,n=t.length,first=s.near(t[2],67);
  const falling=[s.near(t[1],79),s.near(t[0],74),first,s.near(t[(n>3)?3:0],69),first,s.near(t[1],62)];
  falling.forEach((note,k)=>s.play('harp',note,at,k*.5,1.6,velocity*(k===0?1:.7)));
 });
 const waltz=(bar,chords,level)=>s.each(bar,chords,(chord,at)=>{
  const [a,b,c]=s.voicing(chord);
  s.play('bassPizz',s.near(chord.bass,29),at,0,1.4,.52*level);s.play('celloPizz',s.near(chord.bass,41),at,0,1.2,.38*level);
  for(const beat of [1,2]){const v=level*(beat===1?.3:.24);
   s.play('violaPizz',a,at,beat,.6,v);s.play('violinPizz',b,at,beat,.6,v*.9);s.play('violinPizz',c,at,beat,.6,v*.8,{pan:.1});}
 });
 const flakes=(bar,chords,velocity)=>s.each(bar,chords,(chord,at,i)=>{
  const t=chord.tones;
  s.play('glock',s.near(t[1],88),at,i%2?1.5:0,1.5,velocity);
  s.play('glock',s.near(t[2],84),at,i%2?2:.5,1.5,velocity*.75);
  if(i%4===3)s.play('glock',s.near(t[0],90),at,2.5,1.5,velocity*.7);
 });
 // 1–8: falling harp and bells, clarinet alone with a name it half remembers.
 snow(1,A,.28);flakes(1,A,.17);s.line('clarinet',1,theme,.4);
 s.line('piano',1,theme,.17,{shift:12});
 strings(s,1,A,.17,{top:false});
 // 9–16: footsteps; the tune begins to dance.
 waltz(9,A,.95);snow(9,A,.24);strings(s,9,A,.16,{low:false,top:false});
 s.line(['flute','clarinet'],9,dance,.4,{shift:[12,0]});s.line('glock',9,dance,.1,{shift:12});
 s.line('bassoon',9,'E3:3|G3:3|D3:3|C3:3|E3:3|E3:3|D3:3|F#3:3',.2);
 // 17–24: horn and cellos warm the middle, high woodwinds reply.
 strings(s,17,B,.29);snow(17,B,.22);
 s.line(['cello','horn'],17,'E4:2 G4:1|F#4:2 A4:1|D4:2 F#4:1|G4:3|C5:2 B4:1|A4:2 F#4:1|B4:3|A4:1 F#4:1 D#4:1',.42);
 s.line('flute',17,'r:3|r:3|r:3|r:1 B5:.5 G5:.5 E5:1|r:3|r:1 D5:.5 F#5:.5 A5:1|r:1 D6:.5 B5:.5 G5:1|F#5:3',.26);
 s.line('oboe',21,'E4:3|F#4:3|G4:2 D4:1|D#4:3',.18);
 s.play('percussion',CYMBAL_ROLL,24,0,3,.17);s.play('timpani',47,24,1,2,.16);s.play('timpani',47,24,2,2,.22);
 // 25–32: full snowfall.
 waltz(25,A,1.05);snow(25,A,.27);strings(s,25,A,.21,{low:false,top:false});flakes(25,A,.13);
 s.line(['violin1','flute'],25,dance,.46,{shift:[12,12]});s.line('violin2',25,dance,.26,{pan:-.1});
 s.line('horn',25,'B3:3|E4:3|D4:3|C4:3|B3:3|E4:2 D4:1|D4:3|A3:2 F#3:1',.26);
 s.line('cello',25,'E3:2 F#3:1|G3:2 E3:1|D3:2 G3:1|A3:3|G3:2 E3:1|C3:2 E3:1|D3:3|F#3:3',.33);
 // 33–36: tracks filling in.
 snow(33,end,.28);strings(s,33,end,.2,{top:false});flakes(33,end,.13);
 s.line('oboe',33,'G4:3|E4:3|C5:1.5 B4:1.5|B4:3',.28);
 for(let bar=9;bar<=32;bar++)if(bar<17||bar>24){
  s.play('percussion',SLEIGH_SOFT,bar,0,.6,.13);if(bar>24)s.play('percussion',SLEIGH_SOFT,bar,2,.5,.08);
 }
 return s;
}

function orbit(){
 const s=score(4,20,{seed:9900,sway:.02,settle:[12,20]});
 const A='Cm9 Cm7 Abmaj7 Gm7 Cm9 Dbmaj7 Fm9 Cm9 Abmaj7 Bb Gm7 Cm',B='Abmaj7 Bb Cm Eb/G Fm7 Abmaj7 G7sus G7';
 // Low strings are the ground; voices reach across it one at a time.
 strings(s,1,A,.23,{top:false,bass:1.15});
 s.line('piano',1,'r:1 G4:3|r:1 Bb4:3|r:4|r:.5 F4:2 D4:1.5|r:1 G4:1.5 Eb4:1.5|r:1 Ab4:3|r:4|r:1 D4:1 Eb4:2|r:.5 Bb4:1.5 C5:2|r:1 F4:1 D5:2|D5:2 Bb4:2|C5:4',.36);
 s.line('piano',1,'C3:4|C3:4|Ab2:4|G2:4|C3:4|Db3:4|F2:4|C3:4|Ab2:4|Bb2:4|G2:4|C3:4',.2);
 s.line('soloViolin',3,'r:1 C5:1 Eb5:2|D5:4',.3);
 s.line('soloViolin',7,'C5:2 Bb4:1 Ab4:1|G4:4',.33);
 s.line('clarinet',5,'r:2 Eb4:2|F4:4|r:4|r:2 G3:2|C4:4|D4:4|D4:4|Eb4:4',.2);
 s.line('horn',9,'Eb3:4|F3:4|G3:4|G3:4',.24);
 s.line('flute',9,'r:3 G5:1|F5:4|r:2 D5:1 F5:1|Eb5:4',.2);
 const stars=(bar,chords,velocity)=>s.each(bar,chords,(chord,at,i)=>{
  const t=chord.tones;
  [0,.75,1.5,2.25,3].forEach((beat,k)=>s.play('harp',s.near(t[(k*2+i)%t.length],60+k*4),at,beat,2.6,velocity*(k?.7:1)));
  if(i%2)s.play('glock',s.near(t[2],84),at,3.25,2.5,velocity*.34);
 });
 stars(5,'Cm9 Dbmaj7 Fm9 Cm9 Abmaj7 Bb Gm7 Cm',.25);
 // 13–20: the answer arrives from every side of the stage.
 strings(s,13,B,.34,{top:false,bass:1.1});stars(13,B,.3);
 s.line('violin1',13,'C5:2 Eb5:2|F5:3 D5:1|Eb5:2 G5:2|Bb5:2 G5:2|Ab5:3 G5:1|Eb5:2 C5:2|D5:2 C5:2|B4:4',.6);
 s.line('flute',15,'Eb5:2 G5:2|Bb5:2 G5:2|Ab5:3 G5:1|Eb5:4',.28,{shift:12});
 s.line('oboe',13,'Eb4:4|D5:4|C5:4|Eb5:4|C5:4|Eb4:4|G4:4|F4:4',.22);
 s.line('horn',13,'Ab3:4|Bb3:2 D4:2|C4:2 Eb4:2|Eb4:4|C4:4|C4:2 Ab3:2|G3:4|G3:2 F3:2',.38);
 s.line('bassoon',13,'Ab2:4|Bb2:4|C3:4|G2:4|F2:4|Ab2:4|G2:4|G2:4',.27);
 s.line('cello',13,'Eb3:2 C4:2|D4:4|G3:2 C4:2|Bb3:4|Ab3:2 F3:2|Eb3:4|D3:4|D3:4',.24);
 s.play('percussion',CYMBAL_ROLL,14,1,4,.12);s.play('percussion',CYMBAL,15,0,4,.08);
 for(const [bar,midi,v] of [[13,44,.24],[15,48,.32],[17,41,.28],[19,43,.2]])s.play('timpani',midi,bar,0,4,v);
 return s;
}

const pieces={yuon:garden,swaehae:harbor,mumyeong:snowfield,hwanseong:orbit};
if(planet&&!Object.hasOwn(pieces,planet))throw Error('Unknown music planet: '+planet);

function convert(args,input){
 const result=spawnSync(ffmpeg,args,{input,maxBuffer:256*1024*1024,windowsHide:true});
 if(result.error)throw result.error;
 if(result.status!==0)throw Error(result.stderr.toString());
 return result.stdout;
}

function load(file,{pluck,ceiling}){
 const raw=convert(['-v','error','-i',file,'-af','highpass=f=32'+(ceiling?',lowpass=f='+ceiling:''),'-ac','2','-ar',String(rate),'-f','f32le','pipe:1']);
 const all=new Float32Array(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length)),length=all.length/2;
 let peak=0;
 for(const v of all)peak=Math.max(peak,Math.abs(v));
 let onset=0;
 while(onset<length&&Math.max(Math.abs(all[onset*2]),Math.abs(all[onset*2+1]))<peak*(pluck?.06:.09))onset++;
 onset=Math.max(0,onset-Math.round(rate*(pluck?.004:.02)));
 // Match recordings by the loudness a listener would notice, not by their single highest peak.
 const energy=(from,to)=>{let sum=0,n=0;for(let i=from;i<Math.min(to,length);i++){sum+=all[i*2]**2+all[i*2+1]**2;n+=2;}return Math.sqrt(sum/Math.max(1,n));};
 let level=0;
 if(pluck)for(let k=0;k<8;k++)level=Math.max(level,energy(onset+k*960,onset+k*960+2880));
 else level=energy(onset+rate*.4,onset+rate*2.6);
 return {data:all.subarray(onset*2),length:length-onset,scale:(pluck?.16:.1)/level};
}

const loaded=new Map();
function sampleFor(name,midi,velocity){
 const voice=instruments[name];
 voice.set??=voice.files?voice.files.map(([midi,file])=>({midi,layer:0,file})):fs.readdirSync(path.join(library,voice.dir)).filter(f=>f.endsWith('.wav')&&!voice.skip?.test(f)).flatMap(file=>{
  const m=/_([A-G]#?)(\d)[_.]/.exec(file),layer=voice.layers.findIndex(tag=>file.includes(tag));
  return m&&layer>=0?[{midi:12*(+m[2]+voice.octave)+pitchClass[m[1][0]]+(m[1][1]?1:0),layer,file:path.join(voice.dir,file)}]:[];
 });
 const wanted=(voice.layers?.length??1)>1&&velocity>=.32?1:0;
 let choices=voice.set.filter(x=>x.layer===wanted&&(!voice.exact||x.midi===midi));
 // A softer take close to the note beats a louder one stretched too far.
 if(!voice.exact&&!choices.some(x=>Math.abs(x.midi-midi)<=5))choices=voice.set;
 if(!choices.length)throw Error('No '+name+' recording for '+midi);
 const distance=Math.min(...choices.map(x=>Math.abs(x.midi-midi)));
 const same=choices.filter(x=>Math.abs(x.midi-midi)===distance);
 // Alternate takes so repeated notes never sound stamped.
 voice.turn=(voice.turn??0)+1;
 const pick=same[voice.turn%same.length];
 if(!loaded.has(pick.file))loaded.set(pick.file,load(path.join(library,pick.file),voice));
 return {...pick,...loaded.get(pick.file)};
}

function fft(re,im,inverse){
 const n=re.length;
 for(let i=1,j=0;i<n;i++){let bit=n>>1;for(;j&bit;bit>>=1)j^=bit;j^=bit;if(i<j){let t=re[i];re[i]=re[j];re[j]=t;t=im[i];im[i]=im[j];im[j]=t;}}
 for(let size=2;size<=n;size*=2){
  const half=size/2,step=(inverse?TAU:-TAU)/size,cos=new Float64Array(half),sin=new Float64Array(half);
  for(let k=0;k<half;k++){cos[k]=Math.cos(step*k);sin[k]=Math.sin(step*k);}
  for(let i=0;i<n;i+=size)for(let k=0;k<half;k++){
   const a=i+k,b=a+half,x=re[b]*cos[k]-im[b]*sin[k],y=re[b]*sin[k]+im[b]*cos[k];
   re[b]=re[a]-x;im[b]=im[a]-y;re[a]+=x;im[a]+=y;
  }
 }
 if(inverse)for(let i=0;i<n;i++){re[i]/=n;im[i]/=n;}
}

// A synthetic concert hall: early reflections, then a diffuse tail whose highs fade first.
function hall(channel){
 const length=Math.round(rate*2.7),out=new Float32Array(length),rnd=random(31+channel*977);
 for(const [i,t] of [.019,.027,.034,.047,.059,.073].entries())out[Math.round((t+channel*.0037*(i%2?1:-1))*rate)]+=.5*(1-i*.12)*(i%2?1:-1);
 let low=0,rumble=0;
 for(let i=Math.round(.03*rate);i<length;i++){
  const t=i/rate,build=Math.min(1,(t-.03)/.05),color=.12+.55*Math.exp(-t*2.2);
  low+=color*((rnd()*2-1)-low);rumble+=.02*(low-rumble);
  out[i]+=.09*build*Math.exp(-t*6.9/2.1)*(low-rumble)/Math.sqrt(color/(2-color));
 }
 let energy=0;for(const v of out)energy+=v*v;
 for(let i=0;i<length;i++)out[i]/=Math.sqrt(energy);
 return out;
}

function convolveLoop(signal,response){
 let size=1;while(size<signal.length+response.length)size*=2;
 // Two real signals share one transform: dry in the real part, hall in the imaginary part.
 const re=new Float64Array(size),im=new Float64Array(size);
 re.set(signal);im.set(response);fft(re,im,false);
 const outRe=new Float64Array(size),outIm=new Float64Array(size);
 for(let k=0;k<size;k++){
  const j=(size-k)%size,ar=(re[k]+re[j])/2,ai=(im[k]-im[j])/2,br=(im[k]+im[j])/2,bi=(re[j]-re[k])/2;
  outRe[k]=ar*br-ai*bi;outIm[k]=ar*bi+ai*br;
 }
 fft(outRe,outIm,true);
 const out=new Float32Array(signal.length);
 for(let i=0;i<signal.length+response.length;i++)out[i%signal.length]+=outRe[i];
 return out;
}

const rooms=[hall(0),hall(1)];
function perform(notes,samples){
 const dry=[0,1].map(()=>new Float32Array(samples)),send=[0,1].map(()=>new Float32Array(samples));
 for(const note of notes){
  const voice=instruments[note.voice],sample=sampleFor(note.voice,note.midi,note.velocity);
  const ratio=voice.exact?1:2**((note.midi-sample.midi+(voice.cents??0)/100)/12);
  if(!voice.exact&&note.voice!=='timpani'&&Math.abs(note.midi-sample.midi)>7)throw Error(note.voice+' has no nearby recording for '+note.midi);
  const seconds=note.end-note.start,want=Math.round((seconds+voice.release)*rate);
  const length=Math.min(Math.floor((sample.length-3)/ratio),want);
  if(!voice.pluck&&length<want-.25*rate)console.warn('short',note.voice,note.midi,(length/rate).toFixed(1));
  const start=Math.round((note.start+note.late-(voice.lead??0))*rate),fade=Math.min(length*.7,voice.release*rate),rise=(voice.attack??0)*rate;
  const pan=Math.max(-.85,Math.min(.85,voice.pan+note.pan)),gain=sample.scale*voice.gain*note.velocity;
  // Balance the original stereo recording instead of folding it to a point.
  const toLeft=[Math.sqrt((1-pan)/2)*1.2,Math.sqrt((1-pan)/2)*.35],toRight=[Math.sqrt((1+pan)/2)*.35,Math.sqrt((1+pan)/2)*1.2];
  const wet=voice.hall,near=Math.sqrt(1-wet*.6);
  for(let i=0;i<length;i++){
   const at=i*ratio,k=Math.floor(at),f=at-k;
   const p=k>0?k-1:0,d=sample.data;
   const cubic=c=>{const a=d[p*2+c],b=d[k*2+c],e=d[k*2+2+c],g=d[k*2+4+c],m=e-a;return b+.5*f*(m+f*(2*a-5*b+4*e-g+f*(3*(b-e)+g-a)));};
   const l=cubic(0),r=cubic(1);
   const progress=Math.min(1,i/(seconds*rate));
   const shape=voice.pluck?1:(rise?Math.min(1,.12+i/rise):1)*(1-note.swell+note.swell*Math.sin(Math.PI*Math.min(1,progress*.9+.1)));
   const tail=i>length-fade?.5-.5*Math.cos(Math.PI*(length-i)/fade):1;
   const g=gain*shape*tail,left=(l*toLeft[0]+r*toLeft[1])*g,right=(l*toRight[0]+r*toRight[1])*g;
   const index=((start+i)%samples+samples)%samples;
   dry[0][index]+=left*near;dry[1][index]+=right*near;send[0][index]+=left*wet;send[1][index]+=right*wet;
  }
 }
 return {dry,send};
}

function mix({dry,send},samples){
 const wet=send.map((signal,c)=>convolveLoop(signal,rooms[c]));
 const out=new Float32Array(samples*2);
 for(let i=0;i<samples;i++)for(let c=0;c<2;c++)out[i*2+c]=dry[c][i]+1.15*wet[c][i];
 return out;
}

function loudness(master){
 const log=spawnSync(ffmpeg,['-nostats','-f','f32le','-ar',String(rate),'-ac','2','-i','pipe:0','-af','ebur128','-f','null','-'],{input:Buffer.from(master.buffer),maxBuffer:64*1024*1024}).stderr.toString();
 return Number(/I:\s+(-?[\d.]+) LUFS\s+Threshold/.exec(log.slice(log.lastIndexOf('Summary')))[1]);
}

const output=new URL('./dist/audio/music/',import.meta.url),target=-20.2;
fs.mkdirSync(output,{recursive:true});
for(const [name,compose] of Object.entries(pieces)){
 if(planet&&name!==planet)continue;
 const seconds=MUSIC_LOOP_SECONDS[name],samples=Math.round(seconds*rate),notes=compose().finish(seconds);
 const master=mix(perform(notes,samples),samples),gain=10**((target-loudness(master))/20);
 let peak=0;
 // Only the rare tallest peaks touch the soft ceiling.
 for(let i=0;i<master.length;i++){
  let v=master[i]*gain;const size=Math.abs(v);
  if(size>.5)v=Math.sign(v)*(.5+.2*Math.tanh((size-.5)/.2));
  master[i]=v;peak=Math.max(peak,Math.abs(v));
 }
 if(stemFolder){
  fs.mkdirSync(stemFolder,{recursive:true});
  for(const voice of new Set(notes.map(n=>n.voice))){
   const stem=mix(perform(notes.filter(n=>n.voice===voice),samples),samples);
   for(let i=0;i<stem.length;i++)stem[i]*=gain;
   fs.writeFileSync(path.join(stemFolder,name+'-'+voice+'.f32'),Buffer.from(stem.buffer));
  }
 }
 // Give Opus real musical context on both sides of the playback loop.
 const body=Buffer.from(master.buffer),pad=Math.round(rate*MUSIC_LOOP_PADDING)*8;
 const encoded=convert(['-v','error','-f','f32le','-ar',String(rate),'-ac','2','-i','pipe:0','-c:a','libopus','-b:a','96k','-f','ogg','pipe:1'],
  Buffer.concat([body.subarray(-pad),body,body.subarray(0,pad)]));
 fs.writeFileSync(new URL(name+'.ogg',output),encoded);
 console.log(name,seconds+'s',notes.length+' notes',new Set(notes.map(n=>n.voice)).size+' voices',encoded.length+'B','peak='+peak.toFixed(3));
}
