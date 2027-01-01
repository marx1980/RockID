# State

Current phase: **P3b data improvement under way (NHM London added, neutral on the baseline); P4 calibration/OOD after** (see docs/IMPLEMENTATION_PLAN.md)

## Built
- Phase 0 scaffold: isolated Challenge Vault, manifest validator, leakage checks, metrics, blind harness, quality gate, k-NN aggregation, DB schemas, CI
- P1: Smithsonian + Commons connectors, licence policy, idempotent harvest CLI, promote CLI (download, fingerprint, validate), `harvest-candidates` Actions workflow

- P2: review page (apps/review), decisions file + validation, promote with quarantine and media_url, Postgres ingest, review-site / promote-reference workflows, CI with a pgvector Postgres

- Agent curation: contact sheets, visual review of all candidates, reference/challenge split, vault branch
- Identify app (app/): camera-first, quality gate, result/alternatives/check/properties, collection, demo switch

- P3 code: shared JS core (embedding + k-NN + decisions), Node embedder, calibration/scoring, build-model workflow, app integration

## Stubbed / not run
- DINOv2 / SigLIP2 adapters (no weights downloaded)
- Postgres-backed ReferenceIndex and ChallengeStore
- Evaluator service in compose

## Known gaps
- Smithsonian query syntax (`unit_code:` / `online_media_type:` filters) and Commons search quality are verified only against hand-written fixtures until the first live run
- Commons specimen hints are filename heuristics and over-group numbered Flickr series ("Granite 33 (4919…)" → one specimen); safe for leakage, undercounts specimens
- Smithsonian runs need an api.data.gov key (secret SI_API_KEY); DEMO_KEY is rate-limited after ~9 queries
- Review page tested in headless Chrome with mocked images and a mocked GitHub API; not yet opened on a real phone or against live Pages
- Pages must be enabled in repo settings (source: GitHub Actions) before the review-site workflow can deploy
- Near-duplicate threshold (4) and specimen hints are uncalibrated

## Data
- `data_manifests/candidates/candidates.csv`: 1,564 candidates, none reviewed
- Smithsonian rock types harvested with SI_API_KEY (run 43338787634); chert, quartzite and slate have few Smithsonian hits (2, 9, 7)
- 154 candidates name a second MVP taxon in the title (`other_taxa_in_title`)
- Commons marble results include statues and buildings; review must reject them

## Gates
G-01 PASS, G-02 PASS (provisional), H-01 PASS (licence policy approved). Log: results/gate_log.jsonl

## Data after curation
- 839 approved, 597 rejected; 645 reference, 190 challenge (vault branch)
- Thin classes: marble 2, biotite 4, slate 10 approved; chert has no challenge cases; magnetite 1 challenge case
- pHash leakage between reference and challenge checked in round 10 (7 cases removed)

## Next (old)
H-02: enable Pages, create the token, review at least one taxon on the phone. Then run promote-reference, ingest to the DB and start P3 (embeddings).


## Baseline (results/BASELINE.md)
- Shortlist: right answer first 48%, in top 3 80%; mineral vs rock 93% (independent photographers and specimens)
- Committed answers: only 15% of photos, 76% correct (reference calibration promised 81%)
- Top confusions: quartz/calcite, malachite/azurite, gypsum/calcite/quartz, K-feldspar/quartzite
- Unverified: real phone camera photos (the benchmark is museum and collector photos)

## Next
1. H-03: Marko tries the app on real rocks.
2. P3b: more and better reference data for weak classes (marble 2, biotite 3, granite 3 specimens; slate, magnetite thin); re-harvest with better queries; consider dinov2-base or SigLIP2 and compare on the same challenge set.
3. P5: choose thresholds on the OOD calibration set (after H-03), follow-up answers fed back into ranking. Leakage check and OOD sets are done (round 10).

## P3b so far
- NHM London harvester (services/ingestion/sources/nhm.py), review rounds (contact sheets with prefix, merge_round), tagged re-score
- 634 NHM candidates reviewed visually: 49 approved and promoted, 582 rejected (443 polished slab scans, 120 surplus sandstone)
- Reference set 692 photos; v2 re-score neutral (results/BASELINE_v2.md); live app still on model v1
- Still thin: marble 2, biotite 3, granite 8 photos (NHM granite and marble are almost all polished slab scans), slate 8, magnetite
- Europeana source built and run (1,974 candidates; 294 auto-rejected by provider and title rules; 1,331 reviewed visually in round 3, 450 approved and promoted; Vienna, Paris and Naturalis thumbnails unreachable, 350 left unreviewed)
- Reference set 1,142 photos; v3 re-score (results/BASELINE_v3.md): shortlist top-1 0.511, top-3 0.821, mineral vs rock 0.900; live app still on model v1
- Now: marble 3, slate 11, biotite 25, magnetite 42 photos; most new photos come from one Estonian collection (black or white backdrop, scale bar)
- Not started: GeoCASe, more Commons/Smithsonian queries for the weak classes, Europeana thumbnail fallback, pHash check of reference against challenge

## Form flag (tumbled / polished)
- `form` column in reference.csv (natural, tumbled, polished) and forms.json; polished covers sawn or polished slabs, cabochons, spheres; faceted gems stay out
- Polished reinstated (359 from NHM/Europeana, 60 per taxon and source cap); round 4 reviewed 315 Commons "tumbled" candidates, 75 approved (60 tumbled, 8 polished, rest natural)
- Reference set 1,577 photos: 1,149 natural, 368 polished, 60 tumbled
- App votes the form of the photo from all references; if form_p >= 0.6 and the form has >= 30 references, it ranks taxa among that form only; result shows a Tumbled or Polished chip
- Model v4 live (results/BASELINE_v4.md, FORMS_v4.md); natural challenge top-1 0.516, top-3 0.805, mineral vs rock 0.895
- Polished hold-out (vault/form_holdout.csv, 252 capped-out NHM photos of marble, granite, limestone): form detected 0.98, top-1 0.67, top-3 0.97. Weak test: one collection, three taxa
- Tumbled: only 60 references (36 chert from one collector, 23 malachite, 31 quartz overlap by taxon), no hold-out; LOSO form accuracy 0.85
- Thresholds 0.6 and 30 are uncalibrated; challenge set is natural-only; commons-polished harvest not run; tumbled sources scarce

## Round 6: Wikipedia-article images
- `wikipedia` harvest source (services/ingestion/sources/wikipedia.py, packages/taxonomy/wikipedia_articles.csv, 21 taxa): article image lists, licence from Commons
- 734 candidates reviewed, 149 approved and promoted; reference set 1,834 photos
- Score with same model (results/compare/dinov2-small-v6): challenge top-1 0.495, top-3 0.800; Commons 0.39 / 0.71; shipped later as model v9 (see below)
- Rock articles yield little (outcrops, structures); weak rock classes still need specimen photos from other sources
- Round 7: ~150 subtype articles; 141 approved; 1,975 reference photos; challenge top-1 0.489, top-3 0.795, Commons 0.37 / 0.71 (results/compare/dinov2-small-v7); not shipped
- Least natural coverage now: marble 11 photos, slate 22, granite 54 (28 specimens), chert 60 (28), magnetite 58 (22)

## Rounds 8 and 9 and challenge set B
- Round 8: Smithsonian re-harvest, 111 approved. Round 9: `commons-categories` source (packages/taxonomy/commons_categories.csv, services/ingestion/sources/commons_categories.py), 1,933 reviewed, 661 approved; sheet caps `--per-author 10 --per-taxon 200`
- Challenge set B (vault branch `challenge_b.csv`, 141 cases): whole held-out photographers, weak classes (marble 22, chert 11, biotite 8, magnetite 8, muscovite 23, granite 19, gneiss 13, limestone 13, sandstone 13, basalt 9, quartzite 2, slate 0); built by services/curation/challenge_b.py
- Reference now 2,592 photos (marble 241, granite 238, limestone 244, chert 151, sandstone 146, basalt 138, gneiss 126, muscovite 97, magnetite 97, quartzite 95, biotite 61, slate 35)
- v9 score (results/compare/dinov2-small-v9): A top-1 0.474 / top-3 0.774; B 0.454 / 0.674 (v7 reference on the same B cases 0.355 / 0.617); other-collections-only 0.355; not shipped, v4 live
- Known gaps: slate (35 photos, no B cases), quartzite (2 B cases), challenge A still 74% Smithsonian; B is Commons only so it does not test museum-style photos

## Round 10: v9 shipped, leakage check, OOD sets
- v9 shipped (build-model run 43444506217, PR #73): 2,592 reference photos, live in the app.
- Leakage check (services/curation/challenge_leakage.py, workflow leakage-check): pHash of both challenge sets against the reference set found 6 visual duplicates and 1 same-specimen case; 7 cases removed. Challenge A is now 189 cases, B 135. Scores on the cleaned sets: A top-1 0.471 / top-3 0.772 (v7 0.492 / 0.794); B 0.437 / 0.659 (v7 reference 0.333 / 0.600).
- OOD sets (vault `ood_calibration.csv`, `ood_test.csv`, 56 + 56 cases, truth UNKNOWN): 440 Commons candidates from `packages/taxonomy/ood_categories.csv` reviewed by eye, 112 approved (other minerals 48, other rocks 20, man-made 25, other natural 19). Rejected: outcrops, scenes, diagrams, statues, displays with many specimens, and coal, meteorites and petrified wood (identity too close to rock). Split by whole photographer (services/curation/ood_set.py). Thresholds may be tuned on the calibration set only; the frozen test is scored once per chosen setting.
- v9 on OOD (results/compare/dinov2-small-v9-ood): with the shipped thresholds (floor 0.65, p 0.4, margin 0.1) 11% of calibration OOD photos are wrongly named (7% on the frozen test, 4 of 56), worst for man-made material and other rocks. The sweep (OOD_SWEEP.md) shows stricter settings (p 0.7) drop that to 2% but cut answered coverage on reference photos from 34% to 13%. Choice of setting waits for H-03.
- Not done: P5 threshold choice, follow-up prompts, OOD photos from phone cameras.

## Round 10b: new sources (USGS, MineralImage5k)
- USGS Multimedia Gallery (public domain): `usgs` harvest source (services/ingestion/sources/usgs.py). 59 candidates, 46 flagged as generic renderings that look machine-generated; only 13 look like real photos and about 6 are rocks (granite, marble, sandstone, gneiss). Not reviewed or merged: too small to justify a round. Rejected for the same purpose: Pixabay (its terms bar ML training), Vecteezy and Freepik (attribution-only licences, stock cutouts and vectors), Flickr Commons (mostly historical drawings).
- MineralImage5k (Fersman Museum photos, Hugging Face copy Nech-C/mineralimage5K-98, labelled MIT on the packaging only): private use. `private-source` workflow downloads it on the runner and commits only vectors and labels (data_manifests/private/, no images or URLs). 98 mineral classes, no biotite, no rocks. As reference (1,186 photos, 11 of our taxa, capped at 120 each) v9 gets worse: A top-1 0.471 to 0.429, B 0.437 to 0.407 (results/compare/dinov2-small-v9-mi5k); k-feldspar and gypsum improve, muscovite, chert, gneiss and limestone fall. Not used as reference.
- As OOD: 78 other-mineral species, 468 photos split by species into calibration and test (234 each). v9 with shipped thresholds wrongly names 8.5% of calibration and 11% of test photos (26 of 234).
- Kaggle 7-class mineral set (biotite, bornite, chrysocolla, malachite, muscovite, pyrite, quartz): reviewed with Marko's other uploads and partly live since 2026-12-25 (see the uploaded photos below).

## Japanese Geological Survey specimen database (round 10e)
- Records read from Cultural Japan IIIF manifests (`services/ingestion/gsj_inventory.py`, workflow gsj-inventory): 5,556 items, every manifest states CC BY 4.0; 1,786 rock, 545 mineral, 3,225 fossil/other
- Rock items by name (open licence): granite 161, sandstone 145, basalt 87, shale 45, schist 23, gneiss 22, conglomerate 19, chert 16, limestone 13, slate 5, marble 1; plus tuff 565, rhyolite 316, andesite 207
- Images live on gbank.gsj.jp, which returned errors and a maintenance page on 2026-11-13; nothing downloaded or reviewed yet. Image type (slab, plate, thin section) unknown until a file loads
- Runner-side URL probe: workflow probe-url (agent shell cannot reach these sites)

## Labelling your own photos (round 10c)
- App: result screen has Label (pick one of the 21 types, or Other with a name); labels and 1024 px photos are stored in the phone's IndexedDB; Settings > Export shares or downloads `rockid-labels-<date>.json`.
- Import: `python -m services.curation.own_photos <export.json>` re-encodes the photos (no metadata), adds taxon-labelled ones to the reference set (source "Own photos (Marko)", licence "Own work", one specimen per taxon per day) and keeps "Other" photos as OOD cases in data_manifests/own_photos/ood.csv. Photos are committed to the repo, so they are public.
- Own photos are never in the frozen challenge or OOD test sets.

## Model comparison and shortcut check (results/compare/COMPARISON.md)
- compare-model workflow: any HF ONNX DINOv2 or SigLIP model, or a centre-masked probe; writes results/compare/<tag>/ and never touches the app
- services/model/shortcut.py: reference k-NN with own collection removed vs random control; challenge split by collection
- DINOv2-small stays live; dinov2-base and SigLIP2-base are worse on photos from new photographers
- Collection shortcut confirmed: own-collection removal 0.53 → 0.35 top-1 (random control 0.53); realistic phone-photo expectation about 0.35-0.40 top-1, 0.78 top-3
- Known gap: calibration on leave-one-specimen-out overstates confidence; challenge set is 74% Smithsonian
- Specimen-only probe (round 10d): `EMBED_MASK=-0.6` / `-0.8` keeps the centre 60% / 80% and greys the edges, applied to reference, challenge and app-style queries alike (results/compare/dinov2-small-v9-crop6, -crop8). Own-collection gap unchanged: top-1 other specimens → other collections 0.479 → 0.346 (60%) and 0.496 → 0.351 (80%) against 0.510 → 0.355 for v9. Challenge A top-1 0.413 / 0.487 and B 0.415 / 0.452 against v9 0.474 / 0.454. Reading: removing the surround does not remove the gap, so it comes mostly from specimen, light and photographer similarity within a collection, not the backdrop; segmentation is not worth building now

## Round 5 (locality harvest)
- commons-places harvest source and packages/taxonomy/localities.csv; 110 approved of 941 reviewed; reference set 1,687 photos (1,149 + 110 natural/polished mix, 60 tumbled)
- v5 re-score neutral (results/BASELINE_v5.md); live app still on model v4

## Challenge set C (spec only, 2026-11-14)
- Rules, pre-registration and runbook: docs/CHALLENGE_C.md. Tooling: services/curation/challenge_c.py (pool, sheets, decide, draft, check, freeze), services/model/multi_photo.py (pre-registered combination and scoring), workflow challenge-c (sheets / check), harvest source commons-series
- Not harvested, reviewed or frozen yet. Pool from existing candidates: 88 stones in 13 extra minerals, 1 live stone; live classes need the Smithsonian (per_taxon 600) and Commons harvests of the runbook
- Known gap: round-11 new-mineral approvals (681) are not in reference.csv; promote drops non-mvp21 taxa as invalid

## Field tests (2026-12-23)
- App: Tests card on the result screen (scratch, streak, vinegar, magnet, look check) re-ranks the matches. Logic in app/fieldtests.mjs, data in packages/taxonomy/field_tests.csv, field_test_questions.csv and followups.csv
- Simulation: `python -m services.model.field_test_sim results/FIELD_TESTS.md`. Needs real answers (label exports carry them) before the 9-out-of-10 assumption can be checked
- To do when types are added to the model: fill in their rows in field_tests.csv

## New types: test set D and first scores (2026-12-23)
- The live app names 21 types; 26 more have 40+ library photos. Rules in docs/CHALLENGE_D.md, results in results/new_types/RESULT.md. Marko released four of them on 2026-12-23 (see below).
- Set D: 367 new photos of the 26 types (743 found, 470 passed review, 53 copies and 50 photos from a museum already in the library removed). Labels are on the vault branch (`challenge_d.csv`); the label-free list is data_manifests/candidates/challenge_d_photos.csv.
- Petrified wood, limonite, labradorite and chrysocolla did as well as the live types. The nine types chosen by the rules missed the bar as a group (46% in the first three on D, bar 50%).
- The live model holds only the types in packages/taxonomy/released.csv plus mvp21. A model of all 214 types would drop set A from 76% to 62% in the first three and B from 66% to 50%.
- Europeana and the Natural History Museum had not been harvested for the 26 types; that run added 1,164 candidates.
- Any later merge_round must be given the set D file along with A, B and the OOD sets.

## Release of four types (2026-12-23)
- Petrified wood, limonite, labradorite and chrysocolla joined the 21 of mvp21. Four more followed on 2026-12-25 (see the uploaded photos below).
- To release a type: add it to packages/taxonomy/released.csv, give it a row in field_tests.csv (and a look check in followups.csv if it shares a confusion group), rebuild app/data.json, run build-model.
- Unknown stones, checked before the release: of 423 photos of things the app does not know (both OOD sets and the 22 other types of set D), the 21-type model and the 25-type model each name 26.

## Uploaded photos and four more types (2026-12-25)
- The live app names 29 types: the 25 above and obsidian, pumice, coal and scoria. Its library holds 2,960 photos with a picture address and 1,802 uploaded ones as vectors only.
- `data_manifests/private/uploads_ref.f32/.json`: the 1,802 photos (at most 100 per type, 28 types), reviewed one by one, from four public Kaggle collections. No pictures are stored. build-model appends them after the typical photos are picked, so a match card never shows one.
- Results in results/uploads/RESULT.md (model v11). The library was put together from vectors computed earlier, because build-model's run was held up downloading the photos. Unknown-stone sets: three photos (oc0015, oc0022, ot0017) are real pumice and now count as wrong although the answer is right.
- A test that looks up a library photo by id in reference.csv must skip the uploaded ones (ids starting kg:, hf: or k2:).

## Rock catalog in the app
- Catalog button on the camera screen: all 221 types with photo, search (names, other names, class, features, formula) and a Minerals / Rocks filter; `app/catalog.mjs` searches, `packages/taxonomy/aliases.csv` holds the other names. "Photo ID" marks the types the model names.
- Photos: `python -m services.app.catalog_photos <vectors> app`; 105 of the 196 types outside the model use a photo chosen by eye (`catalog_choices.csv`), the rest the most typical one. Run it again after a release of new types, so that their small photo is the match-card one.
- Talc carbonate rock has no photo.

## Details of a find, and search in the collection
- A saved find has a "My find" card: further photos, place, GPS position, date, size, price paid, notes. They are saved while typing, in `find` and `photos` of the collection item; the photos themselves are in their own IndexedDB (`rockid-photos`, 1024 px) and are read only when a find is open.
- A deleted photo stays stored until the next start of the app, so that Undo works; then every photo no find refers to is dropped.
- The collection is listed by the date of the find and searched by name, other names, class, place, size, price, notes and date (`matches` in app/catalog.mjs).
- The label export does not hold the details.

## Backup, restore and spreadsheet
- Settings > Collection backup (`app/backup.mjs`). Back up gives one zip: `collection.json` (every find and label) and `photos/` with all photos as ordinary image files. Spreadsheet gives an xlsx with one row per find.
- Restore adds what is missing and never deletes. When a find is on the phone too, the version changed last stays (`changed`, set by `keep`); a deleted find in the backup comes back.
- A file is checked first (format, CRC of each photo); a damaged one or a full phone adds no finds.
- A new field of a find is in the backup by itself. A new store, or a photo kept outside `photo` and `photos`, has to be added to `pack` and to the restore.

## Use without signal, back button, reminder, naming (2026-12-24)
- `app/sw.js` stores the app on the phone at the first visit (about 20 MB; large catalog photos only once seen). `services/app/build_offline.py` fills in its file list with hashes when review-site publishes; in the repo the list is empty and sw.js does nothing. A new file in `app/` is in the list by itself.
- `app/offline.mjs` then fetches the library and the model (about 28 MB), not by itself on mobile data where the phone tells. Settings > Offline use shows "Ready" or a Download button. It checks the library's files by name: update `LIBRARY` there when the transformers.js version changes.
- A new version is fetched in the background and used at the next start, or with "Update" on the camera screen.
- Back button: every screen above the camera is one history step, kept in line with the screens by `syncHistory`. A new screen or overlay needs a line in `LAYERS`.
- The app asks the browser to keep its storage. The collection shows "n not backed up" once the last backup, or the first find without one, is 30 days old and something changed since. Later hides it for 7 days.
- Label searches all catalog types; a name that fits none is kept as typed. Your name is now the title of the find, with that type's facts. Tapping the chosen name again takes it back.
- Label exports can now hold catalog types outside the model. own_photos adds them to reference.csv; build-model still reads only released types.

## Confidence words, compare, recent scans, favorites, share (2026-12-25)
- `verdict` in app/index.html gives "Likely", "Unsure" or "No match"; no percentage is shown. Likely = the model's own "identified", or a share of 0.6 after field tests, and no test that disagrees. 0.6 comes from the field-test simulation: 89-92% right with one answer in ten wrong, 86-87% with one in five.
- Compare on the result screen shows two of the matches with every test whose answers never overlap (`apart` in app/fieldtests.mjs). 63 of the 406 pairs of live types have no such test (granite and quartz, for example); they get the differences only.
- Scans that were not saved are under Collection > Recent, the last 30, in their own IndexedDB (`rockid-recent`). They are not in the backup. Saving a scan moves it to the collection.
- A favorite is `fav` on the find, so it is in the backup. The sort order is kept in localStorage.
- "Have it" in the catalog comes from the names of the saved finds (`itemType`), also when the app was unsure.
- Share draws one picture on the phone: photo, name, class, date, size. Place only with the switch on; GPS, price and notes never.

## Features of each rock (2026-12-26, results/features/RESULT.md)
- `packages/taxonomy/features.csv` holds colours, shine, look, weight and density of all 221 types with sources. A new type needs a row. The app's catalog, facts, compare and search read it through `services/app/build_data.py`.
- After the photo match, the colours of the stone re-weigh the types: `stoneColours` and `ColourIndex` in `app/model/core.mjs`, mirrored in `services/identifier/colour.py`. `c` in reference.json holds the measured colours of a photo; `app/model/colours.json` (built by `services/model/colours.py`) the written ones and those of 1,107 further photos.
- The match asks 200 neighbours and 8 stones per type about the type, still 50 about the form (`vote` in config.json).
- Tests card: also Shine and Weight for its size.
- Model v12 = the vectors of v11 with colours. compare-model without a colours.json still scores the image vector alone.

## The stone in the photo (2026-12-26, results/framing/RESULT.md)
- The camera sends only what stands in the frame. Uploads go in whole. Crop on the result screen opens the photo again to move and zoom; the scan keeps its label and tests.
- `look` in `app/model/core.mjs` finds the stone in the patches of the image model (`stoneMask`), looks again from closer by when it is small, and averages only its patches. The library's vectors still come from `embed` on the whole photo.
- No photo is refused any more, except one of a single colour (covered lens). "Too small", "Blurry", "Too dark", "Too bright" and "Glare" are shown beside the answer.
- `full` on a scan or find is the id of its photo in full size (up to 1600 px) in `rockid-photos`; `photo` stays the 560 px one for the lists. The backup has both. Finds saved before have only the small one.

## Trained classifier (2026-12-26, results/classifier/RESULT.md)
- `app/model/classifier.json` weighs in after the photo match and before the colours (`Classifier`, `blend` in `app/model/core.mjs`, mirrored in `services/identifier/classifier.py`). build-model trains it (`services/model/classifier.py`, needs requirements-train.txt) and then calibrates with the photo's own collection left out.
- It has one class for "other" types. `max_other` in config.json is the share of it above which the answer is "No match"; `ood_similarity` is the similarity below which it is too. There is no `no_match` any more.
- `data_manifests/private/views.i8/.json`: vectors of 24,372 further views to train on: the stone alone (`stone`), stones put on photos of ground (`ground`), and whole photos of types that are not live (`whole`). When a type goes live its stone and ground views count for it and its whole photos are skipped, since the library has them; `KIND_OF` lists kinds of a live type that are not "other". Make the views with `tools/views/`, then the file with the `views` command.
- `common` in features.csv (1 to 5) gives common types a mild lead. A new type needs a value.
- Right on library photos is not right on a phone: test a change on real phone photos and on stones put on ground too (results/classifier/RESULT.md).
- It must hold exactly the types of the library (tests/test_classifier.py), so a release of a type needs a new training. Only Marko's approval of 2026-12-26 allows training on the CC BY, CC BY-SA and uploaded photos, for this classifier alone (DECISIONS.md).
- Model v13 = the vectors and colours of v12 with the classifier; v14 = the same library, the classifier trained on the views too. compare-model still scores without it.

## Teaching collection and GeoDIL photos (2026-12-31, results/teaching_photos/RESULT.md)
- `reference.csv` has 8,359 rows: 937 new ones, all CC0, of the Smithsonian's teaching collection (`Smithsonian NMNH Education and Outreach`), GeoDIL and four shale photos.
- `data_manifests/held_back.csv` lists reviewed photos of live types that stay out of the app's model; `services/model/released.py` skips them. Take a photo off the list and build the model to use it.
- Model v15 = v14 with 205 more photos (4,967 in all). The library was put together from vectors measured before, not by a build-model run.
