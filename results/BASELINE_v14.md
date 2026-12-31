# Baseline: onnx-community/dinov2-small (q8), specimen-balanced k-NN + classifier + colours

Date 2026-12-31 · reference photos 4762 · challenge cases 189 (not embedded: 0)

Challenge photos come from photographers, specimens and source pages absent from the reference set.

## Shortlist (ignores the app's confidence verdict)

| metric | value |
|---|---|
| ranked_top1 | 0.582 |
| ranked_top3 | 0.820 |
| category_accuracy | 0.905 |

## Committed answers (verdict = identified)

| metric | value |
|---|---|
| coverage | 0.206 |
| selective_accuracy | 0.821 |
| confident_error_rate | 0.179 |
| top1 | 0.169 |
| top3 | 0.196 |
| macro_f1 | 0.244 |
| ece | 0.188 |

Verdicts: {'identified': 39, 'uncertain': 143, 'unknown': 7}. Thresholds calibrated on reference leave-one-collection-out; challenge scored once.

| class | recall@1 (committed) |
|---|---|
| min.azurite | 0.25 |
| min.biotite | 0.00 |
| min.calcite | 0.07 |
| min.fluorite | 0.08 |
| min.gypsum | 0.08 |
| min.hematite | 0.00 |
| min.k-feldspar | 0.09 |
| min.magnetite | 0.00 |
| min.malachite | 0.11 |
| min.muscovite | 0.50 |
| min.pyrite | 0.40 |
| min.quartz | 0.20 |
| rock.basalt | 0.23 |
| rock.gneiss | 0.30 |
| rock.granite | 0.00 |
| rock.limestone | 0.00 |
| rock.quartzite | 0.00 |
| rock.sandstone | 0.45 |
| rock.slate | 0.33 |
