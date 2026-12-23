# Baseline: onnx-community/dinov2-small (q8), specimen-balanced k-NN

Date 2026-12-23 · reference photos 2841 · challenge cases 189 (not embedded: 0)

Challenge photos come from photographers, specimens and source pages absent from the reference set.

## Shortlist (ignores the app's confidence verdict)

| metric | value |
|---|---|
| ranked_top1 | 0.466 |
| ranked_top3 | 0.762 |
| category_accuracy | 0.889 |

## Committed answers (verdict = identified)

| metric | value |
|---|---|
| coverage | 0.132 |
| selective_accuracy | 0.640 |
| confident_error_rate | 0.360 |
| top1 | 0.085 |
| top3 | 0.111 |
| macro_f1 | 0.122 |
| ece | 0.156 |

Verdicts: {'identified': 25, 'uncertain': 142, 'unknown': 22}. Thresholds calibrated on reference leave-one-specimen-out; challenge scored once.

| class | recall@1 (committed) |
|---|---|
| min.azurite | 0.06 |
| min.biotite | 0.00 |
| min.calcite | 0.00 |
| min.fluorite | 0.08 |
| min.gypsum | 0.15 |
| min.hematite | 0.00 |
| min.k-feldspar | 0.09 |
| min.magnetite | 0.00 |
| min.malachite | 0.00 |
| min.muscovite | 0.25 |
| min.pyrite | 0.20 |
| min.quartz | 0.00 |
| rock.basalt | 0.15 |
| rock.gneiss | 0.20 |
| rock.granite | 0.00 |
| rock.limestone | 0.10 |
| rock.quartzite | 0.00 |
| rock.sandstone | 0.09 |
| rock.slate | 0.00 |
