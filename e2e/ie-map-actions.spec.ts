import {expect, test, type Page} from "@playwright/test";

/**
 * The map's own action entry.
 *
 * A space can be acted on without opening the Orders drawer: right-click it on
 * a desktop, long-press it with a finger, or press the space card's Actions
 * button.  The popover is titled with its own space.
 *
 * This spec only proves the entry and the close paths — the rows themselves are
 * covered by `spaceActionModel.test.ts`, which drives the same `spaceActions`
 * and compares them with the drawer's.  Driving six seats through prep and
 * diplomacy just to watch a CP counter tick would trade minutes of CI for a
 * fact those unit tests already pin.
 */
const popover = (page: Page) => page.getByTestId("ie-space-actions-popover");
const popoverTitle = (page: Page) => page.getByTestId("ie-space-actions-title");

/**
 * The centre of a space's printed marker, in client pixels.
 *
 * The marker group also contains nameplates and counters, so its own bounding
 * box is not the marker; the first shape inside it is.
 */
const markerPoint = async (page: Page, id: string): Promise<{x: number; y: number}> => {
    const point = await page.evaluate((spaceId) => {
        const group = document.querySelector(`[data-testid="ie-space-${spaceId}"]`);
        if (group === null) return null;
        const shape = group.querySelector("circle, polygon, rect") ?? group;
        const rect = shape.getBoundingClientRect();
        return {x: rect.left + rect.width / 2, y: rect.top + rect.height / 2};
    }, id);
    if (point === null) throw new Error(`no marker for ${id}`);
    return point;
};

test("right-clicking a space opens its actions and Escape closes them", async ({page}) => {
    await page.goto("/localIE");
    await expect(page.getByTestId("ie-map")).toBeVisible();

    const berlin = await markerPoint(page, "berlin");
    await page.mouse.click(berlin.x, berlin.y, {button: "right"});
    await expect(popover(page)).toBeVisible();
    // The title names the space the popover is about, never the card beneath.
    await expect(popoverTitle(page)).toHaveText(/柏林|Berlin/);

    // Escape belongs to the popover: it closes it and leaves the board alone.
    await page.keyboard.press("Escape");
    await expect(popover(page)).toHaveCount(0);
});

test("an outside press closes the popover", async ({page}) => {
    await page.goto("/localIE");
    const berlin = await markerPoint(page, "berlin");
    await page.mouse.click(berlin.x, berlin.y, {button: "right"});
    await expect(popover(page)).toBeVisible();

    // The space card is outside the card and is not its opener.
    await page.locator('[data-testid="ie-space-card"] .ie-space-card-title').click();
    await expect(popover(page)).toHaveCount(0);
});

test("the space card's Actions button opens the same popover", async ({page}) => {
    await page.goto("/localIE");
    const berlin = await markerPoint(page, "berlin");
    await page.mouse.click(berlin.x, berlin.y);
    // Selecting the space is what gives the card its title and its button.
    await expect(page.locator('[data-testid="ie-space-card"] .ie-space-card-title')).toHaveText(/柏林|Berlin/);

    const button = page.getByTestId("ie-open-actions");
    await expect(button).toBeVisible();
    await button.click();
    await expect(popover(page)).toBeVisible();
    await expect(popoverTitle(page)).toHaveText(/柏林|Berlin/);
    // The docked card is addressed by its own close button.
    await page.getByTestId("ie-space-actions-close").click();
    await expect(popover(page)).toHaveCount(0);
});

test.describe("on a phone", () => {
    test.use({isMobile: true, hasTouch: true, viewport: {width: 390, height: 844}});

    test("the card keeps its Actions button and a long-press opens the popover", async ({page}) => {
        await page.goto("/localIE");
        await expect(page.getByTestId("ie-map")).toBeVisible();

        const berlin = await markerPoint(page, "berlin");
        await page.mouse.click(berlin.x, berlin.y);
        // The dock owns the Orders entry on a phone; the map-first Actions
        // button is what stays on the card.
        const button = page.getByTestId("ie-open-actions");
        await expect(button).toBeVisible();
        const box = await button.boundingBox();
        expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);

        // A touch long-press reaches the map as a pointerdown and, in a real
        // browser, a synthesised contextmenu.  Dispatch the latter at the
        // marker: it is the event the map's handler listens for.
        await page.evaluate(({x, y}) => {
            const svg = document.querySelector('[data-testid="ie-map"]');
            if (svg === null) throw new Error("no map");
            svg.dispatchEvent(new MouseEvent("contextmenu", {
                bubbles: true,
                cancelable: true,
                clientX: x,
                clientY: y,
            }));
        }, berlin);
        await expect(popover(page)).toBeVisible();
        await expect(popoverTitle(page)).toHaveText(/柏林|Berlin/);

        // It fits the viewport: the stage clips and the card scrolls rather than
        // running off the screen.
        const card = await popover(page).boundingBox();
        expect(card).not.toBeNull();
        expect(card!.x).toBeGreaterThanOrEqual(0);
        expect(card!.y).toBeGreaterThanOrEqual(0);
        expect(card!.x + card!.width).toBeLessThanOrEqual(390);
    });
});
