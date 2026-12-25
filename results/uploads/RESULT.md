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

What was tried and left out:

- All 5,530 photos instead of 100 per type: no better.
- kutlayusta/type-of-rocks-and-minerals-dataset (`archive_5_7`): crops of the neelgajare photos and thumbnails about 85 px high. 2,415 thumbnails of 13 types changed no score.
- floriangeillon/mineral-photos (39,000 crystal photos): 300 per mineral lift hematite from 15% to 42% and lower the rocks; no overall gain.
- Rhyolite, andesite, schist, shale, porphyry, gabbro, skarn, syenite, serpentinite, breccia and pegmatite stay under 50% even with these photos.
