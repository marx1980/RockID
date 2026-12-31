# New museum photos: the Smithsonian's teaching collection and GeoDIL

2026-12-31. Marko asked for more photos, and chose these two sources from the ones found. All shares are "right first / right in the
first three", in percent.

## The photos
| source | looked at | usable | in the reference set |
|---|---|---|---|
| Smithsonian, teaching collection (unit NMNHEDUCATION) | 1,273 | 805 | 771 |
| GeoDIL, University of North Dakota, on Wikimedia Commons | 312 | 182 | 162 |
| shale on phone photos, passed over earlier | 4 | 4 | 4 |

- All CC0. Every photo was looked at by eye (`data_manifests/candidates/agent_review.csv`, sheets `edu-*`, `geodil-*`, `phone-1`).
- Turned down: another mineral covers most of the piece (245), several pieces in one photo (147), name not certain (112), no stone (49), and others.
- Left out besides: 14 that are nearly the same picture as one already known or as a test photo, 18 whose photographer has test photos of
  the same type, and 30 near-identical views that `promote` found.
- The teaching collection counts as the same museum as "Smithsonian NMNH Mineral Sciences" when a test leaves out a photo's collection
  (`_SAME_MUSEUM` in `services/curation/challenge_d.py`).

937 photos are new in `reference.csv`: 441 of types the app names, 496 of 99 other types.

## What they do for the app
Three versions, each against v14 ([PR 141](https://github.com/marx1980/RockID/pull/141)), trained and scored the same way. Every library
photo is judged without its own collection; the phone photos without all photos by their collector.

| photos | number | v14 | all 441 | **205, only for types with few** | none, only other types |
|---|---|---|---|---|---|
| museum photos | 2,960 | 55.6 / 81.4 | 56.0 / 81.9 | **56.0 / 82.0** | 56.0 / 81.5 |
| web photos | 2,943 | 60.3 / 85.4 | 61.7 / 86.0 | **60.9 / 85.8** | 60.5 / 85.3 |
| set A | 189 | 58.7 / 82.0 | 57.1 / 83.1 | **58.7 / 82.0** | 57.7 / 82.0 |
| set B | 135 | 60.0 / 78.5 | 59.3 / 77.8 | **59.3 / 79.3** | 60.0 / 78.5 |
| polished | 252 | 75.8 / 97.6 | 74.6 / 97.6 | **75.8 / 96.8** | 75.8 / 97.6 |
| phone photos of rough stones | 184 | 34.2 / 60.3 | 35.3 / 59.2 | **34.2 / 59.2** | 34.2 / 59.2 |
| 360 Rocks | 78 | 75.6 / 89.7 | 70.5 / 88.5 | **74.4 / 89.7** | 76.9 / 89.7 |
| Chinese rock set | 400 | 49.2 / 76.0 | 47.2 / 72.8 | **46.8 / 73.0** | 49.0 / 76.0 |

**In the app (v15): the 205 photos of types that had fewer than 200.** The other 236 are listed in
`data_manifests/held_back.csv` and stay out of the model. With them quartz gains 6 points right first on museum and web photos,
gypsum, gneiss and marble lose, and the total hardly moves (58.8 / 83.9 against 58.5 / 83.9).

- Museum and web photos together: 58.0 to 58.5 right first (p = 0.04), 83.4 to 83.9 in the first three (p = 0.03).
- Types with few photos gain most, on museum and web photos in the first three: hematite 21 to 41 (61 photos), K-feldspar 67 to 74 (172),
  coal 71 to 76 (140), magnetite 79 to 83 (120).
- Cost: the Chinese set loses 10 of 400 right first and 12 in the first three (p = 0.01), spread over its four types (basalt, granite,
  marble, sandstone).
- Phone photos do not change: 34% right first either way.
- "Likely" is as frequent (37%) and as often right (82%) as before. Rocks the app does not know: no change beyond 3 photos of 56.
- The library grows from 14.6 to 15.3 MB.

The shipped files, scored with the repository's own code (v14 in brackets): set A 59.3 / 82.0 (58.2 / 82.0), set B 59.3 / 79.3 (59.3 / 77.8),
polished 75.4 / 96.8 (75.4 / 98.0), phone photos 33.2 / 60.3 (33.7 / 59.8), 360 Rocks 74.4 / 89.7 (73.1 / 89.7), Chinese set 47.5 / 74.2
(49.2 / 76.2). The table above trains v14 again beside each version, so it differs from these by a photo or two.

## What this says about more photos
Museum photos help where a type has few, and little where it has 200. None of these helps with stones on a desk or on the ground. For that
the app needs photos taken with phones.

## How the model was put together
The vectors of the 4,762 photos of v14 are unchanged. The new ones were measured with the app's own code: GeoDIL on GitHub (compare-model),
the Smithsonian photos in the work session (10 library photos measured again there gave the same vectors). Everything after that is
build-model's own steps. The whole vectors of the 496 other photos and the stone vectors of all photos in use went into
`data_manifests/private/views`.
