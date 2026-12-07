# Mock UI

A clickable prototype of the product, built to decide which metrics and chart forms
make Pack v0. **Published:** https://claude.ai/artifact/U3U8ZkRTzHhts73U7tvQ6G

```
extract.py    aggregates mock-data/ into the figures the views need -> data.json
data.json     ~13 KB of aggregates
index.html    the prototype; data.json is inlined at build time
```

Rebuild after regenerating the dataset:

```bash
python3 mock-ui/extract.py          # rewrites data.json
# then re-inline data.json into index.html's <script id="d"> block
```

## Why it exists

Not a demo. Two features make it a review tool rather than a showcase:

- **Spec overlay** annotates every panel with its temporal semantics, aggregation,
  sources and the reason for its chart form, so a metric can be judged on what it
  costs rather than how it looks.
- **Open questions** is a view, not a footnote: six decisions with clickable
  options, persisted per-browser.

## Every figure is computed

Nothing is typed in by hand. `extract.py` reads the generated dataset, which means
the prototype shows the real shape of the data — the planted findings included. It
also has to parse defensively, because the dataset deliberately contains one
impossible date and one column-shifted row.

## Known weakness

The price-book versus P&L margin comparison lands the two figures about a point
apart, which demonstrates nothing. The ledger carries materials but not fully
loaded labour, so this is a generator calibration gap rather than a finding. It is
marked "thin / approximate" in the spec overlay rather than presented as a result.
