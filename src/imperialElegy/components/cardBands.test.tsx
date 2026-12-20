/**
 * The printed grey paragraphs and the dark play-condition band on the vector
 * card face.  All assertions are SSR (`renderToStaticMarkup`), so the server
 * path is covered; the data invariants keep `clauses` in step with `text`.
 */
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {CardFace} from "./CardFace";
import {ACTION_CARDS, GREAT_WAR_CARDS, HOME_CARDS, PRINT_BANDS} from "../constant/cards.data";
import {CARD_BY_ID} from "../engine/deck";
import type {CardDef} from "../constant/cards";

const card = (id: string): CardDef => {
  const found = CARD_BY_ID[id];
  if (found === undefined) throw new Error(`unknown card ${id}`);
  return found;
};

const render = (id: string, locale: "en" | "zh_CN" = "en"): string =>
  renderToStaticMarkup(React.createElement(CardFace, {locale, card: card(id), showTranslation: false}));

/** React escapes text nodes; compare against the decoded markup. */
const plain = (html: string): string => html
  .replace(/&quot;/g, '"')
  .replace(/&#x27;/g, "'")
  .replace(/&#39;/g, "'")
  .replace(/&lt;/g, "<")
  .replace(/&gt;/g, ">")
  .replace(/&amp;/g, "&");

/**
 * The visible text of the markup: tags dropped to spaces, so a phrase wrapped
 * across `<tspan>`s still reads as one sentence.
 */
const textOf = (html: string): string =>
  plain(html).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

const ALL_CARDS = [...ACTION_CARDS, ...HOME_CARDS, ...GREAT_WAR_CARDS];

const norm = (text: string): string => text.replace(/\s+/g, " ").trim();
/** The flat text lowercased with a leading printed "OR " removed. */
const comparable = (text: string): string => norm(text).replace(/^OR /, "").toLowerCase();

describe("CardFace · printed grey paragraphs", () => {
  test("A065 draws its two halves, the second on a shaded band and before the condition band", () => {
    const html = plain(render("IE-A065"));
    const text = textOf(html);

    expect(html.match(/class="ie-card-clause"/g)).toHaveLength(1);
    expect(html.match(/ie-card-clause-grey/g)).toHaveLength(1);
    expect(text).toContain("Decrease the value of a pacification marker by 1");
    expect(text).toContain("flip a rebel army from reduced to full strength");
    // The white half precedes the grey one, which precedes the bottom band.
    expect(text.indexOf("Decrease the value of a pacification marker"))
      .toBeLessThan(text.indexOf("flip a rebel army from reduced"));
    expect(html.indexOf("ie-card-clause-grey"))
      .toBeLessThan(html.indexOf("ie-card-play-note"));
  });

  test("A048 keeps the option text plain and the stability clause grey", () => {
    const html = plain(render("IE-A048"));
    const text = textOf(html);

    expect(html.match(/ie-card-clause-grey/g)).toHaveLength(1);
    expect(text).toContain("Decrease Austrian stability by 1.");
    expect(text.indexOf("choose one of the following options"))
      .toBeLessThan(text.indexOf("Decrease Austrian stability by 1."));
  });

  test("A095 and A112 print the rights half as the shaded paragraph", () => {
    for (const id of ["IE-A095", "IE-A112"]) {
      const html = plain(render(id));
      const text = textOf(html);
      expect(html.match(/ie-card-clause-grey/g)).toHaveLength(1);
      expect(text).toContain("Austria-Hungary grants full citizenship");
      expect(text).toContain("Austria-Hungary grants rights to a nationality.");
      expect(text.indexOf("grants full citizenship"))
        .toBeLessThan(text.indexOf("grants rights to a nationality."));
    }
  });

  test("a card without printed bands draws one plain paragraph and no note band", () => {
    const html = plain(render("IE-A029"));

    expect(html.match(/class="ie-card-clause"/g)).toHaveLength(1);
    expect(html).not.toContain("ie-card-clause-grey");
    expect(html).not.toContain("ie-card-play-note");
    // The thin footer rule stays for a card with no printed condition band.
    expect(html).toMatch(/<path d="M18 \d+H282"/);
  });

  test("the Chinese face draws the Chinese band text", () => {
    const text = textOf(render("IE-A048", "zh_CN"));

    expect(text).toContain("奥地利稳定 -1。");
    expect(text).toContain("掷 4+ 成功");
    expect(text).not.toContain("Decrease Austrian stability");
  });
});

describe("CardFace · printed play-condition band", () => {
  test("A065 prints its condition in the dark band, with the number in its corner", () => {
    const html = plain(render("IE-A065"));

    expect(html).toContain("ie-card-play-note");
    expect(textOf(html)).toContain("Play prior to a pacification roll.");
    // The number sits inside the band rather than on the thin footer rule.
    const band = html.slice(html.indexOf("ie-card-play-note"));
    expect(band).toContain(">65<");
    expect(band).toContain('fill="#4b3f2c"');
    // No thin footer rule on a card that prints the bottom band.
    expect(html).not.toMatch(/<path d="M18 \d+H282"/);
  });

  test("A021 prints its OT exclusion band", () => {
    expect(textOf(render("IE-A021"))).toContain("Cannot be played by OT.");
  });

  test("A105 prints the mandatory-response band", () => {
    expect(textOf(render("IE-A105"))).toContain("MUST be played as a response card if the WTT increases.");
  });

  test("a Great War card prints its band too", () => {
    expect(textOf(render("IE-GW-02"))).toContain("Cannot be played on GW turn 0.");
    expect(textOf(render("IE-GW-06"))).toContain("Play when a player is forced to retreat out of a space.");
  });

  test("the Chinese face draws the Chinese condition band", () => {
    const text = textOf(render("IE-A021", "zh_CN"));

    expect(text).toContain("奥斯曼不可打出。");
    expect(text).not.toContain("Cannot be played by OT.");
  });
});

describe("printed bands · errata", () => {
  test("A053 Powder Keg drops the superseded minor-power OR band", () => {
    // The 2026-03-20 errata removed the grey minor-power branch; the face
    // still prints the corrected rebels-only event, with no shaded paragraph.
    const html = plain(render("IE-A053"));

    expect(html).not.toContain("ie-card-clause-grey");
    expect(textOf(html)).not.toContain("Choose an independent Balkan minor power");
    expect(textOf(html)).toContain("Place 2 rebel armies in OT controlled spaces");
  });

  test("A100 keeps its printed second half, which the engine still resolves", () => {
    const html = plain(render("IE-A100"));

    expect(html.match(/ie-card-clause-grey/g)).toHaveLength(1);
    expect(textOf(html)).toContain("gives Macedonia to Greece, Bulgaria, Serbia or the Ottomans");
  });

  test("A096's band carries the errata's Japan-control clause", () => {
    expect(textOf(render("IE-A096")))
      .toContain("Playable after Meiji Restoration and if Japan is not controlled by another player.");
  });
});

describe("printed bands · data invariants", () => {
  test("every clause is bilingual, non-empty and contained in the flat text", () => {
    for (const card of ALL_CARDS) {
      if (card.clauses === undefined) continue;
      expect(card.clauses.length).toBeGreaterThan(1);
      for (const clause of card.clauses) {
        expect(clause.text.trim().length).toBeGreaterThan(0);
        expect(clause.textZh.trim().length).toBeGreaterThan(0);
        // The clauses are the same transcription split at the printed
        // paragraph breaks, so joining them may not invent text.  A056 and
        // A096's errata bands rephrase the flat text, so they are exempt.
        if (card.id === "IE-A056" || card.id === "IE-A096") continue;
        expect(comparable(card.text)).toContain(comparable(clause.text));
      }
    }
  });

  test("every play note is bilingual and non-empty", () => {
    for (const card of ALL_CARDS) {
      if (card.playNote === undefined) continue;
      expect(card.playNote.text.trim().length).toBeGreaterThan(0);
      expect(card.playNote.textZh.trim().length).toBeGreaterThan(0);
    }
  });

  test("clauses never default-shade; grey is opt-in", () => {
    for (const card of ALL_CARDS) {
      for (const clause of card.clauses ?? []) {
        expect(["grey", "plain", undefined]).toContain(clause.shade);
      }
    }
  });

  test("A053 is the only card whose printed grey band is withheld", () => {
    expect(card("IE-A053").clauses).toBeUndefined();
    expect(card("IE-A053").playNote).toBeUndefined();
  });

  test("every band belongs to a real card and reaches its definition", () => {
    for (const [id, band] of Object.entries(PRINT_BANDS)) {
      const defined = CARD_BY_ID[id];
      expect({id, defined: defined !== undefined}).toEqual({id, defined: true});
      expect(defined!.clauses).toEqual(band.clauses);
      expect(defined!.playNote).toEqual(band.playNote);
    }
    // Nothing leaks in the other direction: a card with a band is in the map.
    for (const listed of ALL_CARDS) {
      if (listed.clauses === undefined && listed.playNote === undefined) continue;
      expect({id: listed.id, listed: PRINT_BANDS[listed.id] !== undefined}).toEqual({id: listed.id, listed: true});
    }
  });
});
