// Reframe and shorten the existing recording; never recreate product actions.
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const here=path.dirname(fileURLToPath(import.meta.url));
const filters=[
  '[0:v]split=7[a][b][c][reply][d][e][f]',
  '[a]trim=start=0.2:end=2.7,setpts=PTS-STARTPTS,crop=500:325:205:55,scale=900:586,fps=30,setsar=1[s0]',
  '[b]trim=start=3:end=6,setpts=PTS-STARTPTS,crop=500:325:205:0,scale=900:586,fps=30,setsar=1[s1]',
  '[c]trim=start=7:end=7.034,setpts=PTS-STARTPTS,crop=500:325:205:40,scale=900:586,fps=30,tpad=stop_mode=clone:stop_duration=1.5,trim=duration=1.5,setsar=1[s2a]',
  '[reply]trim=start=9:end=10.5,setpts=PTS-STARTPTS,crop=500:325:205:40,scale=900:586,fps=30,setsar=1[s2b]',
  '[d]trim=start=14:end=17,setpts=PTS-STARTPTS,crop=500:325:205:25,scale=900:586,fps=30,setsar=1[s3]',
  '[e]trim=start=29:end=29.034,setpts=PTS-STARTPTS,crop=500:325:215:130,scale=900:586,fps=30,tpad=stop_mode=clone:stop_duration=4,trim=duration=4,setsar=1[s4]',
  '[f]trim=start=30:end=34.5,setpts=PTS-STARTPTS,crop=500:325:215:170,scale=900:586,fps=30,setsar=1[s5]',
  '[s0][s1][s2a][s2b][s3][s4][s5]concat=n=7:v=1:a=0[out]'
].join(';');
const result=spawnSync('ffmpeg',['-v','error','-y','-i',path.join(here,'assets/original-derived.mp4'),'-filter_complex',filters,'-map','[out]','-an','-c:v','libx264','-crf','12','-pix_fmt','yuv420p','-movflags','+faststart',path.join(here,'assets/edited-recording.mp4')],{stdio:'inherit'});
if(result.error)throw result.error;
if(result.status!==0)process.exit(result.status??1);
