# A trained classifier beside the photo match (2026-12-26)

Marko allowed training on all photos of the library, for the classifier of this app only. All shares are "right first / right in the first three", in percent. Every photo is judged by a photo match and a classifier that never saw a photo of its collection (photographer, museum or uploaded set).

## What it is
- Logistic regression on the image vectors the app has anyway: 29 types and one class "other". 124 KB in `app/model/classifier.json`, no photos in it. Training takes 25 seconds (`services/model/classifier.py`).
- "Other" is learned from 6,368 reviewed photos of 158 types the app does not name. Kinds of a live type, such as flint for chert, are left out of it.
- Since v14 it also learns from 16,318 further views of the same photos (`data_manifests/private/views.*`, vectors only): the stone alone, as the app cuts it out of a phone photo, and 5,504 stones cut out and put on photos of wood, cloth, soil, sand and concrete with uneven light (`tools/views/`, surfaces of Poly Haven, CC0).
- Order in the app: photo match, blended with the classifier (weight 0.5, was 0.7), a mild preference for common types, then the colours of the stone.
- The preference comes from the column `common` (1 rare to 5 everyday) in `packages/taxonomy/features.csv`. The classes are Claude's judgement, not a survey. One class more counts as 1.4 times the share, where the judged frequency is about 5 times.

## Real phone photos (2026-12-31)
v13 went live on 28 December and named stones on phone photos worse than the app before it. Its test photos had plain backdrops; on a table or on soil the vector of the stone looks different, and v13 had never seen that. Sandstone and granite came out as quartzite.

Three sets from outside, never used for training. "Before" is the app with the stone finding and no classifier.

| photos of live types | photos | before | v13 | v14 | "Likely" in v14 |
|---|---|---|---|---|---|
| phone photos of rough stones | 184 | 36.4 / 55.4 | 25.5 / 47.8 | 33.7 / **59.8** | 5, all right |
| 360 Rocks | 78 | 64.1 / 85.9 | 78.2 / 94.9 | 73.1 / 89.7 | 27, right 24 |
| Chinese rock set | 400 | 41.2 / 69.0 | 42.5 / 70.8 | **49.2 / 76.2** | 34, all right |

- On phone photos v14 is about level with "before" right first (5 photos fewer of 184) and better in the first three. Granite 35 of 66 right first and sandstone 14 of 30; quartz 4 of 34, K-feldspar 1 of 16 and gneiss 1 of 15 stay weak.
- "No match" for phone photos of known types: 1 of 184 (v13: 22). For 418 phone photos of types the app does not know: 29 (v13: 102). The app says "Unsure" for nearly all of the others and "Likely" for 3 (v13: 8).
- The 7 library photos and 17 views by the collector of the phone photos were left out of the match and the training for this test.
- The phone set was looked at three times while v14 was made (v13, the new views, the views with the preference for common types), so its v14 numbers are slightly flattering. The settings were chosen on the photos below.

## Library photos of collections it has never seen
"Likely" is the share of photos the app is sure about, and how many of those are right.

| photos | photos | before | v13 | v14 | "Likely" in v14 |
|---|---|---|---|---|---|
| museum photos | 2,960 | 48.0 / 75.0 | 56.7 / 82.4 | 55.8 / 81.2 | 31, right 81 |
| web photos of a collection that was left out | 2,943 | 49.9 / 77.0 | 61.4 / 86.4 | 60.6 / 85.3 | 29, right 88 |
| museum stones put on photos of ground | 1 in 3 museum photos | 24.6 / 48.1 | 23.1 / 46.4 | **33.5 / 59.2** | 10, right 73 |
| stones on the ground, framed (simulated) | 360 | 47.5 / 71.9 | 53.6 / 80.6 | 52.8 / 81.4 | 27, right 79 |
| the same, stone far away | 360 | 45.0 / 70.6 | 49.2 / 78.3 | 50.3 / 75.8 | 22, right 82 |
| set A | 189 | 50.3 / 78.3 | 59.3 / 83.1 | 58.2 / 82.0 | 21, right 82 |
| set B | 135 | 49.6 / 70.4 | 55.6 / 79.3 | 59.3 / 77.8 | 24, right 85 |
| polished hold-out | 252 | 70.6 / 98.4 | 73.8 / 97.6 | 75.4 / 98.0 | |

Set A, B and polished are the shipped model (`results/baseline_v14.json`, `forms_v14.json`). Museum stones on ground show the phone problem; museum and web photos hide it. Test every further change on them too.

## Rocks the app does not know
| photos of other types | "No match" before | v13 | v14 | wrongly "Likely" in v14 |
|---|---|---|---|---|
| library | 1 | 28 | 18 | 3 |
| the same stones on photos of ground | | | 10 | 2 |
| unknown-stone set, calibration (56) | 11 | 20 | 11 | 14 |
| unknown-stone set, test (56) | 12 | 25 | 20 | 9 |

- Of photos of types the app does know, 4% of the museum and 2% of the web photos get "No match", 6% of stones on the ground and 11% of those far away.
- About eight in ten unknown rocks still get a wrong name, nearly always marked "Unsure".
- Wrongly "Likely" in the unknown-stone sets are mostly not stones at all (bones, cowries, driftwood, brick): "other" has learned only from rocks and minerals.
- Limits: "No match" above 75% "other" (v13: 65%) or below 0.45 similarity (`MAX_OTHER`, `FLOOR` in `services/model/evaluate.py`), "Likely" from 50%.

## With the field tests
One or two tests with one answer in ten wrong: 69 to 76% right first; "Likely" for 49 to 64% of photos, right in 9 of 10 (`results/FIELD_TESTS.md`, simulated answers).

## What was tried
- Trained on the 621 CC0 and public domain photos only: worse than the photo match (museum 39 / 65). With the uploaded photos added: about equal. The gain needs the CC BY and CC BY-SA photos.
- Weakest types, right first: hematite 13, calcite 32, magnetite 32, gypsum 35, limonite 38.
- For v14, without gain: the vector of the whole picture beside that of the stone, a separate classifier for "other", weaker regularisation. A stronger preference for common types costs more on the library than it brings.

## Limits of this test
The blend, the limits and the strength of the training were chosen on the library photos, so those gains are a little flattering; neighbouring settings score about the same. The phone photos come from one collector and are mostly granite, quartz and sandstone. No photo comes from Marko's phone.
