# Baseline: onnx-community/dinov2-small (q8), specimen-balanced k-NN

Date 2026-12-25 · reference photos 4762 · challenge cases 189 (not embedded: 0)

Challenge photos come from photographers, specimens and source pages absent from the reference set.

## Shortlist (ignores the app's confidence verdict)

| metric | value |
|---|---|
| ranked_top1 | 0.450 |
| ranked_top3 | 0.751 |
| category_accuracy | 0.894 |

## Committed answers (verdict = identified)

| metric | value |
|---|---|
| coverage | 0.090 |
| selective_accuracy | 0.706 |
| confident_error_rate | 0.294 |
| top1 | 0.063 |
| top3 | 0.079 |
| macro_f1 | 0.095 |
| ece | 0.227 |

Verdicts: {'identified': 17, 'uncertain': 151, 'unknown': 21}. Thresholds calibrated on reference leave-one-specimen-out; challenge scored once.

| class | recall@1 (committed) |
|---|---|
| min.azurite | 0.00 |
| min.biotite | 0.00 |
| min.calcite | 0.00 |
| min.fluorite | 0.00 |
| min.gypsum | 0.15 |
| min.hematite | 0.00 |
| min.k-feldspar | 0.04 |
| min.magnetite | 0.00 |
| min.malachite | 0.00 |
| min.muscovite | 0.12 |
| min.pyrite | 0.20 |
| min.quartz | 0.10 |
| rock.basalt | 0.15 |
| rock.gneiss | 0.20 |
| rock.granite | 0.00 |
| rock.limestone | 0.00 |
| rock.quartzite | 0.00 |
| rock.sandstone | 0.09 |
| rock.slate | 0.00 |
