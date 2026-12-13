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
    await guide.getByTestId("ie-next-shortcut").tap();
    await expect(page.getByTestId("ie-mobile-dock")).toHaveAttribute("data-open", "true");
    await expect(guide.getByTestId("ie-next-shortcut")).toHaveCount(0);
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
    for (const key of ["costs", "crt", "charts", "dashboard", "scores", "log"]) {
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
    await expect(tabs).toHaveText(["Orders", "Hand", "Mat", "Log", "War"]);
    const barBox = (await bar.boundingBox())!;
    const expandBox = (await dock.getByTestId("ie-mobile-expand").boundingBox())!;
    expect(expandBox.x + expandBox.width).toBeLessThanOrEqual(320);

    for (const key of ["war", "log", "mat", "hand", "orders"]) {
        const tab = dock.getByTestId(`ie-mobile-tab-${key}`);
        const box = (await tab.boundingBox())!;
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.x).toBeGreaterThanOrEqual(barBox.x);
        expect(box.x + box.width).toBeLessThanOrEqual(barBox.x + barBox.width + 1);
        await tab.tap();
        await expect(dock).toHaveAttribute("data-open", "true");
        await expect(dock).toHaveAttribute("data-tab", key);
    }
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
