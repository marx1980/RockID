# Baseline: onnx-community/dinov2-small (q8), specimen-balanced k-NN

Date 2026-12-23 · reference photos 7422 · challenge cases 135 (not embedded: 0)

Challenge photos come from photographers, specimens and source pages absent from the reference set.

## Shortlist (ignores the app's confidence verdict)

| metric | value |
|---|---|
| ranked_top1 | 0.356 |
| ranked_top3 | 0.504 |
| category_accuracy | 0.793 |

## Committed answers (verdict = identified)

| metric | value |
|---|---|
| coverage | 0.126 |
| selective_accuracy | 0.941 |
| confident_error_rate | 0.059 |
| top1 | 0.119 |
| top3 | 0.126 |
| macro_f1 | 0.118 |
| ece | 0.318 |

Verdicts: {'identified': 17, 'uncertain': 105, 'unknown': 13}. Thresholds calibrated on reference leave-one-specimen-out; challenge scored once.

| class | recall@1 (committed) |
|---|---|
| min.biotite | 0.00 |
| min.magnetite | 0.00 |
| min.muscovite | 0.06 |
| rock.basalt | 0.00 |
| rock.chert | 0.09 |
| rock.gneiss | 0.00 |
| rock.granite | 0.42 |
| rock.limestone | 0.00 |
| rock.marble | 0.29 |
| rock.quartzite | 0.00 |
| rock.sandstone | 0.00 |
