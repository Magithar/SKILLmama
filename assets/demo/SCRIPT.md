# Context-preserving walkthrough — recording 2

The 42-second cut removed important context. This replacement is 1:56 and
shows every meaningful stage of the decision. It uses recording 2 only.

| Output | Source | Context retained |
| --- | --- | --- |
| 0–4s | Title | Follow one complete decision. |
| 4–10s | 8–14s moving | The original caching question and initial plan. |
| 10–18s | 22–30s moving | Project scan: TypeScript, Node 20, existing fetch hook and API calls. |
| 18–26s | 36–44s moving | The constraint question and exact reply: disk only, ETags. |
| 26–32s | 139–145s moving | Candidate shortlist and security-check progress. |
| 32–38s | 164–170s moving | Recorded checks completed, stack and source tiers. |
| 38–46s | Frame at 170s | Full five-candidate comparison. |
| 46–56s | Frame at 175s | Why the Node version changes the preferred option. |
| 56–66s | Frame at 175s, lower framing | First recommendation with caveats, versioned checks, sources and install. |
| 66–74s | Frame at 180s | Second recommendation: own disk-store implementation. |
| 74–82s | Frame at 185s | Third recommendation: Node-version and private-cache requirements. |
| 82–90s | Frame at 190s | Other candidates, MCP fit and companion-skill caveats. |
| 90–100s | Frame at 195s | Integration steps, GitHub ETag qualification, uncached OSV check, final choice. |
| 100–108s | Instructions | Install the agent skill and invoke it. |
| 108–116s | Instructions | Install the npm CLI; distinguish scans from recommendations. |

Frames after 38 seconds are explicitly held for reading. Results and caveats
are the recording's statements, not fresh package advice. The original MOV
is linked from the README so the complete unedited run is also available.

## Framing

The source is 3024 × 1964. Native crops are now 1700 × 1260, reduced to
1536 × 1138: 52% more source height than the rejected 830-pixel crop.
A 1920 × 1440 canvas preserves these taller blocks without enlarging pixels.
Each important paragraph appears completely in at least one shot. Adjacent
shots retain overlaps so a viewer can connect the table, reasoning and results.
The environment sidebar is excluded, but substantive conversation is retained.

## Rebuild

Requires FFmpeg, Node and HyperFrames 0.10.10. From the repository root:

```sh
node assets/demo/build.mjs
cd assets/demo
npx hyperframes@0.10.10 check
npx hyperframes@0.10.10 render --quality delivery --fps 30 --output ../skillmama-demo.mp4
ffmpeg -y -ss 42 -i ../skillmama-demo.mp4 -frames:v 1 ../skillmama-demo-poster.jpg
ffmpeg -y -i ../skillmama-demo.mp4 -filter_complex 'fps=10,scale=1280:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=256:stats_mode=full[p];[b][p]paletteuse=dither=none:diff_mode=rectangle' -loop 0 ../skillmama-demo.gif
```

`shots.json` is the audit of source times, durations and framing. `build.mjs`
uses exact frame counts and records provenance in `source.json`. Moving ranges
are never sped up; waiting is cut. Held source frames are in `assets/holds/`.
