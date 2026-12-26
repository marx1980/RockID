# The stone in the photo (2026-12-26)

Why the app failed on stones people photograph themselves, and what changed. All shares are "right first / right in the first three", in percent. The photos' own collection is always left out of the library.

## What was wrong
1. **The camera sent the whole picture.** The frame on the screen covers about 46% of the picture's width, but everything around it was sent too, so the ground decided the answer.
2. **Most good photos were refused.** Of 4,559 reviewed web photos the quality check refused 41% ("Retake"), nearly all as too small. The refused ones are identified as well as the others: 53 / 79 against 50 / 78.
3. **"No match" came too early.** The limit was set on library photos, which have plain backdrops. Of stones on the ground, framed well, 38% fell below it.

## Test on simulated phone shots
360 uploaded photos with a plain backdrop, 29 types. The stone was cut out, put on photos of ground, sand, wood, brick and other surfaces, and shot as a phone camera with the app's frame would. Method of the live app (image vector, then colour):

| what is sent | right |
|---|---|
| the original photo | 48.3 / 73.9 |
| the whole camera picture (as before) | 10.0 / 29.4 |
| only the frame | 41.9 / 66.1 |

## Finding the stone
The image model gives a vector for each of 16 x 16 patches. Patches unlike those along the edge of the photo are the stone (`stoneMask` in app/model/core.mjs). Only they are averaged, and colours are measured only there. If the stone takes up less than 80% of the view, the model looks a second time at a closer crop. The library's own vectors stay as they are. With the app's own code on the first 120 of those shots:

| photo | before | after |
|---|---|---|
| whole camera picture | 8.3 / 23.3 | 42.5 / 67.5 |
| frame | 41.7 / 62.5 | 46.7 / 68.3 |
| frame, stone far away | 28.3 / 51.7 | 40.8 / 66.7 |
| original photo | 41.7 / 65.8 | 45.8 / 69.2 |

Museum photos hardly change (from 128 px copies): set A 44.4 / 74.6 to 41.8 / 75.1, set B 45.2 / 68.1 before and after, 320 library photos 47.8 / 70.6 to 49.1 / 70.9.

## "No match"
`no_match` is 0.5 now, below the calibrated `ood_similarity` of 0.654. In between the app names its best guess as "Unsure". "Likely" still needs 0.654 and 40%, so wrong answers called "Likely" stay as rare as they were.

| photos called "No match" | limit 0.654 | limit 0.5 |
|---|---|---|
| stones on the ground, framed | 38 | 7 |
| types the app does not know, calibration set | 55 | 20 |
| types the app does not know, test set | 52 | 12 |

The cost is in the last two rows: a stone of a type the app does not know now mostly gets a wrong name marked "Unsure".

## Limits of this test
The shots are cut-outs on pictures of ground, without shadows, motion blur or a phone's own processing. No photo came from a real phone.
