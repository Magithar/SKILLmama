# Demo review

- Applied the first-time viewer review: 30 seconds instead of 35, tighter framing, three seconds of searching, a four-second comparison-table hold, and a four-second agent install card followed by a six-second npm CLI card.
- The crop enlarges the active conversation by roughly 1.8× and excludes the original yellow watermark. All new branding uses modBOARD’s green-and-white palette: background `#121914`, headings `#f4f3ec`, accents `#aee6be`, secondary text `#d1ded4`.
- The comparison caption now begins on the held comparison table. The constraint question also holds briefly before the recorded reply, so it stays visible.
- Historical footage is labeled “Recorded example”; recommendations include a reminder that scores and security findings can change. No app actions or results were recreated.
- HyperFrames 0.10.10 check passed with no lint, runtime, layout, or contrast findings. Inspected scene snapshots at 1, 4, 7, 10, 13, 17, 22, and 23.75 seconds, then verified the revised constraint question and reply at 6 and 7.5 seconds.
- Kept the silent-film warning deliberately: the original recording is silent, and this README demo needs to work without audio.
- The remaining limit is source sharpness: cropping makes the UI larger but cannot restore detail absent from the original GIF. The captions and held table carry the main explanation.
- SCRIPT.md and build.mjs document every cut, crop and freeze. The original GIF and its hash are preserved.

- Added `npm install -g skillmama` and `skillmama scan .` with the Node.js 20+ requirement. The CLI card explains that ranked recommendations use the agent skill. Inspected snapshots at 13, 22, 26.5, 29.8 and 29.75 seconds; layout, runtime, lint and contrast checks passed.

- Exported the complete MP4 as a looping 900 × 720 GIF at 10 fps, 300 frames, 30 seconds. Used a full-frame 256-color palette to preserve the green accents. Inspected the npm scene in the encoded GIF and embedded the GIF in README.md with a link to the MP4.
