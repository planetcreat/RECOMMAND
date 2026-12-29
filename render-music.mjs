import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {MUSIC_LOOP_PADDING,MUSIC_LOOP_SECONDS} from './dist/music.js';

// The main theme only. The four planet scores are rendered by render-orchestra.mjs.
const [sampleDirectory,ffmpeg='ffmpeg']=process.argv.slice(2);
if(!sampleDirectory)throw Error('Usage: node render-music.mjs <VSCO sample directory> [ffmpeg]');
const rate=32000;
const instruments={
 piano:{notes:[[57,'piano-low'],[69,'piano-high']],pan:-.28,attack:.012,release:.55},
 harp:{notes:[[48,'harp-low'],[62,'harp-high']],pan:.4,attack:.008,release:.43},
 cello:{notes:[[38,'cello-low'],[48,'cello-mid'],[55,'cello-high']],pan:-.18,attack:.27,release:.7},
 flute:{notes:[[69,'flute-mid'],[76,'flute-high']],pan:.24,attack:.095,release:.32},
 glock:{notes:[[84,'glock']],pan:.38,attack:.009,release:1.2},
 snare:{notes:[[60,'theme-snare']],pan:.06,attack:.004,release:.13},
 tambourine:{notes:[[60,'theme-tamb-1'],[61,'theme-tamb-2']],pan:.28,attack:.003,release:.16},
 themeBass:{notes:[[36]],pan:0,attack:.023,release:.21},
 themeChime:{notes:[[72]],pan:.30,attack:.014,release:.33},
 themePad:{notes:[[60]],pan:0,attack:.27,release:.63}
};

// Each bar holds a bass note, a chord voicing, and melody events [beat, note, duration].
const pieces={
 theme:{bpm:120,beats:4,space:.15,bars:[
  // A quiet statement, a fuller answer, a contrasting middle, and a reprise.
  [48,[55,60,64,69],[[.5,76,.94],[1.5,77,.46],[2,81,1.40],[3.5,79,.47]]],
  [47,[55,59,62,67],[[0,74,1.48],[1.5,76,.56],[2,79,2.10]]],
  [45,[55,60,64,69],[[.75,76,.66],[1.5,72,.5],[2,74,.89],[3,76,.52],[3.5,79,.47]]],
  [43,[55,60,62,65],[[0,77,2.5],[2.75,76,.67],[3.5,74,.43]]],
  [41,[53,57,60,64],[[0,76,1.46],[1.5,77,.54],[2,81,1.43],[3.5,84,.46]]],
  [40,[55,59,64,67],[[0,83,1.25],[1.25,79,.75],[2,76,1.62]]],
  [38,[53,57,60,64],[[.5,77,.75],[1.25,76,.72],[2,74,1.4],[3.5,72,.48]]],
  [43,[55,59,62,65],[[0,71,1.33],[1.5,74,.98],[2.75,77,.54],[3.5,79,.49]]],
  [48,[55,60,64,69],[[0,81,1.17],[1.25,79,.65],[2,76,.87],[3,77,.5],[3.5,81,.48]]],
  [47,[55,59,62,67],[[0,86,1.43],[1.5,83,.5],[2,79,1.92]]],
  [45,[55,60,64,69],[[0,84,1.46],[1.5,83,.5],[2,81,.9],[3,76,.95]]],
  [43,[55,60,64,69],[[0,79,2.66],[2.75,76,.57],[3.5,74,.48]]],
  [41,[53,57,60,64],[[0,72,1.29],[1.5,76,.47],[2,77,1.42],[3.5,81,.48]]],
  [42,[54,57,60,62],[[0,84,1.2],[1.25,81,.7],[2,78,1.94]]],
  [43,[55,60,62,65],[[0,79,2.33],[2.5,77,1.43]]],
  [43,[55,59,62,65],[[0,74,1.4],[1.5,71,.45],[2,74,.95],[3,76,.88]]],
  [45,[57,60,64,67],[[0,76,2.23],[2.25,79,.65],[3,81,.93]]],
  [40,[55,59,62,67],[[0,79,1.46],[1.5,76,.46],[2,74,2.13]]],
  [41,[53,57,60,64],[[.75,72,.68],[1.5,76,.4],[2,77,.9],[3,81,.92]]],
  [36,[55,60,64,67],[[0,79,2.32],[2.5,76,1.21]]],
  [38,[53,57,60,64],[[0,74,1.44],[1.5,76,.5],[2,77,1.38],[3.5,81,.5]]],
  [40,[55,60,64,67],[[0,84,.88],[1,79,.92],[2,76,1.79]]],
  [41,[53,57,62,67],[[0,77,1.46],[1.5,81,.44],[2,86,1.52],[3.5,84,.45]]],
  [43,[55,59,62,65],[[0,83,1.35],[1.5,79,.62],[2.25,74,.7],[3,77,.95]]],
  [48,[55,60,64,69],[[0,76,.45],[.5,77,.46],[1,81,1.33],[2.5,79,1.40]]],
  [47,[55,59,62,67],[[0,74,1.43],[1.5,76,.46],[2,79,1.43],[3.5,83,.48]]],
  [45,[55,60,64,69],[[0,84,1.46],[1.5,81,.46],[2,79,1.16],[3.25,76,.67]]],
  [43,[55,60,64,69],[[0,79,1.93],[2,76,.92],[3,74,.94]]],
  [41,[53,57,60,64],[[0,72,1.46],[1.5,76,.46],[2,77,.84],[3,81,.95]]],
  [40,[55,59,64,67],[[0,79,1.43],[1.5,76,.5],[2,74,.89],[3,71,.94]]],
  [38,[53,57,60,64],[[0,74,1.42],[1.5,76,.48],[2,77,1.46],[3.5,76,.48]]],
  [43,[55,59,62,65],[[0,74,1.33],[1.5,71,.43],[2,74,.94],[3,79,1.56]]]
 ]}
};

function convert(args,input){
 const result=spawnSync(ffmpeg,args,{input,maxBuffer:32*1024*1024,windowsHide:true});
 if(result.error)throw result.error;
 if(result.status!==0)throw Error(result.stderr.toString());
 return result.stdout;
}

function makeThemeTone(voice,midi){
 const note=440*2**((midi-69)/12),data=new Float32Array(rate*5);
 for(let i=0;i<data.length;i++){
  const t=i/rate,phase=t*note*Math.PI*2;
  if(voice==='themeBass')data[i]=.50*Math.sin(phase)+.15*Math.sin(phase*2)+.045*Math.sin(phase*3);
  else if(voice==='themeChime')data[i]=Math.exp(-t*2.7)*(.54*Math.sin(phase)+.16*Math.exp(-t*5)*Math.sin(phase*3+.64*Math.sin(phase*1.99)));
  else data[i]=.33*Math.sin(phase)+.16*Math.sin(phase*2*1.003)+.11*Math.sin(phase*3*.997);
 }
 return data;
}

for(const [voice,instrument] of Object.entries(instruments)){
 instrument.samples=instrument.notes.map(([midi,file])=>{
  if(!file)return {midi,data:makeThemeTone(voice,midi),scale:1};
  const raw=convert(['-v','error','-i',path.join(sampleDirectory,file+'.wav'),'-ac','1','-ar',String(rate),'-f','f32le','pipe:1']);
  const data=new Float32Array(raw.buffer,raw.byteOffset,raw.length/4);
  let peak=0;
  for(const value of data)peak=Math.max(peak,Math.abs(value));
  const onset=Math.max(0,data.findIndex(value=>Math.abs(value)>peak*.022)-Math.round(rate*.018));
  return {midi,data:data.subarray(onset),scale:.65/peak};
 });
}

function arrangement(score){
 const beat=60/score.bpm,events=[];
 let clock=0;
 for(const [bar,[bass,chord,melody]] of score.bars.entries()){
  const localBeat=beat;
  const play=(instrument,midi,at,length,velocity,extraPan=0,breath=null)=>{
   const spread=.965+.045*Math.cos(events.length*2.13);
   events.push({instrument,midi,start:clock+at*localBeat,seconds:length*localBeat,velocity:velocity*spread,extraPan,breath});
  };
  const full=bar>=8&&bar<16||bar>=24&&bar<30;
  const middle=bar>=16&&bar<24;
  const reprise=bar>=24&&bar<30,leadIn=bar===23;
  const nextBass=score.bars[(bar+1)%score.bars.length][0];
  play('piano',bass,0,1.25,.32);
  play('piano',bass+(full?12:0),2,1.12,full?.28:.21);
  play('piano',nextBass,3.5,.53,.20);
  for(const [i,at] of [.5,1,1.75,2.5,3,3.75].entries()){
   if(leadIn&&i>=4)break;
   const tone=chord[[0,2,1,3,2,1][i]];
   play('harp',tone,at,.55,i===2||i===5?.10:.16);
   if(full&&i%3===0)play('piano',tone+12,at+.02,.43,.11);
  }
  if(full){
   play('snare',60,1.014,.24,.095);
   play('snare',60,3.016,.27,.11);
  }
  if(full||bar>=4&&bar<8||bar>=20&&bar<24){
   play('tambourine',60,.5,.18,.072);
   play('tambourine',61,2.5,.19,.087);
   if(bar%2===1)play('tambourine',60,3.5,.15,.055);
  }
  if(reprise){
   play('themeBass',bass-12,0,1.08,.17);
   play('themeBass',bass-12,1.75,.69,.12);
   play('themeBass',nextBass-12,3.48,.56,.12);
   play('themePad',chord[2],.12,3.27,.095,-.53);
   play('themePad',chord[0]+12,.39,3.04,.08,.49);
  }
  if(bar===24||bar===28){
   // A short, answering figure takes the space left by the flute.
   play('themeChime',chord[2]+12,2.62,.24,.17,.12);
   play('themeChime',chord[3]+12,3.04,.27,.19,-.54);
   play('themeChime',chord[0]+24,3.54,.47,.18,.18);
  }
  if(bar%2===0&&bar>0)play('cello',chord[0],.17,3.75,full?.22:.14);
  if(bar%2===1)play('cello',chord[1],2.7,2.25,.13);
  for(const [i,[at,note,length]] of melody.entries()){
   if((bar===24||bar===28)&&at>=2.5)break;
   const emphasis=i===0?.34:length>.9?.28:.23;
   if(middle){
    play('piano',note,at,leadIn?Math.min(length,3.48-at):length,emphasis);
   }else{
    const release=(bar%4===3||bar===29)&&i===melody.length-1;
    const sustained=length>=1.25;
    const phrase=[.87,1,.98,.83][bar%4]+(full?.04:0);
    const weight=(i===0?.29:sustained?.30:.21)*phrase*(release?.86:1);
    const breath={rise:i===0?.095:.055,peak:sustained?.46:.27,tail:release?.35:sustained?.60:.51};
    play('flute',note,at,release?length-.08:length,weight,0,breath);
   }
   if(full&&length>=1.25)play('piano',note-12,at+.045,length,.15);
  }
  if(bar===7||bar===15||bar===23||bar===29)play('glock',chord[3]+12,3,.55,.08);
  clock+=localBeat*score.beats;
 }
 return {events,samples:Math.round(clock*rate)};
}

function fluteAirflow({peak,tail},progress){
 const arch=progress<peak?progress/peak:1-(progress-peak)/(1-peak);
 return tail+(1-tail)*Math.sin(arch*Math.PI/2);
}

function mix(score){
 const {events,samples}=arrangement(score);
 const left=new Float32Array(samples),right=new Float32Array(samples);
 for(const note of events){
  const voice=instruments[note.instrument],sample=voice.samples.reduce((a,b)=>
   Math.abs(a.midi-note.midi)<Math.abs(b.midi-note.midi)?a:b);
  const ratio=2**((note.midi-sample.midi)/12);
  const length=Math.min(Math.floor((sample.data.length-1)/ratio),Math.round((note.seconds+voice.release)*rate));
  const pan=Math.max(-.9,Math.min(.9,voice.pan+note.extraPan));
  const lGain=Math.sqrt((1-pan)/2)*sample.scale*note.velocity,rGain=Math.sqrt((1+pan)/2)*sample.scale*note.velocity;
  const start=Math.round(note.start*rate),fadeIn=voice.attack*rate,fadeOut=Math.min(length*.6,voice.release*rate);
  let filtered=0;
  const fixedColor=note.instrument==='glock'?.41:.72;
  const {breath}=note;
  for(let i=0;i<length;i++){
   const pos=i*ratio,k=Math.floor(pos),fraction=pos-k;
   const value=sample.data[k]*(1-fraction)+sample.data[k+1]*fraction;
   const airflow=breath?fluteAirflow(breath,Math.min(1,i/(rate*note.seconds))):1;
   const attack=breath?Math.sin(Math.min(1,i/(rate*breath.rise))*Math.PI/2):Math.min(1,i/fadeIn);
   // Softer airflow rounds off the same recording's upper harmonics.
   const color=breath?.23+.43*airflow:fixedColor;
   filtered+=color*(value-filtered);
   const release=Math.min(1,(length-i)/fadeOut);
   const envelope=breath?attack*airflow*release:Math.min(attack,release);
   const index=(start+i)%samples;
   left[index]+=filtered*envelope*lGain;
   right[index]+=filtered*envelope*rGain;
  }
 }
 const master=new Float32Array(samples*2),taps=[.043,.071,.102,.147,.219,.307,.419,.587,.751,.964].map(t=>Math.round(t*rate));
 let sum=0,peak=0,leftTail=0,rightTail=0;
 const warmup=128;
 for(let i=-warmup;i<samples;i++){
  let a=0,b=0;
  for(const [j,tap] of taps.entries()){
   const index=(i+samples-tap)%samples,gain=1-j*.07;
   a+=(j%2?left[index]:right[index])*gain;
   b+=(j%2?right[index]:left[index])*gain;
  }
  leftTail+=.16*(a-leftTail);rightTail+=.16*(b-rightTail);
  if(i<0)continue;
  const l=left[i]+leftTail*score.space*.2,r=right[i]+rightTail*score.space*.2;
  master[i*2]=l;master[i*2+1]=r;sum+=l*l+r*r;peak=Math.max(peak,Math.abs(l),Math.abs(r));
 }
 const gain=Math.min(.072/Math.sqrt(sum/master.length),.58/peak);
 for(let i=0;i<master.length;i++)master[i]*=gain;
 return {master,samples,peak:peak*gain,rms:Math.sqrt(sum/master.length)*gain};
}

const output=new URL('./dist/audio/music/',import.meta.url);
fs.mkdirSync(output,{recursive:true});
for(const [name,score] of Object.entries(pieces)){
 const {master,samples,peak,rms}=mix(score);
 const file=new URL(name+'.ogg',output);
 // Give Opus real musical context on both sides of the playback loop.
 if(samples!==Math.round(rate*MUSIC_LOOP_SECONDS[name]))throw Error(name+' loop must be '+samples/rate+' seconds in dist/music.js');
 const body=Buffer.from(master.buffer),padBytes=Math.round(rate*MUSIC_LOOP_PADDING)*2*Float32Array.BYTES_PER_ELEMENT;
 const pcm=Buffer.concat([body.subarray(-padBytes),body,body.subarray(0,padBytes)]);
 const encoded=convert(['-v','error','-f','f32le','-ar',String(rate),'-ac','2','-i','pipe:0',
  '-c:a','libopus','-b:a','96k','-f','ogg','pipe:1'],pcm);
 fs.writeFileSync(file,encoded);
 console.log(name,(samples/rate).toFixed(1)+'s',encoded.length+'B','peak='+peak.toFixed(3),'rms='+rms.toFixed(3));
}
