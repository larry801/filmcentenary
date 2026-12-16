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
    const ready = page.getByTestId("ie-phase-actions").getByTestId("ie-finish-prep");
    await expect(ready).toBeInViewport({ratio: 1});
    await expectReadable(ready);

    await page.setViewportSize({width: 1024, height: 640});
    await expect(ready).toBeInViewport({ratio: 1});
    await page.getByTestId("ie-panel-close").click();
    await expect(page.locator(".ie-table > .ie-next-bar").getByTestId("ie-finish-prep")).toBeInViewport({ratio: 1});
    await page.getByTestId("ie-nav-hand-tab-hand").click();
    await expect(page.locator(".ie-turn-slot .ie-next-bar").getByTestId("ie-finish-prep")).toBeInViewport({ratio: 1});
    await page.getByTestId("ie-map-fullscreen").click();
    await expect(page.locator("body")).toHaveClass(/ie-map-fullscreen/);
    await expect(ready).toBeInViewport({ratio: 1});
    await ready.click();
    await expect(ready).toBeHidden();
});

test("hotseat changes clear the private card and return to orders", async ({page}) => {
    await page.addInitScript(() => localStorage.setItem("ie_map_view", "sheet"));
    await page.goto("/localIE");
    await page.getByTestId("ie-nav-hand-tab-hand").click();
    await page.locator(".ie-hand .ie-card-open").first().click();
    await expect(page.locator(".ie-hand .ie-card-body-actions")).toBeVisible();
    await expect(page.locator(".ie-hand .ie-card-zoom")).toBeVisible();
    await expect(page.getByTestId("ie-hand-tray")).toHaveAttribute("data-open", "true");
    for (const power of ["UK", "GE"]) {
        await page.getByTestId(`ie-seat-status-${power}`).click();
        await expect(page.getByTestId(`ie-seat-status-${power}`).filter({visible: true})).toHaveAttribute("aria-selected", "true");
        await expect(page.getByTestId("ie-turn-panel-action").filter({visible: true})).toBeVisible();
        await expect(page.locator('.ie-seat[data-active="true"] .ie-hand-tray')).toBeHidden();
        await expect(page.locator(".ie-hand .ie-card-zoom")).toHaveCount(0);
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
        await expectReadable(board.getByTestId("ie-space-card"));
        if (await board.locator(".ie-space-card-hint").count() > 0) {
            await expectReadable(board.locator(".ie-space-card-hint"));
        }
        await board.getByTestId(width < 768 ? "ie-mobile-tab-hand" : "ie-nav-hand-tab-hand").click();
        await board.locator(".ie-hand .ie-card-open").first().press("Enter");
        if (width < 768) {
            await expect(board.getByTestId("ie-card-inspector-close")).toBeVisible();
        } else {
            await board.locator(".ie-hand .ie-card-zoom").first().press("Enter");
        }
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
                await expect(tabs("hand")).toContainText("Hand");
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
                const actions = rail.getByTestId("ie-orders-tab-actions");
                if (await actions.getAttribute("aria-selected") !== "true") await actions.click();
                await expect(page.getByTestId("ie-dock").filter({visible: true})).toBeVisible();
                await expect(page.getByTestId("ie-track-wtt")).toBeInViewport({ratio: 1});
                await expect(page.getByTestId("ie-command-cp")).toBeInViewport({ratio: 1});
                await expectReadable(actions);
                await expectReadable(tabs("hand"));
                await expect(rail.getByTestId("ie-nav-rules")).toBeInViewport({ratio: 1});
                const navigation = (await rail.boundingBox())!;
                const center = (await map.boundingBox())!;
                const archive = await page.locator(".ie-turn-slot").filter({visible: true}).boundingBox();
                const right = archive ?? (await page.getByTestId("ie-player-panel").filter({visible: true}).boundingBox())!;
                expect(navigation.width).toBe(72);
                expect(center.x).toBe(navigation.x + navigation.width);
                expect(center.width + right.width).toBeCloseTo(width - navigation.width, 0);
                expect(center.height).toEqual(navigation.height);
                expect(center.x + center.width + right.width).toBeCloseTo(width, 0);
            }
            await expect(guide).toHaveCount(1);
            await expect(guide).toHaveAttribute("data-actor", "GE");
            if (!phone && locale === "en") await expect(ready).toHaveText("Ready");
            await expect(guide.getByTestId("ie-next-shortcut")).toHaveCount(locale === "zh_CN" ? 1 : 0);
                await expect(page.locator(".ie-archive-footer")).toHaveCount(0);
            await expect(guide).toBeInViewport({ratio: 1});
            await expectReadable(guide.getByTestId("ie-dock-summary"));
            await page.screenshot({path: testInfo.outputPath(`archive-${width}-${locale}.png`)});
            const before = await map.boundingBox();
            await tabs("hand").press("Enter");
            if (phone) {
                await tabs("hand").tap();
                await expect(page.locator(`.ie-seat[data-active="true"] .ie-mobile-dock`)).toHaveAttribute("data-tab", "hand");
                await expect(page.locator(`.ie-seat[data-active="true"] .ie-hand-tray`)).toHaveAttribute("data-open", "true");
            } else {
                await page.locator('.ie-seat[data-active="true"] .ie-tray-toggle').click();
                await expect(page.locator('.ie-seat[data-active="true"] .ie-hand-tray')).toHaveAttribute("data-open", "true");
            }
            await expect(ready).toBeInViewport({ratio: 1});
            await tabs("hand").press(phone ? "ArrowRight" : "ArrowLeft");
            await expect(tabs(phone ? "panel" : "orders")).toHaveAttribute("aria-selected", "true");
            expect(await map.boundingBox()).toEqual(before);
            await expect(ready).toBeInViewport({ratio: 1});
            await expectReadable(ready);
            expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
                document.documentElement.scrollHeight <= innerHeight)).toBe(true);
        }
    });
}
