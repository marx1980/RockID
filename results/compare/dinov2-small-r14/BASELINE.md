# Baseline: onnx-community/dinov2-small (q8), specimen-balanced k-NN

Date 2026-12-23 · reference photos 7422 · challenge cases 189 (not embedded: 0)

Challenge photos come from photographers, specimens and source pages absent from the reference set.

## Shortlist (ignores the app's confidence verdict)

| metric | value |
|---|---|
| ranked_top1 | 0.307 |
| ranked_top3 | 0.619 |
| category_accuracy | 0.815 |

## Committed answers (verdict = identified)

| metric | value |
|---|---|
| coverage | 0.026 |
| selective_accuracy | 0.800 |
| confident_error_rate | 0.200 |
| top1 | 0.021 |
| top3 | 0.021 |
| macro_f1 | 0.031 |
| ece | 0.269 |

Verdicts: {'identified': 5, 'uncertain': 167, 'unknown': 17}. Thresholds calibrated on reference leave-one-specimen-out; challenge scored once.

| class | recall@1 (committed) |
|---|---|
| min.azurite | 0.00 |
| min.biotite | 0.00 |
| min.calcite | 0.00 |
| min.fluorite | 0.00 |
| min.gypsum | 0.08 |
| min.hematite | 0.00 |
| min.k-feldspar | 0.00 |
| min.magnetite | 0.00 |
| min.malachite | 0.00 |
| min.muscovite | 0.00 |
| min.pyrite | 0.10 |
| min.quartz | 0.00 |
| rock.basalt | 0.15 |
| rock.gneiss | 0.00 |
| rock.granite | 0.00 |
| rock.limestone | 0.00 |
| rock.quartzite | 0.00 |
| rock.sandstone | 0.00 |
| rock.slate | 0.00 |
