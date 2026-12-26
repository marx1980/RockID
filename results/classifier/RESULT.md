# A trained classifier beside the photo match (2026-12-26)

Marko allowed training on all photos of the library, for the classifier of this app only. All shares are "right first / right in the first three", in percent. Every photo is judged by a photo match and a classifier that never saw a photo of its collection (photographer, museum or uploaded set).

## What it is
- Logistic regression on the image vectors the app has anyway: 29 types and one class "other". 124 KB in `app/model/classifier.json`, no photos in it. Training takes 5 seconds (`services/model/classifier.py`).
- "Other" is learned from 6,368 reviewed photos of 158 types the app does not name (`data_manifests/private/others.*`, vectors only). Kinds of a live type, such as flint for chert, are left out of it.
- Order in the app: photo match, blended with the classifier (weight 0.7), then the colours of the stone.

## Effect
"Before" is the app with the stone finding (PR 139). "Likely" is the share of photos the app is sure about, and how many of those are right.

| photos the model has not seen | photos | before | Likely | now | Likely |
|---|---|---|---|---|---|
| museum photos | 2,960 | 48.0 / 75.0 | 24, right 76 | **56.7 / 82.4** | 35, right 81 |
| web photos of a collection that was left out | 2,943 | 49.9 / 77.0 | 24, right 71 | **61.4 / 86.4** | 33, right 89 |
| stones on the ground, framed (simulated) | 360 | 47.5 / 71.9 | 13, right 80 | **53.6 / 80.6** | 23, right 86 |
| the same, stone far away | 360 | 45.0 / 70.6 | | 49.2 / 78.3 | |
| set A | 189 | 50.3 / 76.7 | 11, right 76 | 59.3 / 83.1 | 24, right 87 |
| set B | 135 | 47.4 / 70.4 | | 55.6 / 79.3 | 32, right 86 |
| set D, live types | 55 | 29.1 / 50.9 | | 40.0 / 65.5 | |
| polished hold-out | 252 | 71.0 / 98.4 | 87, right 78 | 73.8 / 97.6 | 75, right 85 |

Set A, B and polished are the shipped model (`results/baseline_v13.json`, `forms_v13.json`); before = v12.

## Rocks the app does not know
| photos of other types | "No match" before | now | wrongly "Likely" before | now |
|---|---|---|---|---|
| library | 1 | 28 | 5 | 4 |
| web | 0 | 23 | 4 | 4 |
| unknown-stone set, calibration (56) | 11 | 20 | 12 | 12 |
| unknown-stone set, test (56) | 12 | 25 | 4 | 12 |

- Of photos of types the app does know, 5% of the museum and 6% of the web photos now get "No match", 12% of stones on the ground and 21% of those far away.
- About seven in ten unknown rocks still get a wrong name, nearly always marked "Unsure".
- On the test set wrongly "Likely" went up from 2 to 7 of 56. One of the 7 is pumice, which is live now, so its answer is right. Four are not stones at all (bones, cowries, driftwood twice): "other" has learned only from rocks and minerals. Photos of such things would help.
- Limits: "No match" above 65% "other" or below 0.45 similarity (`MAX_OTHER`, `FLOOR` in `services/model/evaluate.py`), "Likely" from 50%. Shares of 60 to 70% differ by a few points either way.

## With the field tests
One or two tests with one answer in ten wrong: 70 to 76% right first; "Likely" for 53 to 66% of photos, right in 9 of 10 (`results/FIELD_TESTS.md`, simulated answers).

## What was tried
- Trained on the 621 CC0 and public domain photos only: worse than the photo match (museum 39 / 65). With the uploaded photos added: about equal. The gain needs the CC BY and CC BY-SA photos.
- Weakest types, right first: hematite 13, calcite 36, quartzite 37, K-feldspar 40, slate 45.

## Limits of this test
The blend, the limits and the strength of the training were chosen on the museum and web photos, so those gains are a little flattering; neighbouring settings score about the same. Stones on the ground are cut-outs on pictures of ground. No photo came from a real phone.
