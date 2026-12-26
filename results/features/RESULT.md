# Features of each rock: colours in the photo, and facts from reference works

2026-12-26. Marko asked for the identification to use what is known about each rock, not only how the sample photos look.

## The database

`packages/taxonomy/features.csv`: colours, colours it sometimes has, shine, look, see-through, weight and density of all 221
types, with the source of each row. Read by Claude from the English Wikipedia articles (through Wikimedia's dataset
`wikimedia/structured-wikipedia`; articles are CC BY-SA, only facts were taken, no text) and, for 27 rocks, from the rock
identification guide FHWA-HI-91-205 of the US government. Mindat was not used, its terms do not clearly allow it.
Density is filled in for 101 types, where the article's fact box gives it. The weight of a rock (light, normal, heavy) is a
judgement where no source states it. No geologist has checked the table.

## What the identification does with it

1. The app measures the shares of eleven named colours on the stone and leaves a plain backdrop out.
2. It compares them with the measured colours of 5,556 reviewed photos of the 29 live types: 4,449 of the library, 1,107 others.
   The colours written in the database count like 20 more photos of each type.
3. The fit moves the ranking of the photo match. That match now asks the 200 most similar photos and 8 stones per type
   (before: 50 and 3).

Nothing is trained; it is matching, as before. Only shares of colours are stored, no pictures.

## Effect (right first / right in the first three)

| photos the model has not seen | photos | before | with colours |
|---|---|---|---|
| museum photos (library, own photographer or museum left out) | 2,960 | 42.6 / 69.9 | 47.8 / 74.9 |
| web photos of a collection that was left out | 2,943 | 44.7 / 71.5 | 51.0 / 78.3 |
| set A | 189 | 45.0 / 75.7 | 50.3 / 76.7 |
| set B | 135 | 43.7 / 66.7 | 47.4 / 70.4 |
| set D, live types | 55 | 16.4 / 36.4 | 25.5 / 45.5 |
| polished hold-out | 252 | 67.9 / 97.6 | 71.0 / 98.4 |

Museum and web: gains of 5.2 and 6.3 points right first, 5.0 and 6.8 in the first three, each give or take about 1.3.
Answers given as sure: 281 with 76% right (278 with 72%). Unknown stones wrongly named: 23 of 423 (27).

- The settings were chosen on the museum and web photos, so those gains are a little flattering; neighbouring settings score
  within half a point. Part of A, B and D was looked at while only some photos had colours. A and B alone are too small to
  prove a gain (in the first three: A 12 better, 10 worse; B 11 better, 6 worse).
- What helps: asking more photos about 1 point, measured colours most of the rest. The written colours alone add about 2 points,
  but almost nothing once colours are measured on many photos.
- Tried without gain: written shine and texture through the most similar photos, and the photos of types that are not live.
- Museum photos per type, in the first three: up most for limonite (54 to 80), chert (44 to 63), azurite (61 to 77), chrysocolla (80 to 96)
  and obsidian (76 to 88). Down: K-feldspar (69 to 60), hematite (17 to 12), labradorite (81 to 77). Slate stays at 14.

## As tests

Shine and weight for its size join the field tests, with the answers from the database. Simulated with one answer in ten wrong, three
tests bring the right name first in 75% of the cases, in the first three in 91% (before 69% and 87%): results/FIELD_TESTS.md.
Not measured with people.

## Pitfall

Smithsonian photos and some on Commons are saved in Adobe RGB. Measured without converting, they came out too grey, while the
app sees them as the browser shows them. `tools/colour/small_copies.py` converts; 1,111 of 8,475 photos changed by more than 3%.
