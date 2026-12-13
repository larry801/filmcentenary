import type {VQGame} from "./constant/general";

export const confirmReviews = (clients: {getState(): {G: VQGame} | null; moves: Record<string, (...args: unknown[]) => void>}[]) => {
    for (let count = 0; count < 150; count++) {
        const review = clients[0].getState()!.G.settlementReviews?.[0];
        if (!review) return;
        const seat = review.seats.find(owner => !review.confirmed.includes(owner));
        if (!seat || !clients[Number(seat)]) throw new Error(`No client for ${review.id} seat ${seat}`);
        clients[Number(seat)].moves.confirmSettlement(review.id, review.revision);
    }
    throw new Error("Review did not advance");
};
