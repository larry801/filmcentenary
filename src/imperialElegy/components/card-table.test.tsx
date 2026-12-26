import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import i18n from "../../constant/i18n";
import ImperialElegyCardTable from "./card-table";
import {CardFace} from "./CardFace";
import {ACTION_CARDS} from "../constant/cards.data";

const cardByNumber = (n: number) => ACTION_CARDS.find((card) => card.number === n)!;

describe("Imperial Elegy card table", () => {
    it("offers expandable original images for action cards and goals", () => {
        const html = renderToStaticMarkup(<ImperialElegyCardTable/>);
        expect(html).toContain("原图");
        expect(html).toContain("<details");
        expect(html).toContain("/imperial-elegy/cards/action-");
        expect(html).toContain("/imperial-elegy/cards/goal-GE-01.png");
        expect(html).toContain("/imperial-elegy/cards/action-021.jpg");
        expect(html).toContain("/imperial-elegy/cards/action-082.jpg");
        expect(html).toContain("/imperial-elegy/cards/goal-FR-22.png");
    });

    it("shows the event-removal flag for removeAfterEvent action cards in the table", () => {
        const html = renderToStaticMarkup(<ImperialElegyCardTable/>);
        // A032 carries the printed Remove symbol (`removeAfterEvent: true`).
        expect(cardByNumber(32).removeAfterEvent).toBe(true);
        expect(html).toContain("事件后移出");
        i18n.locale("en");
        try {
            expect(renderToStaticMarkup(<ImperialElegyCardTable/>)).toContain("Remove after event");
        } finally {
            i18n.locale("zh_CN");
        }
    });
});

describe("CardFace · removal marker", () => {
    it("prints the removal marker for removeAfterEvent cards and omits it otherwise", () => {
        expect(renderToStaticMarkup(<CardFace locale="zh_CN" card={cardByNumber(32)}/>)).toContain("事件后移出");
        expect(renderToStaticMarkup(<CardFace locale="en" card={cardByNumber(32)}/>)).toContain("Remove after event");
        expect(cardByNumber(18).removeAfterEvent).toBeUndefined();
        expect(renderToStaticMarkup(<CardFace locale="zh_CN" card={cardByNumber(18)}/>)).not.toContain("事件后移出");
        expect(renderToStaticMarkup(<CardFace locale="en" card={cardByNumber(18)}/>)).not.toContain("Remove after event");
    });
});
