# Context correction review

The first 42-second cut was too aggressive. It showed a question, a constraint,
a table and one recommendation, while omitting the project scan, the reason
Node versions change the winner, the alternatives and the next-step caveats.
Several 830-pixel source crops also cut paragraph edges. The prior visual
checks caught layout defects but did not adequately check semantic completeness.

## What changed

- Replaced it with a 116-second edit, not the same short cut with longer holds.
- Increased source crop height from 830 to 1260 pixels, reduced to 1536 × 1138.
  The canvas is now 1920 × 1440. Source pixels are never enlarged.
- Restored the full sequence: project scan, exact constraints, research and
  recorded security evidence, five-candidate table, Node-version decision,
  all three recommended options, rejected candidates, MCP/companion-skill
  explanations, integration steps and ETag/OSV qualifications.
- Overlapping shots connect the results. A block cut at one edge appears
  completely in its dedicated shot. The Node-version choice is shown for 10s,
  as are the first recommendation and final next steps.
- Added a README link to the uncut MOV. No claim that the edited video contains
  every original frame. Exact source times and held frames are in shots.json.

## Verification

Inspected the source at 2, 10, 25, 40, 145, 165, 170, 175, 180, 185, 190,
195, 200, 205, 225 and 239 seconds. The 239-second source contains a system
search overlay and is not used in the edit. Inspected every revised scene at
7, 14, 22, 29, 35, 42, 51, 61, 70, 78, 86, 96, 104 and 112 seconds.
Native-size checks include the complete Node-version reasoning and all three
integration warnings in the next-steps screen.

HyperFrames 0.10.10: no lint errors, runtime errors, layout errors or contrast
errors. All 23 sampled contrast checks passed. Authored reading text is at least
38 px, with 64 px scene headings. The intermediate footage contains exactly
2,880 frames / 96.000 seconds at 30 fps.

## Intentional warnings and limits

Silent source stays silent, as in the established README demo. Reading holds
are explicit. Nested media starts at composition-local 4 seconds; the host
starts at zero. Track-density and local-time ambiguity warnings are understood.
Dense technical output remains best read in the full-size MP4 or uncut source.
The recording's package versions, scores and security findings are historical
run results; they are not newly researched advice.

## Export verification

Inspected decoded MP4 frames at 51s (complete Node-version choice) and 96s (complete next steps and qualifications). FFprobe verified H.264, 1920 × 1440, 3,480 frames and 116.000 seconds. The README GIF is 1280 × 960, 1,160 frames and 116.000 seconds. README links to the expanded MP4, GIF and original uncut MOV all resolve locally.
