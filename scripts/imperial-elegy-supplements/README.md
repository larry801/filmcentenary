# Supplemental card scans

Original card scans for the three faces the `Imperial Elegy 1.1.0-beta.4.vmod`
archive omits or mis-slots:

- `action-021.jpg` — Action Card #21 *National Railroad* (module slot 21 repeats card 27)
- `action-082.jpg` — Action Card #82 *Wilhelm II* (module slot 81 points at card 81)
- `goal-FR-22.png` — French National Goal #22 *Peace in Our Time* (missing from the module)

These files are committed source inputs to `scripts/extract-imperial-elegy.py`,
which copies them byte-for-byte to `public/imperial-elegy/cards/` and records
their checksums in `manifest.json`. The goal scan was converted losslessly from
the supplied JPEG to PNG to match the existing goal-card extension.
