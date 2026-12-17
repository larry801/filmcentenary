import {expect, test} from "@playwright/test";

test.use({isMobile: true, hasTouch: true, viewport: {width: 320, height: 568}});

test("the turn guide explains prep without moving the map or submitting Ready", async ({page}) => {
    await page.addInitScript(() => localStorage.setItem("ie_map_view", "sheet"));
    await page.goto("/localIE");
    const guide = page.getByTestId("ie-next-bar");
    const more = guide.getByTestId("ie-next-more");
    const map = page.getByTestId("ie-map");
    await expect(more).toBeInViewport({ratio: 1});
    await page.locator(".ie-map-controls").getByRole("button", {name: "放大", exact: true}).tap();
    const zoom = await map.getAttribute("data-k");
    const before = await map.boundingBox();
    await more.press("Enter");
    await expect(guide.getByRole("dialog")).toContainText("稳定度");
    expect(await map.boundingBox()).toEqual(before);
    await page.keyboard.press("Escape");
    await expect(more).toBeFocused();
    await more.tap();
    await guide.getByTestId("ie-next-close").tap();
    // The dock already offers Orders, so the guide no longer repeats it as a
    // shortcut on a phone; the tab is the way in.
    await expect(guide.getByTestId("ie-next-shortcut")).toHaveCount(0);
    await page.getByTestId("ie-mobile-tab-orders").tap();
    await expect(page.getByTestId("ie-mobile-dock")).toHaveAttribute("data-open", "true");
    await expect(page.getByTestId("ie-mobile-dock")).toHaveAttribute("data-tab", "orders");
    await expect(guide.getByTestId("ie-finish-prep")).toBeInViewport({ratio: 1});
    expect(await map.getAttribute("data-k")).toEqual(zoom);
});

test("the reference shows one page at a time and reopens on the current step", async ({page}) => {
    await page.goto("/localIE");
    const drawer = page.getByTestId("ie-reference-drawer");
    const open = page.getByTestId("ie-open-reference");
    await open.tap();
    await expect(drawer.getByTestId("ie-ref-sequence")).toBeVisible();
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
            expect(await body.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
            expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        } else {
            await expect(dock.getByTestId("ie-player-body")).toBeHidden();
        }
    }
});

test("picking a space leaves the dock closed and the card in place", async ({page}) => {
    await page.addInitScript(() => localStorage.setItem("ie_map_view", "sheet"));
    await page.goto("/localIE");
    const dock = page.getByTestId("ie-mobile-dock");
    await expect(dock).toHaveAttribute("data-open", "false");

    await page.getByTestId("ie-map-find").tap();
    await page.getByTestId("ie-picker-search").fill("巴黎");
    await page.getByTestId("ie-picker-item-paris").tap();

    // The card names the pick and offers its own actions; the 40dvh sheet
    // used to slide over the map on every selection.
    await expect(page.locator(".ie-space-card-title")).toHaveText("巴黎");
    await expect(dock).toHaveAttribute("data-open", "false");
    await page.getByTestId("ie-open-actions").tap();
    await expect(page.getByTestId("ie-space-actions-popover")).toBeVisible();
});

test("an opened hand card leads with its operations", async ({page}) => {
    await page.setViewportSize({width: 390, height: 844});
    await page.goto("/localIE");
    await page.getByTestId("ie-mobile-tab-hand").tap();
    const card = page.locator(".ie-hand .ie-card").first();
    await card.locator(".ie-card-open").tap();

    const actions = card.locator(".ie-card-body-actions");
    const face = card.locator(".ie-card-face-holder");
    await expect(actions).toBeVisible();
    await expect(face).toBeVisible();
    expect((await actions.boundingBox())!.y).toBeLessThan((await face.boundingBox())!.y);
});

test("the next-step bar stays compact at 390 and 320", async ({page}) => {
    await page.setViewportSize({width: 390, height: 844});
    await page.goto("/localIE");
    const bar = page.getByTestId("ie-next-bar");
    await expect(bar).toBeVisible();
    expect((await bar.boundingBox())!.height).toBeLessThan(60);

    await page.setViewportSize({width: 320, height: 568});
    await expect.poll(async () => (await bar.boundingBox())!.height).toBeLessThan(80);
});

test("the phone strip still reports World Tension", async ({page}) => {
    await page.goto("/localIE");
    const wtt = page.getByTestId("ie-track-wtt");
    await expect(wtt).toBeVisible();
    await expect(wtt.locator(".ie-track-wtt-pips i")).toHaveCount(5);
});

test("the full-screen exit is a 44 px target", async ({page}) => {
    await page.goto("/localIE");
    // The phone's entry is the view menu's row; the framing bar keeps two chips.
    await expect(page.getByTestId("ie-map-fullscreen")).toHaveCount(0);
    await page.getByTestId("ie-map-menu").tap();
    await page.getByTestId("ie-map-fullscreen-menu").tap();
    const exit = page.getByTestId("ie-map-fullscreen-exit");
    await expect(exit).toBeVisible();
    const box = (await exit.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
});

test("the phone framing bar drops duplicate map chips", async ({page}) => {
    await page.goto("/localIE");
    await expect(page.getByTestId("ie-switch-view")).toHaveCount(0);
    await expect(page.getByTestId("ie-map-layers")).toHaveCount(0);
    await page.getByTestId("ie-map-menu").tap();
    const labels = page.getByTestId("ie-map-layers-menu");
    await expect(labels).toBeVisible();
    await expect(labels).toHaveAttribute("aria-pressed", "true");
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
    await dock.getByTestId("ie-mobile-tab-log").tap();
    await expect(body).toBeHidden();
    await dock.getByTestId("ie-mobile-tab-panel").tap();
    await frame();
    await expect.poll(() => body.evaluate((el) => el.scrollTop)).toBeGreaterThan(100);
});

for (const fullscreen of [false, true]) {
    test(`the dock stays in reach and leaves room for the map (fullscreen=${fullscreen})`, async ({page}) => {
        await page.goto("/localIE");
        if (fullscreen) {
            await page.getByTestId("ie-map-menu").tap();
            await page.getByTestId("ie-map-fullscreen-menu").tap();
        }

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
