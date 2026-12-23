# Challenge set D: can the new types be released?

Written 2026-12-23, before the current library was embedded and before any photo of D was reviewed. The 14 November
library (4,285 photos) had been scored earlier, so the bar below was chosen knowing roughly where types landed then.

## Question

The live app names 21 types. 26 more types have 40 or more library photos (`data_manifests/candidates/new_types_26.txt`).
Which of them are recognised well enough to add, without making the 21 worse?

Sets A and B hold only live types, so they show the cost of adding types but not whether an added type works.

## Two tests

1. **Library test (chooses).** Each library photo is identified by the app's own ranking after every photo by its
   photographer, or from its museum, is taken out. Uses all photos, so 40 or more per type.
2. **Set D (confirms).** New photos the library has never seen, one per stone, from photographers with no library
   photo of any type, or from museums that supply no library photo of that type. Reviewed by eye before scoring.
   D never enters the library.

Same test data must not both choose and confirm: types are chosen on test 1 only.

## Rules, fixed in advance

- A type passes test 1 if the right type is in the first three for at least 50% of its photos. It needs 20 photos
  from 8 photographers or museums to be tested.
- The weakest type below the bar is dropped and the rest is scored again, until all pass.
- The 21 live types may lose at most 3 points of "in the first three" on test 1, and on A and B.
- On D the selected types together must reach 50%. A selected type with at least 5 cases in D and under 30% is held back.
- Set D is read without the library photos of the case's own museum, as in test 1: three Estonian museums supply most
  of D and also photos of live types, and a shared backdrop would pull answers towards those. The plain reading is
  reported next to it.
- Set D is scored once per library version.

## Changes after the copy check, before any score (2026-12-23, 18:10 UTC)

470 of 743 photos passed review. The copy check then found 53 of them already in the library: the Estonian museums
publish the same pictures on Europeana, where D came from, and on Wikimedia Commons, where the library came from.

- The 53 copies are out (0 to 2 of 64 pHash bits apart, same type). Another 32 matches were 6 to 8 bits apart, all with
  a different type and a different stone, and stay in.
- A museum named in a Commons file name now counts as the photo's museum, whoever uploaded it: Estonian Museum of
  Natural History (174 library photos, 5 uploaders) and GeoDIL (298, 8 uploaders). Ivar Leidus (22) counts as TalTech,
  which publishes his photos too. This applies to both tests.
- By the existing rule, 50 more D photos from the Estonian Museum of Natural History are out: the library already has
  its photos of those types. TalTech photos stay in where only a Leidus photo of that type is in the library, because the
  main reading removes his photos.

Set D is 367 photos. Autunite (1), vanadinite (2) and rhodochrosite (4) have too few for D to say anything about them.

## Added after the library test, before A, B and D were scored (2026-12-23, 19:10 UTC)

13 types passed the bar, but together they cost the live types 5 points of "in the first three" on test 1, over the
limit of 3. The rules did not say how to shorten the list. It is shortened on test 1 only: drop the type whose removal
gives the live types back the most, score again, and stop at the limit. `live_and_passed_the_bar` in the results is
the longer list, for comparison.

Code: `services/curation/challenge_d.py` (photos), `services/model/new_types.py` (scores).
