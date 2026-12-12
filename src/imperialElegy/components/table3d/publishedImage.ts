/**
 * Published images decoded once per page: the printed map scans, the player
 * displays, the influence chart and the counter faces all arrive through this
 * cache.  A failure resolves to null instead of rejecting, so a caller can keep
 * the drawn stand-in it painted first.  Decoding before the promise resolves
 * keeps the 4096 sheet from decoding on the main thread at the moment it lands.
 */
const pending = new Map<string, Promise<HTMLImageElement | null>>();

export const loadPublishedImage = (url: string): Promise<HTMLImageElement | null> => {
  const cached = pending.get(url);
  if (cached !== undefined) return cached;
  const request = new Promise<HTMLImageElement | null>((resolve) => {
    const image = new Image();
    image.decoding = "async";
    image.onload = () => {
      if (typeof image.decode === "function") {
        void image.decode().then(() => resolve(image), () => resolve(image));
        return;
      }
      resolve(image);
    };
    image.onerror = () => {
      // Do not poison the cache: a mount after a transient failure may retry.
      pending.delete(url);
      resolve(null);
    };
    image.src = url;
  });
  pending.set(url, request);
  return request;
};
