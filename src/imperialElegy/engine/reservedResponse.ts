import type {CardId} from "../types";

/**
 * Private "reserve this response for its printed window" bookkeeping.
 *
 * A54/A41/A98 (and the other response cards) print "playable at the start of
 * [power]'s impulse", but the action deck can put them in any hand, and the
 * impulse holder may be another seat. Without a reservation the holder has to
 * race the acting player's first click to answer a window that closes the
 * moment the impulse is spent (`moves.ts#responseWindowFor`). A reservation
 * lets the holder commit privately; the engine settles it at the window.
 *
 * Stored as a comma-separated card list on the holder's own `flags` bag, which
 * is private by rule (`privacy.ts` keeps it out of opponents' views). This
 * module is a leaf (types only) so `deck.ts#discardCard` can clear a
 * reservation without importing `moves.ts`.
 */
export const RESERVED_RESPONSES_FLAG = "reservedResponses";

/** The cards this holder has reserved, in insertion order. */
export const reservedResponseList = (flags: Record<string, number | boolean | string> | undefined): CardId[] =>
  String(flags?.[RESERVED_RESPONSES_FLAG] ?? "").split(",").filter(Boolean) as CardId[];

/** True when `cardId` is reserved by this holder. */
export const isReservedResponse = (
  flags: Record<string, number | boolean | string> | undefined,
  cardId: CardId,
): boolean => reservedResponseList(flags).includes(cardId);

const writeReserved = (
  flags: Record<string, number | boolean | string>,
  cards: readonly CardId[],
): void => {
  if (cards.length === 0) delete flags[RESERVED_RESPONSES_FLAG];
  else flags[RESERVED_RESPONSES_FLAG] = cards.join(",");
};

/** Reserve `cardId`; returns false when it was already reserved. */
export const setReservedResponse = (
  flags: Record<string, number | boolean | string>,
  cardId: CardId,
): boolean => {
  const cards = reservedResponseList(flags);
  if (cards.includes(cardId)) return false;
  writeReserved(flags, [...cards, cardId]);
  return true;
};

/** Drop one reservation; returns false when the card was not reserved. */
export const clearReservedResponse = (
  flags: Record<string, number | boolean | string>,
  cardId: CardId,
): boolean => {
  const cards = reservedResponseList(flags);
  if (!cards.includes(cardId)) return false;
  writeReserved(flags, cards.filter((id) => id !== cardId));
  return true;
};

/** Drop every reservation of a card that left its owner's hand (published or not). */
export const clearReservedResponseEverywhere = (
  G: {powers: Record<string, {hand: readonly string[]; flags?: Record<string, number | boolean | string>}>},
  cardId: CardId,
): void => {
  for (const power of Object.values(G.powers)) {
    if (power?.flags === undefined) continue;
    clearReservedResponse(power.flags, cardId);
  }
};
