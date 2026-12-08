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
const cardTitle = (page: Page) => page.locator('[data-testid="ie-space-card"] .ie-space-card-title');

/**
 * The centre of a space's printed marker, in client pixels.
 *
 * The marker group also holds nameplates and counters, so its own bounding box
 * is not the marker; the first shape inside it is.  The board mounts its map
 * after its first measurement, hence the poll rather than a bare read.
 */
const markerPoint = async (page: Page, id: string): Promise<{x: number; y: number}> => {
    await expect(page.getByTestId("ie-map").filter({visible: true}).first()).toBeVisible();
    let point: {x: number; y: number} | null = null;
    await expect.poll(async () => {
        point = await page.evaluate((spaceId) => {
            const group = document.querySelector(`[data-testid="ie-space-${spaceId}"]`);
            if (group === null) return null;
            const shape = group.querySelector("circle, polygon, rect") ?? group;
            const rect = shape.getBoundingClientRect();
            if (rect.width <= 0 || rect.height <= 0) return null;
            return {x: rect.left + rect.width / 2, y: rect.top + rect.height / 2};
        }, id);
        return point !== null;
    }).toBe(true);
    if (point === null) throw new Error(`no marker for ${id}`);
    return point;
};

const selectBerlin = async (page: Page) => {
    const berlin = await markerPoint(page, "berlin");
    await page.mouse.click(berlin.x, berlin.y);
    await expect(cardTitle(page)).toHaveText(/柏林|Berlin/);
};

test("right-clicking a space opens its actions and Escape closes them", async ({page}) => {
    await page.goto("/localIE");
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
    // A right-click opens the card but deliberately does not select, so select
    // first — the space card only carries a title for a selected space.
    await selectBerlin(page);
    const berlin = await markerPoint(page, "berlin");
    await page.mouse.click(berlin.x, berlin.y, {button: "right"});
    await expect(popover(page)).toBeVisible();

    // The space card is outside the card and is not its opener.
    await cardTitle(page).click();
    await expect(popover(page)).toHaveCount(0);
});

test("the space card's Actions button opens the same popover", async ({page}) => {
    await page.goto("/localIE");
    await selectBerlin(page);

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
        await selectBerlin(page);

        // The dock owns the Orders entry on a phone; the map-first Actions
        // button is what stays on the card.
        const button = page.getByTestId("ie-open-actions");
        await expect(button).toBeVisible();
        const box = await button.boundingBox();
        expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);

        // A touch long-press reaches the map as a pointerdown and, in a real
        // browser, a synthesised contextmenu.  Dispatch the latter at the
        // marker: it is the event the map's handler listens for.
        const berlin = await markerPoint(page, "berlin");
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

    /**
     * The drawer's gutter is desktop geometry, and it used to leak onto the
     * phone: `panelOpen` is set by a decision or a battle and never cleared, so
     * `data-orders-open` was true on a 390 px screen and `padding-right: 358px`
     * on the footer wrapped the legend one glyph per line and squeezed the map
     * stage to zero height.  Select a space on a wide viewport first (that is
     * what opens the drawer, and only off a phone), then narrow to a handset.
     */
    test("a drawer opened at desktop width leaves the map its height on a phone", async ({page}) => {
        await page.setViewportSize({width: 1440, height: 900});
        await page.goto("/localIE");
        await selectBerlin(page);
        await expect(page.locator('[data-orders-open="true"]')).toHaveCount(1);

        await page.setViewportSize({width: 390, height: 844});
        // The layout follows the media query, not the resize event alone.
        await expect(page.getByTestId("ie-mobile-dock")).toBeVisible();
        await expect(page.locator('[data-orders-open="true"]')).toHaveCount(0);

        await expect.poll(async () => (await page.locator(".ie-map-stage").boundingBox())?.height ?? 0)
            .toBeGreaterThan(200);
        const footer = await page.locator(".ie-map-footer").boundingBox();
        expect(footer).not.toBeNull();
        expect(footer!.width).toBeGreaterThanOrEqual(390 * 0.8);
    });
});
