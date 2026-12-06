// Short walkthrough: moving shots from recording 2 (never sped up), plus one tall
// still of the results page for the camera to scroll and zoom over.
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
const here=path.dirname(fileURLToPath(import.meta.url));
const source=path.join(here,'../demo/assets/claude-code-recording-2.mov');
const shots=JSON.parse(fs.readFileSync(path.join(here,'shots.json'),'utf8'));
const W=1592,H=1180,X=400,CW=1700;
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'skillmama-short-'));
function run(args){const r=spawnSync('ffmpeg',['-v','error','-y',...args],{stdio:'inherit'});if(r.status!==0)throw Error(`ffmpeg exited ${r.status}`);}
try{
 shots.moving.forEach((s,i)=>{
  const c=s.cursorPatch;
  const pre=c?`split[m][p];[p]crop=${c.w}:${c.h}:${c.fromX}:${c.y}[q];[m][q]overlay=${c.x}:${c.y},`:'';
  const vf=`${pre}crop=${CW}:1260:${X}:${s.y},scale=${W}:${H}:flags=lanczos,setsar=1,fps=30,trim=duration=${s.duration},setpts=PTS-STARTPTS,format=yuv420p`;
  run(['-ss',String(s.time),'-t',String(s.duration),'-i',source,'-filter_complex',vf,'-frames:v',String(s.duration*30),'-an','-c:v','libx264','-preset','fast','-crf','12','-video_track_timescale','30000',path.join(temp,`${i}.mp4`)]);
 });
 const list=path.join(temp,'segments.txt');fs.writeFileSync(list,shots.moving.map((_,i)=>`file '${path.join(temp,`${i}.mp4`)}'`).join('\n'));
 run(['-f','concat','-safe','0','-i',list,'-c','copy','-movflags','+faststart',path.join(here,'assets/recording.mp4')]);
 // The tall page, with the mouse cursor covered by the same page area from a frame
 // where the page had scrolled and the cursor was elsewhere.
 const p=shots.page,[a0,a1]=p.top.rows,[b0,b1]=p.bottom.rows;
 const inputs=['-ss',String(p.top.time),'-i',source,'-ss',String(p.bottom.time),'-i',source];
 let g=`[0:v]trim=end_frame=1,setpts=0,crop=${CW}:${a1-a0}:${X}:${a0}[a];[1:v]trim=end_frame=1,setpts=0,crop=${CW}:${b1-b0}:${X}:${b0}[b]`;
 const cur={a:'a',b:'b'};
 (p.cursorPatches||[]).forEach((c,i)=>{
  inputs.push('-ss',String(c.fromTime),'-i',source);
  const n=2+i, part=c.part==='top'?'a':'b', off=c.part==='top'?a0:b0, out=`${part}${i}`;
  g+=`;[${n}:v]trim=end_frame=1,setpts=0,crop=${c.w}:${c.h}:${c.x}:${c.fromY}[p${i}];[${cur[part]}][p${i}]overlay=${c.x-X}:${c.y-off}[${out}]`;
  cur[part]=out;
 });
 g+=`;[${cur.a}][${cur.b}]vstack,scale=${W}:-1:flags=lanczos`;
 run([...inputs,'-filter_complex',g,'-frames:v','1',path.join(here,'assets/page.png')]);
}finally{fs.rmSync(temp,{recursive:true,force:true});}
console.log('moving',shots.moving.reduce((a,s)=>a+s.duration,0),'s');
