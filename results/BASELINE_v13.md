# Baseline: onnx-community/dinov2-small (q8), specimen-balanced k-NN + classifier + colours

Date 2026-12-26 · reference photos 4762 · challenge cases 189 (not embedded: 0)

Challenge photos come from photographers, specimens and source pages absent from the reference set.

## Shortlist (ignores the app's confidence verdict)

| metric | value |
|---|---|
| ranked_top1 | 0.593 |
| ranked_top3 | 0.831 |
| category_accuracy | 0.931 |

## Committed answers (verdict = identified)

| metric | value |
|---|---|
| coverage | 0.243 |
| selective_accuracy | 0.870 |
| confident_error_rate | 0.130 |
| top1 | 0.212 |
| top3 | 0.228 |
| macro_f1 | 0.279 |
| ece | 0.162 |

Verdicts: {'identified': 46, 'uncertain': 131, 'unknown': 12}. Thresholds calibrated on reference leave-one-collection-out; challenge scored once.

| class | recall@1 (committed) |
|---|---|
| min.azurite | 0.38 |
| min.biotite | 0.00 |
| min.calcite | 0.13 |
| min.fluorite | 0.25 |
| min.gypsum | 0.15 |
| min.hematite | 0.00 |
| min.k-feldspar | 0.17 |
| min.magnetite | 0.00 |
| min.malachite | 0.22 |
| min.muscovite | 0.50 |
| min.pyrite | 0.40 |
| min.quartz | 0.00 |
| rock.basalt | 0.31 |
| rock.gneiss | 0.30 |
| rock.granite | 0.00 |
| rock.limestone | 0.00 |
| rock.quartzite | 0.00 |
| rock.sandstone | 0.45 |
| rock.slate | 0.33 |
