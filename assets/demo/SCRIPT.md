# SKILLmama demo

A 30-second edit of the existing 35-second Antigravity recording,
`../skillmama-antigravity-demo.gif`. All app actions and results come from
that recording. Crops enlarge the active conversation and exclude the baked-in
yellow watermark. A green-and-white caption band and ending provide context.
The recording is historical; its scores and security verdicts are examples.

| Output time | Source time | Caption / treatment |
| --- | --- | --- |
| 0–2.5s | 0.2–2.7s | Start with the skill. Focus on the picker. |
| 2.5–5.5s | 3–6s | Tell it what you need. Focus on the request. |
| 5.5–7s | Frame at 7s | Set your constraints. Hold the real question. |
| 7–8.5s | 9–10.5s | Show the reply, `none`. |
| 8.5–11.5s | 14–17s | Search the ecosystem. Keep three seconds of searches. |
| 11.5–15.5s | Frame at 29s | See how the candidates compare. Hold the real table for four seconds. |
| 15.5–20s | 30–34.5s | Trade-offs, sources and install commands. Show the recommendations. |
| 20–24s | New agent card | Install for your agent, then select the skill and ask a question. |
| 24–30s | New CLI card | Show `npm install -g skillmama`, then `skillmama scan .`; distinguish CLI checks from agent recommendations. |

Kept moving segments play at their original speed. The question and table are
explicit freeze frames, not recreated or altered results. The output is silent,
as was the original GIF.

## Rebuild

Requires FFmpeg, Node and HyperFrames 0.10.10. From the repository root:

```sh
ffmpeg -y -i assets/skillmama-antigravity-demo.gif -vf 'pad=900:586:0:0:color=black' -fps_mode vfr -an -c:v libx264 -crf 12 -pix_fmt yuv420p -movflags +faststart assets/demo/assets/original-derived.mp4
node assets/demo/build.mjs
cd assets/demo
npx hyperframes@0.10.10 check
npx hyperframes@0.10.10 render --quality delivery --fps 30 --output ../skillmama-antigravity-demo.mp4
ffmpeg -y -ss 13 -i ../skillmama-antigravity-demo.mp4 -frames:v 1 ../skillmama-demo-poster.jpg
ffmpeg -y -i ../skillmama-antigravity-demo.mp4 -filter_complex 'fps=10,scale=900:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=256:stats_mode=full[p];[b][p]paletteuse=dither=none:diff_mode=rectangle' -loop 0 ../skillmama-demo.gif
```

`build.mjs` performs the documented cuts, crops and holds.
`index.html` mounts the editable scene in `compositions/demo.html`.
The original GIF remains available as the source; `source.json` records its hash.
