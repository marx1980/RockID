# Which of the 26 best-stocked new types are ready?

2026-12-23. Rules: docs/CHALLENGE_D.md. Library: 7,422 photos (compare-model run 51395203937, dinov2-small q8).
Figures are "right type in the first three", without library photos by the case's own photographer or museum.

**The list picked by the rules did not pass. Four of its nine types did as well as the live types: petrified wood,
limonite, labradorite and chrysocolla.**

1. Library test: 13 of 26 types passed the 50% bar. Together they cost the 21 live types 5.3 points (69.5% to 64.2%),
   over the limit of 3. Topaz, aragonite, bornite and almandine were dropped to get within it (66.6%).
2. Set D, the nine left: 45 of 98 (46%, 95% interval 36 to 56), under the bar of 50%. Kyanite (3 of 12) and
   smithsonite (4 of 21) are held back by the rule. Set A loses 4.2 points with the nine, over the limit; set B 1.5.
3. D is not just harder. On the same Estonian museums' photos the live types get 61%, the nine types 47%.

## The four that held up

| | live types alone | with the four |
|---|---|---|
| live types, library test (2,604 photos) | 69.5% | 67.7% |
| live types, set A (189) | 74.1% | 70.9% |
| live types, set B (135) | 63.0% | 63.0% |
| the four, set D (55) | | 60.0% (47 to 72) |

- They were picked after D was scored, so 60% probably flatters them. The library test (65 to 77%) does not have that problem.
- Set A loses 3.2 points, just over the limit of 3 (6 of 189 cases); with every library photo in place it loses 2.1.
- Chrysocolla is in the first three 71% of the time but first only 26%: malachite and azurite come before it.

## All 26

| type | library photos | library test, in first three | set D, in first three | verdict |
|---|---|---|---|---|
| Labradorite | 70 | 77% | 6 of 10 | held up in both tests |
| Chrysocolla | 70 | 70% | 5 of 9 | held up in both tests |
| Petrified wood | 51 | 69% | 11 of 19 | held up in both tests |
| Limonite | 46 | 63% | 11 of 17 | held up in both tests |
| Topaz | 55 | 71% | 10 of 17 | good, but costs the live types |
| Vanadinite | 63 | 81% | 2 of 2 | too few new photos to tell |
| Autunite | 42 | 55% | 0 of 1 | too few new photos to tell |
| Kyanite | 76 | 75% | 3 of 12 | fails on new photos |
| Pyromorphite | 56 | 73% | 3 of 7 | fails on new photos |
| Smithsonite | 49 | 69% | 4 of 21 | fails on new photos |
| Aragonite | 73 | 68% | 2 of 26 | fails on new photos |
| Almandine | 79 | 62% | 0 of 15 | fails on new photos |
| Bornite | 58 | 52% | 4 of 10 | fails on new photos |
| Rhodochrosite | 53 | 45% | 3 of 4 | below the bar |
| Galena | 63 | 38% | 11 of 16 | below the bar |
| Tourmaline | 72 | 33% | 4 of 17 | below the bar |
| Chalcopyrite | 41 | 32% | 2 of 16 | below the bar |
| Epidote | 62 | 31% | 0 of 10 | below the bar |
| Marcasite | 47 | 28% | 2 of 14 | below the bar |
| Apatite | 65 | 26% | 1 of 9 | below the bar |
| Sphalerite | 49 | 26% | 2 of 10 | below the bar |
| Porphyry | 40 | 22% | 4 of 33 | below the bar |
| Pegmatite | 42 | 21% | 1 of 25 | below the bar |
| Beryl | 46 | 20% | 6 of 13 | below the bar |
| Goethite | 47 | 17% | 2 of 10 | below the bar |
| Jasper | 45 | 13% | 3 of 23 | below the bar |

"Below the bar" types were scored with all 26 added.

## Limits

- 76 of the 98 cases are Estonian museum photos. D holds almost no phone photos.
- Autunite, vanadinite and rhodochrosite have 1, 2 and 4 cases, so D says nothing about them.
- Jasper scores low partly by design: it is a kind of chert, and the live chert type already holds jasper photos.
- One porphyry photo could not be fetched, so 366 of the 367 photos in D were scored.
- D holds no live types. They are compared through library photos from the same museums (`by_museum` in confirm.json).

## Do not rebuild the live model from the whole library

`build-model` embeds every row of reference.csv, now 214 types. Measured in the same run: set A falls from 76% to 62%
in the first three and set B from 66% to 50%, against the 21 live types alone.

Files: `select.json`, `SELECT.md` (library test), `confirm.json` (A, B, D with the nine), `confirm_four.json` (with the four).
