# Marko's uploaded photo collections: what they add

2026-12-25. Four public Kaggle collections, all photos looked at by eye: tee6hee/rocks-and-minerals-dataset (`archive_6_6`),
youcefattallah97/minerals-identification-classification with asiedubrempong/minerals-identification-dataset (the seven minerals
of November), and neelgajare/rocks-dataset. 5,530 good, distinct photos of 109 types are left after removing copies of each
other, of library photos and of test photos. "In the first three" below means the right type is among the three shown.

**Released: 1,802 photos over 28 of the live types (at most 100 per type, drawn at random) and four new types: obsidian,
pumice, coal and scoria.** Only image vectors are stored (`data_manifests/private/uploads_ref`), no pictures.

| in the first three | photos | 25 types, before | 29 types, after |
|---|---|---|---|
| live types, museum photos (library, own photographer or museum left out) | 2,841 | 68.7% | 68.8% |
| live types, set A | 189 | 74.1% | 75.0% |
| live types, set B | 135 | 65.9% | 68.1% |
| live types, web photos of a collection that was left out | | 71.7% | 76.0% |
| polished hold-out | 252 | 97.6% | 97.6% |

The columns "before" and "after" use the same vectors for library and tests; "after" is the mean of three random draws.

New types, web photos of a collection that was left out: pumice 78%, obsidian 76%, coal 75%, scoria 74%.

Museum photos per type, types that move by 5 points or more:

- down: magnetite 50 to 35, limonite 67 to 56, petrified wood 69 to 61, sandstone 63 to 57, K-feldspar 64 to 58, azurite 74 to 69, chert 58 to 53
- up: pyrite 39 to 50, chrysocolla 72 to 80, slate 9 to 16, limestone 71 to 77

## The model that ships (v11)

2,960 library photos and the 1,802 uploaded ones. Same test vectors for both columns.

| | live before (25 types) | v11 (29 types) |
|---|---|---|
| set A, right first / in the first three | 47% / 77% | 45% / 76% |
| set B, right first / in the first three | 42% / 64% | 44% / 67% |
| verdict "identified" on A and B, share right | 55 photos, 69% | 51 photos, 71% |
| polished hold-out, in the first three | 98% | 98% |
| unknown stones wrongly named (OOD sets, set D without live types) | 26 of 423 | 27 of 423, three of them real pumice |

Put together from image vectors that GitHub had already computed: the live library as it was (build-model run 51420156553) and the 119
library photos of the four new types (compare-model run 51395203937). Calibration and scores come from the commands of build-model.
Its own run was held up downloading the 2,960 photos again. The vectors of the 25 types are therefore exactly the ones that were live.

What was tried and left out:

- All 5,530 photos instead of 100 per type: no better.
- kutlayusta/type-of-rocks-and-minerals-dataset (`archive_5_7`): crops of the neelgajare photos and thumbnails about 85 px high. 2,415 thumbnails of 13 types changed no score.
- floriangeillon/mineral-photos (39,000 crystal photos): 300 per mineral lift hematite from 15% to 42% and lower the rocks; no overall gain.
- Rhyolite, andesite, schist, shale, porphyry, gabbro, skarn, syenite, serpentinite, breccia and pegmatite stay under 50% even with these photos.

## Choosing the 100 photos by how well they identify others (Marko's idea)

Each photo was scored by the share of its votes that go to the right type when it identifies the others, without credit for photos
that look like it (similarity 0.85 or more: nine in ten photos by different photographers stay below that), and the best 100 per type were kept.
Compared with the mean of four random draws, on photos that played no part in the choice (± is the 95% range):

| tested on | photos | right first | in the first three |
|---|---|---|---|
| other photos of the same collections | 2,943 | +2.3 ± 0.9 | +0.1 ± 0.7 |
| same, when look-alikes do count in the score | 2,943 | +1.5 ± 0.9 | -0.2 ± 0.7 |
| archive_6_6, when it was left out | 1,992 | -0.3 ± 0.5 | -0.3 ± 0.4 |
| November minerals, left out | 715 | -1.1 ± 1.5 | +0.5 ± 1.0 |
| neelgajare rocks, left out | 236 | +0.3 ± 2.2 | +0.1 ± 2.4 |
| museum photos | 2,276 | +0.3 ± 0.6 | -0.4 ± 0.5 |

The gain stays inside the collections, so the random draw is kept. Credit only for recognising photos of another collection, a set
that is as varied as possible, and a set chosen photo by photo for what each adds did no better either. Taking every good photo
shows the same pattern: +4.8 right first within the collections, -1.3 on archive_6_6 when it was left out.
