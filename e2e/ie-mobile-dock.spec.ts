import {expect, test} from "@playwright/test";

test.use({isMobile: true, hasTouch: true, viewport: {width: 320, height: 568}});

test("the reference shows one page at a time and reopens on the current step", async ({page}) => {
    await page.goto("/localIE");
    const drawer = page.getByTestId("ie-reference-drawer");
    const open = page.getByTestId("ie-open-reference");
    await open.tap();
    await expect(drawer.getByTestId("ie-ref-sequence")).toBeVisible();
    // My mat and Powers are the player panel's, not the drawer's.
    await expect(drawer.getByTestId("ie-ref-tab-mat")).toHaveCount(0);
    await expect(drawer.getByTestId("ie-ref-tab-dashboard")).toHaveCount(0);
    for (const key of ["costs", "crt", "charts", "scores", "log"]) {
        const tab = drawer.getByTestId(`ie-ref-tab-${key}`);
        await expect(tab).toBeInViewport({ratio: 1});
        await tab.tap();
        await expect(tab).toHaveAttribute("aria-selected", "true");
        await expect(drawer.getByRole("tabpanel")).toHaveCount(1);
        await expect(drawer.getByTestId(`ie-ref-${key}`)).toBeVisible();
    }
    await drawer.getByTestId("ie-reference-close").tap();
    await open.tap();
    await expect(drawer.getByTestId("ie-ref-sequence")).toBeVisible();
    await expect(drawer.getByTestId("ie-ref-log")).toBeHidden();
});

test("all five dock tabs fit in both languages and can be tapped without scrolling", async ({page}) => {
    await page.goto("/localIE");
    const dock = page.getByTestId("ie-mobile-dock");
    const bar = dock.getByRole("tablist");
    const tabs = bar.getByRole("tab");
    await expect(tabs).toHaveText(["指令", "手牌", "面板", "记录", "战局"]);

    await page.getByTestId("ie-menu-toggle").tap();
    await page.getByTestId("ie-site-locale").tap();
    await expect(tabs).toHaveText(["Orders", "Hand", "Panel", "Log", "War"]);
    const barBox = (await bar.boundingBox())!;
    const expandBox = (await dock.getByTestId("ie-mobile-expand").boundingBox())!;
    expect(expandBox.x + expandBox.width).toBeLessThanOrEqual(320);

    for (const key of ["war", "log", "panel", "hand", "orders"]) {
        const tab = dock.getByTestId(`ie-mobile-tab-${key}`);
        const box = (await tab.boundingBox())!;
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.x).toBeGreaterThanOrEqual(barBox.x);
        expect(box.x + box.width).toBeLessThanOrEqual(barBox.x + barBox.width + 1);
        await tab.tap();
        await expect(dock).toHaveAttribute("data-open", "true");
        await expect(dock).toHaveAttribute("data-tab", key);
        if (key === "panel") {
            // The player panel's two bodies switch inside the sheet.
            const body = dock.getByTestId("ie-player-body");
            await expect(body).toBeVisible();
            await expect(dock.getByTestId("ie-player-tab-mat")).toBeVisible();
            for (const switchTab of ["ie-player-tab-mat", "ie-player-tab-powers"]) {
                const switchBox = (await dock.getByTestId(switchTab).boundingBox())!;
                expect(switchBox.height).toBeGreaterThanOrEqual(44);
            }
            await dock.getByTestId("ie-player-tab-powers").tap();
            await expect(dock.getByTestId("ie-power-GE")).toBeVisible();
            await dock.getByTestId("ie-player-tab-mat").tap();
            await expect(dock.getByTestId("ie-national-features")).toBeVisible();
            // Neither body overflows the sheet sideways at 320px.
            expect(await body.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
            expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        } else {
            // The panel body stays mounted for state, but only Panel draws it.
            await expect(dock.getByTestId("ie-player-body")).toBeHidden();
        }
    }
});

test("the panel's two pages remember their own scroll", async ({page}) => {
    await page.goto("/localIE");
    const dock = page.getByTestId("ie-mobile-dock");
    await dock.getByTestId("ie-mobile-tab-panel").tap();
    const body = dock.getByTestId("ie-player-body");
    const frame = () => page.evaluate(() => new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    }));
    await expect(body).toBeVisible();
    await body.evaluate((el) => { el.scrollTop = 240; });
    await frame();
    expect(await body.evaluate((el) => el.scrollTop)).toBeGreaterThan(100);
    await dock.getByTestId("ie-player-tab-powers").tap();
    await frame();
    await expect.poll(() => body.evaluate((el) => el.scrollTop)).toBe(0);
    await body.evaluate((el) => { el.scrollTop = 160; });
    await frame();
    expect(await body.evaluate((el) => el.scrollTop)).toBeGreaterThan(100);
    await dock.getByTestId("ie-player-tab-mat").tap();
    await frame();
    await expect.poll(() => body.evaluate((el) => el.scrollTop)).toBeGreaterThan(100);
    // Leaving the Panel tab and returning keeps the reader's place too.
    await dock.getByTestId("ie-mobile-tab-log").tap();
    await expect(body).toBeHidden();
    await dock.getByTestId("ie-mobile-tab-panel").tap();
    await frame();
    await expect.poll(() => body.evaluate((el) => el.scrollTop)).toBeGreaterThan(100);
});

for (const fullscreen of [false, true]) {
    test(`the dock stays in reach and leaves room for the map (fullscreen=${fullscreen})`, async ({page}) => {
        await page.goto("/localIE");
        if (fullscreen) await page.getByTestId("ie-map-fullscreen").tap();

        const dock = page.getByTestId("ie-mobile-dock");
        const toggle = dock.getByTestId("ie-mobile-toggle");
        const expand = dock.getByTestId("ie-mobile-expand");
        const map = page.locator(".ie-map-region").filter({visible: true});
        await expect(dock).toHaveAttribute("data-open", "false");
        await expect(expand).toBeDisabled();
        const collapsed = (await toggle.boundingBox())!;
        expect(collapsed.y + collapsed.height).toBeLessThanOrEqual(568);

        await dock.getByTestId("ie-mobile-tab-log").tap();
        await expect(dock).toHaveAttribute("data-open", "true");
        const half = (await dock.boundingBox())!.height;
        await expand.tap();
        await expect(dock).toHaveAttribute("data-expanded", "true");
        expect((await dock.boundingBox())!.height).toBeGreaterThan(half);
        expect((await toggle.boundingBox())!.y).toBeCloseTo(collapsed.y, 0);
        expect((await map.boundingBox())!.height).toBeGreaterThanOrEqual(150);

        await toggle.tap();
        await expect(dock).toHaveAttribute("data-open", "false");
        await toggle.tap();
        await expect(dock).toHaveAttribute("data-expanded", "false");
        expect((await dock.boundingBox())!.height).toBeCloseTo(half, 0);
    });
}
