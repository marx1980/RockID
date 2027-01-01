# Baseline: onnx-community/dinov2-small (q8), specimen-balanced k-NN + classifier + colours

Date 2026-12-31 · reference photos 4967 · challenge cases 189 (not embedded: 0)

Challenge photos come from photographers, specimens and source pages absent from the reference set.

## Shortlist (ignores the app's confidence verdict)

| metric | value |
|---|---|
| ranked_top1 | 0.593 |
| ranked_top3 | 0.820 |
| category_accuracy | 0.921 |

## Committed answers (verdict = identified)

| metric | value |
|---|---|
| coverage | 0.180 |
| selective_accuracy | 0.912 |
| confident_error_rate | 0.088 |
| top1 | 0.164 |
| top3 | 0.175 |
| macro_f1 | 0.237 |
| ece | 0.238 |

Verdicts: {'identified': 34, 'uncertain': 146, 'unknown': 9}. Thresholds calibrated on reference leave-one-collection-out; challenge scored once.

| class | recall@1 (committed) |
|---|---|
| min.azurite | 0.25 |
| min.biotite | 0.00 |
| min.calcite | 0.07 |
| min.fluorite | 0.17 |
| min.gypsum | 0.08 |
| min.hematite | 0.00 |
| min.k-feldspar | 0.13 |
| min.magnetite | 0.00 |
| min.malachite | 0.11 |
| min.muscovite | 0.25 |
| min.pyrite | 0.40 |
| min.quartz | 0.20 |
| rock.basalt | 0.15 |
| rock.gneiss | 0.30 |
| rock.granite | 0.00 |
| rock.limestone | 0.00 |
| rock.quartzite | 0.00 |
| rock.sandstone | 0.45 |
| rock.slate | 0.33 |
