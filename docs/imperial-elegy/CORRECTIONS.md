# Module corrections and reconstructions

The supplied archive is `Imperial Elegy 1.1.0-beta.4.vmod` (VASSAL 3.7.26). Its card slots
contain production errors; the living playbook and the printed faces take precedence. Every
correction below is also recorded in code so it cannot silently regress.

## 1. Wilhelm II is card 82, not card 81

The module has **no face image for Wilhelm II**: its `CardSlot` points at
`Action Card 81_result.jpg`, the image `Conquest of Central Asia` already uses. The saved
deck placement (that card in the 1870s, Wilhelm II in the 1880s) matches the playbook's
`#81 Conquest of Central Asia` / `#82 Wilhelm II`.

Reconstruction: card number **82**, **2 CP**, **mandatory** event, **1880s** deck entry,
effect "remove **Otto von Bismarck** (GE home card `#1`) from the game, then remove
Wilhelm II itself after play". It is a **text card** (`constant/cards.data.ts`,
`correction` field) and publishes no face image.

## 2. French National Goal 22 is missing from the module

The archive holds French goals 17–21 and 23–24 but not 22, the playbook's **Peace in Our
Time** (3 VP: the Great War does not occur). It is restored in `constant/goals.ts` with the
other "Peace in Our Time" goals, in the 49-card inventory, with no face image: a text goal.

## 3. Card 21 has no face image

`Action Card 21_result.jpg` duplicates card **27** (*Foreign Investment*): its printed
corner number is 27 and the module holds a second slot for 27, so the real card 21,
*National Railroad*, is absent. The playbook describes improved transportation raising
industrial output, so it is reconstructed as a 2 CP event — "Increase your industry by 1;
this does not count as the one card spent to industrialize" — with the reconstruction in
the card's `correction` field and a text card face.

## 4. UK player display

The archive contains both `Playerboard UK.jpg` and `Playerboard UK.png`; the module selects
**`Playerboard UK.png`**, which the extraction script publishes and the older JPG is
ignored.

## 5. Decade entry cross-check

Cards are placed by image slot in the saved game, and slot 21 is mislabelled, so the script
records that placement in `data/generated/deck-entry.json`; the game uses printed decades:

| Cards | Deck entry |
| --- | --- |
| 13–70 | 1850s |
| 71–81 | 1870s |
| 82–91 | 1880s |
| 92–99 | 1890s |
| 100–112 | 1900s |

This yields the expected campaign deck growth (rules 10.1): 58 cards initially, then 11, 10,
8 and 13 added at the start of the 1870s, 1880s, 1890s and 1900s turns.

## 6. Card face text

Card faces are 247×385 in the module. OCR at 5× located and cross-checked text, but every
card's English text was read against the artwork, so OCR typos are not retained; cards 95
and 112 genuinely share the printed citizenship/rights template.

## 7. National Goal pool

Austria-Hungary has nine National Goals; #31 *Precarious Position* is only available in the
1870 and 1880 scenarios (rules 2.4 and the playbook), so it stays in the inventory and in
`GOALS` (49 cards) but is excluded from `CAMPAIGN_GOALS` (48) and the campaign draw pools.

## 8. Cards 21 and 82 have no bot box

Rule 9.2 prints a 2×3 BOT BOX (GE/UK, FR/AU, RU/OT) under the CP value of some action
cards; see `BOT_BOX` in `constant/cards.data.ts` (32 cards). Cards **21** *National
Railroad* and **82** *Wilhelm II* print **no** bot box, so neither appears there and no bot
auto-plays them. Their module slots lack a face too, so the absence was checked against the
print data; card 21's slot holds a duplicate of card 27, whose box (**RU**, **OT**) must not
be borrowed.
