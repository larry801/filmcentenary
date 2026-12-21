import {expect, test, type Page} from "@playwright/test";

/**
 * The strip's ☰ menu: the step chip and World Tension are labels now, not second
 * controls.  The menu follows the map's 视图-menu contract — always mounted, closed by
 * outside press, `Esc` (focus back to the opener) or a reference row — and is a
 * full-width sheet on a phone.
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
    test("the mounted board is the only header, and the menu carries the site chrome", async ({page}) => {
        await page.goto("/localIE");
        await expect(page.getByTestId("ie-track-strip")).toBeVisible();
        // The site app bar steps aside for the live board; its controls live here.
        await expect(page.locator("body")).toHaveClass(/ie-chrome-merged/);
        await expect(page.locator(".MuiAppBar-root")).toBeHidden();

        await menuToggle(page).click();
        for (const id of ["ie-site-menu", "ie-site-home", "ie-site-locale"]) {
            await expect(page.getByTestId(id)).toBeAttached();
        }
        // The navigation drawer the app bar's ☰ opened still opens from here.
        await page.getByTestId("ie-site-menu").click();
        await expect(page.locator(".MuiDrawer-paper")).toBeVisible();
    });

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

    test("the six seats live in the menu and a choice closes it", async ({page}) => {
        await openMenu(page);
        // The desktop board's bottom row is the hand bar, so the strip is here on
        // both shells: one menu row of six 44 px seat tabs.
        await expect(page.getByTestId("ie-menu-seats")).toBeVisible();
        for (const power of ["GE", "UK", "FR", "AU", "RU", "OT"]) {
            const seat = page.getByTestId(`ie-seat-status-${power}`);
            await expect(seat).toBeVisible();
            const box = (await seat.boundingBox())!;
            expect(box.height).toBeGreaterThanOrEqual(40);
            expect(box.width).toBeGreaterThan(60);
        }
        await page.getByTestId("ie-seat-status-UK").click();
        await expect(menuPanel(page)).toBeHidden();
        await expect(page.getByTestId("ie-seat-status-UK")).toHaveAttribute("aria-selected", "true");
    });

    test("1–6 still switch seats with the menu shut", async ({page}) => {
        await page.goto("/localIE");
        await expect(menuPanel(page)).toBeHidden();
        await page.keyboard.press("2");
        await expect(page.getByTestId("ie-seat-UK")).toHaveAttribute("data-active", "true");
        await page.keyboard.press("[");
        await expect(page.getByTestId("ie-seat-GE")).toHaveAttribute("data-active", "true");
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

        // These rows and the new-game button used to be `display: none` at this width.
        for (const id of ["ie-open-charts", "ie-open-rules", "ie-seat-setup"]) {
            const control = page.getByTestId(id);
            await expect(control).toBeVisible();
            const size = await control.boundingBox();
            expect(size!.height).toBeGreaterThanOrEqual(44);
        }

        const strip = await page.getByTestId("ie-track-strip").evaluate((node) => ({
            scrollWidth: node.scrollWidth,
            clientWidth: node.clientWidth,
        }));
        expect(strip.scrollWidth).toBeLessThanOrEqual(strip.clientWidth + 4);
    });
});
