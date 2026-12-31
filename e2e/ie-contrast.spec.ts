import {expect, test, type Locator} from "@playwright/test";

async function expectReadable(label: Locator) {
    await expect(label).toBeVisible();
    const ratio = await label.evaluate(element => {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 1;
        const context = canvas.getContext("2d")!;
        const luminance = () => {
            const channels = Array.from(context.getImageData(0, 0, 1, 1).data, value => {
                const channel = value / 255;
                return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
            });
            return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
        };
        const paint = (color: string) => {
            context.fillStyle = color;
            context.fillRect(0, 0, 1, 1);
        };
        const layers = [];
        for (let node: Element | null = element; node; node = node.parentElement) {
            layers.unshift(getComputedStyle(node).backgroundColor);
        }
        paint("white");
        layers.forEach(paint);
        const background = luminance();
        context.globalAlpha = Number(getComputedStyle(element).opacity);
        paint(getComputedStyle(element).color);
        const text = luminance();
        return (Math.max(text, background) + 0.05) / (Math.min(text, background) + 0.05);
    });
    expect(ratio, label.toString()).toBeGreaterThanOrEqual(4.5);
}

test("the solo phase button stays visible and clickable in panorama", async ({page}) => {
    await page.addInitScript(() => localStorage.setItem("ie_map_view", "sheet"));
    await page.goto("/localIE/solo");
    await page.getByTestId("ie-solo-start").click();
    // The archive rests as a spine on load; open its Orders page for the
    // phase-actions button this test measures.
    await page.getByTestId("ie-turn-tab-action").click();
    const ready = page.getByTestId("ie-phase-actions").getByTestId("ie-finish-prep");
    await expect(ready).toBeInViewport({ratio: 1});
    await expectReadable(ready);

    await page.setViewportSize({width: 1024, height: 640});
    await expect(ready).toBeInViewport({ratio: 1});
    await page.getByTestId("ie-panel-close").click();
    await expect(page.locator(".ie-table > .ie-next-bar").getByTestId("ie-finish-prep")).toBeInViewport({ratio: 1});
    // The hand floats over the map's bottom edge, so opening it takes no row from
    // the map and the guide still reads on screen above the strip.
    await page.getByTestId("ie-tray-toggle").click();
    await expect(page.getByTestId("ie-hand-bar")).toHaveAttribute("data-open", "true");
    await expect(page.locator(".ie-table > .ie-next-bar").getByTestId("ie-finish-prep")).toBeInViewport({ratio: 1});
    await page.getByTestId("ie-map-fullscreen").click();
    await expect(page.locator("body")).toHaveClass(/ie-map-fullscreen/);
    await expect(ready).toBeInViewport({ratio: 1});
    await ready.click();
    await expect(ready).toBeHidden();
});

test("hotseat changes clear the private card and fold the hand bar", async ({page}) => {
    await page.addInitScript(() => localStorage.setItem("ie_map_view", "sheet"));
    await page.goto("/localIE");
    await page.getByTestId("ie-tray-toggle").click();
    await page.locator(".ie-hand .ie-card-open").first().click();
    await expect(page.locator(".ie-card.expanded .ie-card-face-holder .ie-card-face")).toBeVisible();
    for (const power of ["UK", "GE"]) {
        // The seats live in the ☰ menu; a choice closes the menu and hands over.
        await page.getByTestId("ie-menu-toggle").click();
        await page.getByTestId(`ie-seat-status-${power}`).click();
        // The strip stays mounted (hidden) after the menu closes, so the selected
        // tab still reads back through its test id.
        await expect(page.getByTestId(`ie-seat-status-${power}`)).toHaveAttribute("aria-selected", "true");
        // The archive rests as a spine until a page is asked for.
        const actionPanel = page.getByTestId("ie-turn-panel-action");
        if (!(await actionPanel.isVisible())) await page.getByTestId("ie-turn-tab-action").click();
        await expect(actionPanel).toBeVisible();
        // The next seat's hand starts folded, so the last reader's cards are gone.
        await expect(page.getByTestId("ie-hand-bar")).toHaveAttribute("data-open", "false");
        await expect(page.locator(".ie-card.expanded")).toHaveCount(0);
    }
});

for (const width of [390, 1440]) {
    test(`map search, paper details and hand controls keep readable text at ${width}px`, async ({page}) => {
        await page.setViewportSize({width, height: 900});
        await page.addInitScript(() => localStorage.setItem("ie_map_view", "sheet"));
        await page.goto("/localIE");
        const board = page.locator('.ie-seat[data-active="true"] .ie-board');
        await board.getByTestId("ie-map-find").click();
        await expectReadable(board.locator('.ie-picker-regions [aria-pressed="true"]').first());
        await board.getByTestId("ie-picker-search").fill("柏林");
        await expectReadable(board.getByTestId("ie-picker-locate-berlin"));
        await board.getByTestId("ie-picker-item-berlin").click();
        await board.getByTestId("ie-map-space-info").press("Enter");
        const details = board.getByTestId("ie-stack-popover-berlin");
        await expectReadable(details.locator(".ie-space-tooltip-type"));
        await expectReadable(details.locator(".ie-space-tooltip-k").first());
        const close = details.locator(".ie-stack-popover-close");
        await close.hover();
        await expectReadable(close);
        await close.click();

        if (width < 768) await board.getByTestId("ie-mobile-tab-hand").click();
        else await board.getByTestId("ie-tray-toggle").click();
        await board.locator(".ie-hand .ie-card-open").first().press("Enter");
        // The desktop strip's pinned card is the readable card: its operations
        // are checked in place, since the second tap into the inspector is gone.
        // The phone's dock row keeps the inspector.
        if (width >= 768) {
            await expectReadable(board.locator(".ie-card.expanded .ie-card-body-actions button").first());
            await expectReadable(board.locator(".ie-card.expanded .ie-card-name").first());
            return;
        }
        await board.locator(".ie-hand .ie-card-zoom").first().press("Enter");
        await expectReadable(board.getByTestId("ie-card-inspector-close"));
        await expectReadable(board.locator(".ie-card-inspector-actions button:disabled").first());
    });
}

for (const [width, height] of [[1920, 1080], [1440, 900], [1280, 720], [1024, 640], [768, 640], [390, 844], [320, 568]]) {
    test(`bilingual archive fits ${width} × ${height} and preserves the map`, async ({page}, testInfo) => {
        await page.setViewportSize({width, height});
        await page.addInitScript(() => localStorage.setItem("ie_map_view", "sheet"));
        await page.goto("/localIE");
        const phone = width < 768;
        const map = page.locator(".ie-map-region");
        const guide = page.getByTestId("ie-next-bar");
        const ready = guide.getByTestId("ie-finish-prep");
        const tabs = (name: string) => page.getByTestId(`ie-${phone ? "mobile" : "turn"}-tab-${name}`);
        await expect(map).toBeVisible();
        for (const locale of ["zh_CN", "en"]) {
            if (locale === "en") {
                await page.getByTestId("ie-menu-toggle").click();
                await page.getByTestId("ie-site-locale").click();
                if (phone) await expect(tabs("hand")).toContainText("Hand");
                // The desktop strip has no header to print the word: its stack
                // chip names itself, so the folded hand still reads as English.
                else await expect(page.getByTestId("ie-tray-toggle")).toHaveAttribute("aria-label", /Open the hand/);
            }
            if (phone) {
                await expect(page.getByTestId("ie-desktop-nav")).toHaveCount(0);
                await tabs("orders").click();
                const targets = page.locator(".ie-map-controls button, .ie-mobile-bar button, .ie-next-bar button");
                await expect(targets.first()).toBeVisible();
                expect(await targets.evaluateAll(nodes => nodes.every(node => {
                    const box = node.getBoundingClientRect();
                    return box.width >= 44 && box.height >= 44;
                }))).toBe(true);
            } else {
                const rail = page.getByTestId("ie-desktop-nav");
                const actionPanel = page.getByTestId("ie-turn-panel-action");
                if (!(await actionPanel.isVisible())) await rail.getByTestId("ie-turn-tab-action").click();
                await expect(actionPanel).toBeVisible();
                // Orders' pages are a tab row at the page's own head now.
                const actions = page.getByTestId("ie-orders-tab-actions");
                await expect(actions).toBeVisible();
                await expect(page.getByTestId("ie-track-wtt")).toBeInViewport({ratio: 1});
                await expect(page.getByTestId("ie-command-cp")).toBeInViewport({ratio: 1});
                await expectReadable(actions);
                // The hand floats over the map with its own fold control; there
                // is no Hand rail entry, and the six seats live in the ☰ menu.
                await expect(rail.getByTestId("ie-turn-tab-hand")).toHaveCount(0);
                await expectReadable(page.getByTestId("ie-tray-toggle"));
                await expect(page.getByTestId("ie-menu-seats")).toHaveCount(1);
                await expect(rail.getByTestId("ie-nav-rules")).toBeInViewport({ratio: 1});
                const navigation = (await rail.boundingBox())!;
                const center = (await map.boundingBox())!;
                const archive = (await page.locator(".ie-turn-slot").boundingBox())!;
                expect(navigation.width).toBe(64);
                expect(center.x).toBe(navigation.x + navigation.width);
                expect(center.width).toBeCloseTo(width - navigation.width - archive.width, 0);
                // The hand no longer owns a board row: the map takes the whole
                // table height, and the folded hand is a chip inside the map.
                expect(center.height).toEqual(navigation.height);
                expect(center.x + center.width).toBeCloseTo(archive.x, 0);
                await expect(page.getByTestId("ie-hand-bar")).toHaveAttribute("data-open", "false");
                // The folded hand is a stack of card backs inside the map stage,
                // anchored to its bottom-right corner above the legend, not a row
                // under it.
                const chip = (await page.getByTestId("ie-tray-toggle").boundingBox())!;
                const stage = (await page.locator(".ie-map-stage").boundingBox())!;
                expect(chip.x + chip.width).toBeCloseTo(stage.x + stage.width - 8, 0);
                expect(chip.y + chip.height).toBeLessThanOrEqual(stage.y + stage.height);
            }
            await expect(guide).toHaveCount(1);
            await expect(guide).toHaveAttribute("data-actor", "GE");
            await expect(ready).toHaveText(locale === "en" ? "Ready" : "准备完毕");
            await expect(guide.getByTestId("ie-next-shortcut")).toHaveCount(0);
            await expect(page.locator(".ie-archive-footer")).toHaveCount(0);
            await expect(guide).toBeInViewport({ratio: 1});
            await expectReadable(guide.getByTestId("ie-dock-summary"));
            await page.screenshot({path: testInfo.outputPath(`archive-${width}-${locale}.png`)});
            const before = await map.boundingBox();
            if (phone) await tabs("hand").press("Enter");
            else await page.getByTestId("ie-tray-toggle").click();
            await expect(page.getByTestId("ie-hand-tray")).toBeVisible();
            await expect(ready).toBeInViewport({ratio: 1});
            if (phone) {
                await tabs("hand").press("ArrowRight");
                await expect(tabs("panel")).toHaveAttribute("aria-selected", "true");
                expect(await map.boundingBox()).toEqual(before);
            } else {
                // The hand floats over the map, so opening it moves nothing
                // underneath; folding it back leaves the map exactly where it was.
                expect((await page.getByTestId("ie-hand-bar").boundingBox())!.height).toBeGreaterThan(100);
                expect(await map.boundingBox()).toEqual(before);
                await page.getByTestId("ie-tray-toggle").click();
                expect(await map.boundingBox()).toEqual(before);
            }
            await expect(ready).toBeInViewport({ratio: 1});
            await expectReadable(ready);
            expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
                document.documentElement.scrollHeight <= innerHeight)).toBe(true);
        }
    });
}
