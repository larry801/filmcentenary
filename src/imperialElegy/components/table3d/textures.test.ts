/**
 * The sheet's two derivatives: every tier the scene can ask for is a file the
 * generator published, and a renderer gets the largest one it can hold.
 */
import {existsSync} from "fs";
import {join} from "path";
import manifest from "../../data/generated/table-textures.json";
import {SHEET_RESOLUTION, SHEET_TEXTURE_URLS, type SheetTier, sheetTier} from "./textures";

/** A published file's path on disk, from the URL the scene is given. */
const published = (url: string): string =>
  join(__dirname, "../../../../public", url.replace(/^\//, ""));

test("a renderer gets the largest sheet derivative it can hold", () => {
  expect(sheetTier(4096)).toBe("large");
  expect(sheetTier(16384)).toBe("large");
  expect(sheetTier(2048)).toBe("small");
  expect(sheetTier(1024)).toBe("small");
});

test("both sheet tiers are published and recorded in the manifest", () => {
  for (const tier of Object.keys(SHEET_TEXTURE_URLS) as SheetTier[]) {
    const url = SHEET_TEXTURE_URLS[tier];
    expect(existsSync(published(url))).toBe(true);
    const entry = manifest.textures.find((texture) => texture.published === url.replace("/imperial-elegy/", ""));
    expect(entry).toBeDefined();
    expect(entry!.width).toBe(SHEET_RESOLUTION[tier]);
  }
});
