import {expect, test, type Page} from "@playwright/test";

/**
 * The strip's ☰ menu and the one accent per surface.
 *
 * The status row's step chip and World Tension are labels now, not second
 * controls, and the ☰ menu is a disclosure on the map's 视图-menu contract:
 * always mounted, closed by outside press, by `Esc` (which returns focus to
 * the opener) and by a reference row.  On a phone it is a full-width sheet and
 * nothing inside it is hidden from reach any more.
 */
const menuToggle = (page: Page) => page.getByTestId("ie-menu-toggle");
const menuPanel = (page: Page) => page.getByTestId("ie-menu");

const openMenu = async (page: Page) => {
    await page.goto("/localIE");
    await expect(page.getByTestId("ie-track-strip")).toBeVisible();
    await expect(menuPanel(page)).toBeHidden();
    await menuToggle(page).click();
    await expect(menuPanel(page)).toBeVisible();
};

test.describe("the strip menu", () => {
    test("the step chip is a label and World Tension is printed once", async ({page}) => {
        await page.goto("/localIE");
        await expect(page.getByTestId("ie-track-strip")).toBeVisible();

        // A label, not a button: the `?` round button is the one reference entry.
        const step = page.getByTestId("ie-track-step");
        await expect(step).toBeVisible();
        expect(await step.evaluate((node) => node.tagName)).toBe("SPAN");
        await expect(page.getByTestId("ie-open-reference")).toBeVisible();
        await expect(page.getByTestId("ie-status-wtt")).toHaveCount(0);
        await expect(page.getByTestId("ie-track-wtt")).toHaveCount(1);
    });

    test("it opens, groups everything, and closes on a reference row", async ({page}) => {
        await openMenu(page);
        for (const id of [
            "ie-display-menu", "ie-card-face-svg", "ie-card-face-print",
            "ie-confirm-actions", "ie-show-unavailable",
            "ie-open-scores", "ie-open-charts", "ie-open-rules",
        ]) {
            await expect(page.getByTestId(id)).toBeAttached();
        }

        // A reference row closes the menu behind the drawer it opened.
        await page.getByTestId("ie-open-scores").click();
        await expect(menuPanel(page)).toBeHidden();
        await expect(page.getByTestId("ie-menu-toggle")).toBeVisible();
    });

    test("Escape closes it and comes back to the ☰", async ({page}) => {
        await openMenu(page);
        await page.keyboard.press("Escape");
        await expect(menuPanel(page)).toBeHidden();
        await expect(menuToggle(page)).toBeFocused();
    });

    test("an outside press closes it", async ({page}) => {
        await openMenu(page);
        await page.getByTestId("ie-track-strip").click({position: {x: 4, y: 22}});
        await expect(menuPanel(page)).toBeHidden();
    });
});

test.describe("on a phone", () => {
    test.use({isMobile: true, hasTouch: true, viewport: {width: 390, height: 844}});

    test("the menu is a full-width sheet with fingertip rows, and nothing is hidden", async ({page}) => {
        await openMenu(page);

        const panel = await menuPanel(page).boundingBox();
        expect(panel).not.toBeNull();
        expect(panel!.width).toBeGreaterThanOrEqual(390 * 0.8);
        expect(panel!.x).toBeGreaterThanOrEqual(0);
        expect(panel!.x + panel!.width).toBeLessThanOrEqual(390);

        // The three reference rows and the new-game button used to be in the DOM
        // but `display: none` at this width.
        for (const id of ["ie-open-charts", "ie-open-rules", "ie-seat-setup"]) {
            const control = page.getByTestId(id);
            await expect(control).toBeVisible();
            const size = await control.boundingBox();
            expect(size!.height).toBeGreaterThanOrEqual(44);
        }

        // The strip still does not scroll.
        const strip = await page.getByTestId("ie-track-strip").evaluate((node) => ({
            scrollWidth: node.scrollWidth,
            clientWidth: node.clientWidth,
        }));
        expect(strip.scrollWidth).toBeLessThanOrEqual(strip.clientWidth + 4);
    });
});
