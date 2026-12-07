# Virgin Queen documentation

This directory indexes the docs for the Virgin Queen implementation under
`src/virginQueen/`. **`VIRGIN_QUEEN.md` at the repo root stays the source of
truth for implementation status and rules**; this file is navigation only, so
the two never drift apart.

## Entry points

- Online: `/virginQueen`
- Local hotseat: `/localVQ` (scenarios and player counts)
- Two-player tutorial: `/localVQ/tutorial`

## Document map

| Doc | Audience | Answers |
| --- | --- | --- |
| [`../../VIRGIN_QUEEN.md`](../../VIRGIN_QUEEN.md) | everyone | what is implemented, deviations, code layout, audit history |
| [`../VQ_RULES_EXTRACTION.md`](../VQ_RULES_EXTRACTION.md) | implementers, reviewers | rule clause numbers and thresholds (2024 Living Rules) |
| [`BOARD_UI.md`](BOARD_UI.md) | frontend | UI contract: tokens, layout, selectors/ARIA, test map |
| [`../vq-negotiation.md`](../vq-negotiation.md) | implementers | the negotiation table (9.1) design and privacy rules |
| [`../vq-invariant-property-tests.md`](../vq-invariant-property-tests.md) | testers | invariant/property testing design and rule mapping |
| [`../qa/vq-hotseat-summary.md`](../qa/vq-hotseat-summary.md) | maintainers | ten rounds of hotseat QA findings and open items |
| [`../../src/virginQueen/data/README.md`](../../src/virginQueen/data/README.md) | data maintainers | official scenario/card data sources and limits |
| [`../../tools/vq-sim/README.md`](../../tools/vq-sim/README.md) | testers | running the seeded self-play harness |

## Reading order

- New to the game: the root `VIRGIN_QUEEN.md` intro, then §二 已实现规则.
- New implementer: §二 → `VQ_RULES_EXTRACTION.md` for the clause, then
  `BOARD_UI.md` before touching the board.
- Reviewer/auditor: §四 未实现 / 有意简化, `vq-hotseat-summary.md`, then the
  §七 audit table and `git log`.
- Frontend work: `BOARD_UI.md` (it is the contract the Jest and Playwright
  suites rely on).

## Conventions

- Rule numbers always come from `VQ_RULES_EXTRACTION.md`, which in turn cites
  the 2024 Living Rules.
- Implementation status lives in `VIRGIN_QUEEN.md` §二/§四 — do not duplicate
  it in the satellite docs; link instead.
- The official rulebook, scenario book, errata, reference card and tutorial
  PDFs are kept in the repo root.
