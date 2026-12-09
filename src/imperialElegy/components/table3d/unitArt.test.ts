/**
 * Unit faces: every counter a stack can produce must resolve to a file the
 * extraction script actually published, a two-step counter must flip to its
 * printed back, and the reserve army must carry the module's badge.
 */
import {existsSync} from "fs";
import {join} from "path";
import {POWER_KEYS} from "../boardHelpers";
import type {UnitKind} from "../../types";
import {unitFaceArt} from "./unitArt";

const KINDS: UnitKind[] = [
  "army", "reserveArmy", "eliteCorps", "expeditionary", "squadron", "dreadnought",
];

/** A published face's path on disk, from the URL the scene is given. */
const published = (url: string): string =>
  join(__dirname, "../../../../public", url.replace(/^\//, ""));

test("every power and kind stands on a published counter face", () => {
  for (const power of POWER_KEYS) {
    for (const kind of KINDS) {
      const art = unitFaceArt(power, kind, false);
      expect(art).not.toBeNull();
      expect(art!.url).toMatch(/^\/imperial-elegy\/units\/[A-Z]{2}-[A-Za-z]+-full\.png$/);
      expect(existsSync(published(art!.url))).toBe(true);
    }
  }
});

test("a reduced counter shows the module's back, and a one-step counter does not", () => {
  for (const power of POWER_KEYS) {
    for (const kind of KINDS) {
      const front = unitFaceArt(power, kind, false)!;
      const back = unitFaceArt(power, kind, true)!;
      const steps = kind === "eliteCorps" || kind === "expeditionary" ? 1 : 2;
      if (steps === 1) expect(back.url).toBe(front.url);
      else {
        expect(back.url).not.toBe(front.url);
        expect(back.url).toMatch(/-reduced\.png$/);
        expect(existsSync(published(back.url))).toBe(true);
      }
    }
  }
});

test("only a reserve army wears the reserve badge", () => {
  expect(unitFaceArt("GE", "reserveArmy", false)!.badge).toBe("/imperial-elegy/units/reserve-badge.jpg");
  for (const kind of KINDS.filter((entry) => entry !== "reserveArmy")) {
    expect(unitFaceArt("GE", kind, false)!.badge).toBeUndefined();
  }
});

test("a naval counter keeps the printed 200 x 120 proportions", () => {
  expect(unitFaceArt("UK", "squadron", false)!.aspect).toBeCloseTo(200 / 120);
  expect(unitFaceArt("UK", "dreadnought", false)!.aspect).toBeCloseTo(200 / 120);
  expect(unitFaceArt("UK", "army", false)!.aspect).toBe(1);
  expect(unitFaceArt("UK", "eliteCorps", false)!.aspect).toBe(1);
});

test("an owner the module prints no counter for has no face", () => {
  expect(unitFaceArt("IT", "army", false)).toBeNull();
  expect(unitFaceArt("Bavaria", "army", false)).toBeNull();
});

test("the UK's British, 1st, Indian and CW armies use their printed faces", () => {
  const first = unitFaceArt("UK", "army", false, "first")!;
  const indian = unitFaceArt("UK", "army", false, "indian")!;
  const cw = unitFaceArt("UK", "army", false, "cw")!;
  const british = unitFaceArt("UK", "army", false, "british")!;
  expect(first.url).toBe("/imperial-elegy/units/UK-armyFirst-full.png");
  expect(indian.url).toBe("/imperial-elegy/units/UK-armyIndian-full.png");
  expect(cw.url).toBe("/imperial-elegy/units/UK-armyCw-full.png");
  expect(british.url).toBe("/imperial-elegy/units/UK-army-full.png");
  for (const art of [first, indian, cw, british]) {
    expect(existsSync(published(art.url))).toBe(true);
  }
  // The module has no reduced backs for the three special counters: the scene
  // keeps the front and draws the band over it.
  expect(unitFaceArt("UK", "army", true, "indian")!.url).toBe(indian.url);
  expect(unitFaceArt("UK", "army", true, "indian")!.reduced).toBe(false);
  expect(unitFaceArt("UK", "army", true, "british")!.reduced).toBe(true);
});

test("the Ottoman Turkish and Arab armies use their printed faces", () => {
  const turkish = unitFaceArt("OT", "army", false, "turkish")!;
  const arab = unitFaceArt("OT", "army", false, "arab")!;
  expect(turkish.url).toBe("/imperial-elegy/units/OT-army-full.png");
  expect(arab.url).toBe("/imperial-elegy/units/OT-armyArab-full.png");
  expect(existsSync(published(arab.url))).toBe(true);
  // No printed reduced back for the Arab face: the scene keeps the front and
  // draws the band over it.
  expect(unitFaceArt("OT", "army", true, "arab")!.url).toBe(arab.url);
  expect(unitFaceArt("OT", "army", true, "arab")!.reduced).toBe(false);
});

test("the colonial EF falls back to the power's expeditionary counter", () => {
  const colonial = unitFaceArt("FR", "eliteColonialEf", false)!;
  expect(colonial.url).toBe("/imperial-elegy/units/FR-colonialEf-full.png");
  const generic = unitFaceArt("AU", "eliteColonialEf", false)!;
  expect(generic.url).toBe("/imperial-elegy/units/AU-ef-full.png");
});
