# Baseline: onnx-community/dinov2-small (q8), specimen-balanced k-NN + colours

Date 2026-12-26 · reference photos 4762 · challenge cases 189 (not embedded: 0)

Challenge photos come from photographers, specimens and source pages absent from the reference set.

## Shortlist (ignores the app's confidence verdict)

| metric | value |
|---|---|
| ranked_top1 | 0.503 |
| ranked_top3 | 0.767 |
| category_accuracy | 0.899 |

## Committed answers (verdict = identified)

| metric | value |
|---|---|
| coverage | 0.111 |
| selective_accuracy | 0.762 |
| confident_error_rate | 0.238 |
| top1 | 0.085 |
| top3 | 0.095 |
| macro_f1 | 0.116 |
| ece | 0.283 |

Verdicts: {'identified': 21, 'uncertain': 148, 'unknown': 20}. Thresholds calibrated on reference leave-one-specimen-out; challenge scored once.

| class | recall@1 (committed) |
|---|---|
| min.azurite | 0.25 |
| min.biotite | 0.00 |
| min.calcite | 0.00 |
| min.fluorite | 0.08 |
| min.gypsum | 0.15 |
| min.hematite | 0.00 |
| min.k-feldspar | 0.04 |
| min.magnetite | 0.00 |
| min.malachite | 0.00 |
| min.muscovite | 0.12 |
| min.pyrite | 0.20 |
| min.quartz | 0.00 |
| rock.basalt | 0.15 |
| rock.gneiss | 0.20 |
| rock.granite | 0.00 |
| rock.limestone | 0.00 |
| rock.quartzite | 0.00 |
| rock.sandstone | 0.09 |
| rock.slate | 0.00 |
