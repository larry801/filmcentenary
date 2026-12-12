/**
 * The two published sheet derivatives and the tier rule for a renderer.  This
 * module stays free of three.js so the map panel can warm the preview while the
 * lazy table chunk is still loading.
 */
import {loadPublishedImage} from "./publishedImage";

export const SHEET_TEXTURE_URLS = {
  large: "/imperial-elegy/maps/world-table.jpg",
  small: "/imperial-elegy/maps/world-table-small.jpg",
} as const;

export type SheetTier = keyof typeof SHEET_TEXTURE_URLS;

/** The published pixel width of each derivative. */
export const SHEET_RESOLUTION: Record<SheetTier, number> = {large: 4096, small: 1024};

/** The largest derivative a renderer can hold. */
export const sheetTier = (maxTextureSize: number): SheetTier =>
  maxTextureSize >= SHEET_RESOLUTION.large ? "large" : "small";

export const loadSheetImage = (tier: SheetTier): Promise<HTMLImageElement | null> =>
  loadPublishedImage(SHEET_TEXTURE_URLS[tier]);

/**
 * Start the small sheet before the lazy table chunk mounts.  The scene finds the
 * decoded image in the shared cache, so this only moves the request earlier.
 */
export const warmSheetPreview = (): void => {
  void loadSheetImage("small");
};
