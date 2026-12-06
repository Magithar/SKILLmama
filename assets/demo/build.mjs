// Source-preserving walkthrough: keep whole meaningful blocks, remove waiting.
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import crypto from 'node:crypto';
const here=path.dirname(fileURLToPath(import.meta.url));
const source=path.join(here,'assets/claude-code-recording-2.mov');
const shots=JSON.parse(fs.readFileSync(path.join(here,'shots.json'),'utf8'));
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'skillmama-context-'));
function run(args){const r=spawnSync('ffmpeg',['-v','error','-y',...args],{stdio:'inherit'});if(r.error)throw r.error;if(r.status!==0)throw Error(`ffmpeg exited ${r.status}`);}
const crop=s=>`crop=1700:1260:400:${s.y},scale=1536:1138:flags=lanczos,setsar=1`;
fs.mkdirSync(path.join(here,'assets/holds'),{recursive:true});
try{
 for(const [i,s] of shots.entries()){
  const out=path.join(temp,`${i}.mp4`);
  let input;
  if(s.moving){input=['-ss',String(s.time),'-t',String(s.duration),'-i',source];}
  else{
   const still=path.join(here,`assets/holds/${s.id}.png`);
   run(['-ss',String(s.time),'-i',source,'-vf',crop(s),'-frames:v','1',still]);
   input=['-loop','1','-framerate','30','-i',still];
  }
  const vf=(s.moving?crop(s)+',':'')+`fps=30,tpad=stop_mode=clone:stop_duration=${s.duration},trim=duration=${s.duration},setpts=PTS-STARTPTS,format=yuv420p`;
  run([...input,'-vf',vf,'-frames:v',String(s.duration*30),'-an','-c:v','libx264','-preset','fast','-crf','10','-video_track_timescale','30000',out]);
 }
 const list=path.join(temp,'segments.txt');fs.writeFileSync(list,shots.map((_,i)=>`file '${path.join(temp,`${i}.mp4`)}'`).join('\n'));
 run(['-f','concat','-safe','0','-i',list,'-c','copy','-movflags','+faststart',path.join(here,'assets/claude-code-edited.mp4')]);
}finally{fs.rmSync(temp,{recursive:true,force:true});}
const duration=shots.reduce((a,s)=>a+s.duration,0)+20;
fs.writeFileSync(path.join(here,'source.json'),JSON.stringify({source:'assets/demo/assets/claude-code-recording-2.mov',sha256:crypto.createHash('sha256').update(fs.readFileSync(source)).digest('hex'),sourceWidth:3024,sourceHeight:1964,sourceDurationSeconds:242.428333,outputWidth:1920,outputHeight:1440,outputDurationSeconds:duration,note:'Only recording 2. 1700×1260 crops reduced to 1536×1138. All meaningful stages preserved; held frames and moving ranges are listed in shots.json.'},null,2)+'\n');
