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

test("the card inspector is a half-screen bottom sheet with its controls in view", async ({page}) => {
    await page.setViewportSize({width: 390, height: 844});
    await page.goto("/localIE");
    await page.getByTestId("ie-mobile-tab-hand").tap();
    const card = page.locator(".ie-hand .ie-card").first();
    await card.locator(".ie-card-open").tap();
    await card.locator(".ie-card-zoom").tap();

    const inspector = page.getByTestId("ie-card-inspector");
    await expect(inspector).toBeVisible();
    const box = (await inspector.boundingBox())!;
    // A whole-screen drawer covered the map; the sheet now caps near 60 dvh.
    expect(box.height).toBeLessThanOrEqual(844 * 0.62);
    // It hugs the bottom edge, leaving the map visible above it.
    expect(Math.abs(box.y + box.height - 844)).toBeLessThanOrEqual(1);
    // The close control and the operations are in the first screenful.
    await expect(page.getByTestId("ie-card-inspector-close")).toBeInViewport({ratio: 1});
    const actions = (await page.getByTestId("ie-card-inspector-actions").boundingBox())!;
    const face = (await page.locator(".ie-card-inspector-body").boundingBox())!;
    expect(actions.y).toBeLessThan(face.y);
    expect(await inspector.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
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

/**
 * The guide used to sit above the map, pushing it down from the top.  It is now
 * the table's action footer: a direct child of `.ie-table`, between the map and
 * the sheet, and it reads as one stack with them — the seams are measured, not
 * looked at, because a stray gap or a lost `order` is exactly what this move
 * gets wrong.
 */
for (const [width, height] of [[320, 568], [390, 844]]) {
    test(`the guide stacks map → footer → sheet at ${width}×${height}`, async ({page}) => {
        await page.setViewportSize({width, height});
        await page.goto("/localIE");
        const map = page.locator(".ie-map-region");
        const guide = page.locator(".ie-table > .ie-next-bar");
        const dock = page.getByTestId("ie-mobile-dock");
        await expect(guide).toBeVisible();

        const seams = async () => {
            const [m, g, d] = [(await map.boundingBox())!, (await guide.boundingBox())!, (await dock.boundingBox())!];
            return {
                mapToGuide: g.y - (m.y + m.height),
                guideToDock: d.y - (g.y + g.height),
                guideBelowMap: g.y >= m.y + m.height - 1,
                dockBelowGuide: d.y >= g.y + g.height - 1,
            };
        };

        // Closed, half-open and full: the sheet changes height, the stack does not.
        const closed = await seams();
        await dock.getByTestId("ie-mobile-tab-log").tap();
        await expect(dock).toHaveAttribute("data-open", "true");
        const half = await seams();
        await dock.getByTestId("ie-mobile-expand").tap();
        await expect(dock).toHaveAttribute("data-expanded", "true");
        const full = await seams();
        for (const state of [closed, half, full]) {
            expect(Math.abs(state.mapToGuide)).toBeLessThanOrEqual(1);
            expect(Math.abs(state.guideToDock)).toBeLessThanOrEqual(1);
            expect(state.guideBelowMap).toBe(true);
            expect(state.dockBelowGuide).toBe(true);
        }
    });
}

test("every dock tab prints an icon over its word", async ({page}) => {
    await page.goto("/localIE");
    const tabs = page.getByTestId("ie-mobile-dock").getByRole("tab");
    await expect(tabs).toHaveText(["指令", "手牌", "面板", "记录", "战局"]);
    for (const tab of await tabs.all()) {
        await expect(tab.locator(".ie-mobile-tab-icon svg")).toHaveCount(1);
        await expect(tab.locator(".ie-mobile-tab-label")).toBeVisible();
    }
    // The selected tab is marked in the stylesheet, not by a markup class only:
    // one selected page, and it carries the gilt mark's pseudo-element host.
    const selected = page.getByTestId("ie-mobile-tab-orders");
    await expect(selected).toHaveAttribute("aria-selected", "true");
    expect(await selected.evaluate((node) => getComputedStyle(node, "::after").width)).toBe("18px");
});

test("the phone strip reports the turn, the acting power and World Tension", async ({page}) => {
    await page.goto("/localIE");
    // The 44 px row carries the decade and its turn together: the turn chip was
    // hidden before the phone redesign and the year read alone.
    const turn = page.getByTestId("ie-track-turn");
    await expect(turn).toBeVisible();
    await expect(turn).toHaveText("T1");
    // The acting power keeps its colour dot, not just the code, at phone size.
    const pip = page.getByTestId("ie-track-step-power").locator(".ie-track-step-power-pip");
    await expect(pip).toBeVisible();
    expect(await pip.evaluate((node) => node.getBoundingClientRect().width)).toBeGreaterThanOrEqual(5);
    const wtt = page.getByTestId("ie-track-wtt");
    await expect(wtt).toBeVisible();
    await expect(wtt.locator(".ie-track-wtt-pips i")).toHaveCount(5);
});

/**
 * The strip prints one step — the current one — and it has to read whole.  With
 * a 4 px gap between every strip item, the 320 px row left the step nav 22 px
 * wide while the chip inside it is 44, so "准备" was shown cut in half (this is
 * the Chinese label that was actually broken, so it is the one measured at both
 * widths).  Measured, not looked at: the chip's box and its painted text both
 * sit inside the nav.
 */
for (const [width, height] of [[320, 568], [390, 844]]) {
    test(`the current step reads whole at ${width}×${height}`, async ({page}) => {
        await page.setViewportSize({width, height});
        await page.goto("/localIE");
        const chip = page.getByTestId("ie-track-step").locator("button[aria-current]");
        await expect(chip).toHaveText("准备");
        expect(await chip.evaluate((node) => {
            const box = node.getBoundingClientRect();
            const nav = node.parentElement!.getBoundingClientRect();
            const range = document.createRange();
            range.selectNodeContents(node);
            const widest = Math.max(...[...range.getClientRects()].map((line) => line.right));
            return box.width >= 44 && box.right <= nav.right + 1 && widest <= box.right + 1;
        })).toBe(true);
        // The strip itself never becomes a horizontal scroller.
        expect(await page.locator(".ie-track-strip").evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
    });
}

/**
 * The Great War's ladder titles are longer than the campaign's, and every one
 * has to fit in the chip — the strip shows only the current step, so a title
 * clipped at its end is the whole failure.  A Great War is a whole match away, so
 * each printed title is measured against the live chip instead.
 */
test("every printed step title fits the chip at 320 and 390", async ({page}) => {
    const titlesZh = ["准备", "外交", "行动", "结束", "战争目标", "同盟", "同盟转换", "先手", "机动", "胜利与条约", "复员", "计划", "冬季"];
    const titlesEn = ["Prep", "Diplomacy", "Action", "End", "War aim", "Alliances", "Alliance shift",
        "Initiative", "Maneuver", "Victory & treaty", "Demobilization", "Planning", "Winter"];
    for (const [width, height] of [[320, 568], [390, 844]]) {
        await page.setViewportSize({width, height});
        await page.goto("/localIE");
        const chip = page.getByTestId("ie-track-step").locator("button[aria-current]");
        await expect(chip).toBeVisible();
        for (const titles of [titlesZh, titlesEn]) {
            for (const title of titles) {
                const box = await chip.evaluate((node, title) => {
                    node.textContent = title;
                    const chip = node.getBoundingClientRect();
                    const nav = node.parentElement!.getBoundingClientRect();
                    const range = document.createRange();
                    range.selectNodeContents(node);
                    const widest = Math.max(...[...range.getClientRects()].map((line) => line.right));
                    return {
                        cut: node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 1,
                        paintedOut: widest > chip.right + 1,
                        outside: chip.right > nav.right + 1,
                        height: chip.height,
                    };
                }, title);
                expect(box.cut, `${title} is clipped inside the chip`).toBe(false);
                expect(box.paintedOut, `${title} paints past the chip`).toBe(false);
                expect(box.outside, `${title} sits outside the step nav`).toBe(false);
                expect(box.height).toBeGreaterThanOrEqual(44);
            }
        }
    }
});

test("no control in the ☰ menu is smaller than a fingertip", async ({page}) => {
    await page.goto("/localIE");
    await page.getByTestId("ie-menu-toggle").tap();
    const menu = page.getByTestId("ie-menu");
    await expect(menu).toBeVisible();
    const small = await menu.evaluate((root) => {
        const out: {label: string; height: number}[] = [];
        for (const el of root.querySelectorAll("button, summary, a, select, .ie-view-chip")) {
            const box = el.getBoundingClientRect();
            if (box.height > 0 && box.height < 44) {
                out.push({label: (el.textContent ?? "").trim().slice(0, 20), height: Math.round(box.height)});
            }
        }
        return out;
    });
    expect(small).toEqual([]);
});

test("a blocked hand row prints its whole reason on a phone", async ({page}) => {
    for (const [width, height] of [[320, 568], [390, 844]]) {
        await page.setViewportSize({width, height});
        await page.goto("/localIE");
        await page.getByTestId("ie-mobile-tab-hand").tap();
        const reason = page.locator(".ie-hand .ie-card-status");
        // The deal is random; a hand of only playable cards prints no reason.
        if (await reason.count() === 0) continue;
        await expect(reason.first()).toBeVisible();
        // The desktop row ellipsizes the reason to 45 % of its line; on the phone
        // it may wrap to a second line, but it is never truncated.
        const truncated = await reason.evaluateAll((nodes) => nodes.some((node) =>
            node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 1));
        expect(truncated).toBe(false);
        const rowHeights = await page.locator(".ie-hand .ie-card-open").evaluateAll((nodes) =>
            nodes.map((node) => node.getBoundingClientRect().height));
        for (const rowHeight of rowHeights) expect(rowHeight).toBeGreaterThanOrEqual(44);
    }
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

test("the reference drawer keeps its controls fingertip-sized on a phone", async ({page}) => {
    await page.goto("/localIE");
    await page.getByTestId("ie-open-reference").tap();
    const drawer = page.getByTestId("ie-reference-drawer");
    await expect(drawer).toBeVisible();
    const close = (await drawer.getByTestId("ie-reference-close").boundingBox())!;
    expect(close.width).toBeGreaterThanOrEqual(44);
    expect(close.height).toBeGreaterThanOrEqual(44);

    const rows = new Set<number>();
    for (const key of ["sequence", "costs", "crt", "charts", "scores", "log"]) {
        const box = (await drawer.getByTestId(`ie-ref-tab-${key}`).boundingBox())!;
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(320);
        rows.add(Math.round(box.y));
    }
    expect(rows.size).toBe(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("the printed chart lightbox fits a phone and zooms with a scrollable stage", async ({page}) => {
    await page.goto("/localIE");
    await page.getByTestId("ie-open-reference").tap();
    await page.getByTestId("ie-ref-tab-charts").tap();
    const openChart = page.getByTestId("ie-chart-combat-crt");
    await openChart.tap();

    const lightbox = page.getByTestId("ie-chart-lightbox");
    await expect(lightbox).toBeVisible();
    await expect(lightbox).toHaveAttribute("data-mode", "text");
    await expect(page.getByTestId("ie-chart-text-stage")).toBeVisible();
    await expect(page.getByTestId("ie-chart-zoom-in")).toHaveCount(0);

    await page.getByTestId("ie-chart-mode-print").tap();
    await expect(lightbox).toHaveAttribute("data-mode", "print");
    const image = page.getByTestId("ie-chart-image");
    await expect(image).toBeVisible();
    await page.waitForFunction(() => {
        const node = document.querySelector<HTMLImageElement>('[data-testid="ie-chart-image"]');
        return node !== null && node.complete && node.naturalWidth > 0;
    });

    const bar = page.locator(".ie-lightbox-bar");
    const barBox = (await bar.boundingBox())!;
    expect(barBox.x).toBeGreaterThanOrEqual(0);
    expect(barBox.x + barBox.width).toBeLessThanOrEqual(320);
    expect(await bar.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
    for (const key of ["ie-chart-mode-text", "ie-chart-mode-print", "ie-chart-zoom-out", "ie-chart-zoom-in", "ie-chart-close"]) {
        const box = (await page.getByTestId(key).boundingBox())!;
        expect(box.width).toBeGreaterThanOrEqual(44);
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(321);
    }

    await expect(lightbox).toHaveAttribute("data-zoom", "1");
    await expect(page.getByTestId("ie-chart-zoom-out")).toBeDisabled();
    const fitted = (await image.boundingBox())!.width;

    await page.getByTestId("ie-chart-zoom-in").tap();
    await expect(lightbox).toHaveAttribute("data-zoom", "2");
    const stage = page.locator('.ie-lightbox-stage[data-zoomed="true"]');
    await expect(stage).toBeVisible();
    expect((await image.boundingBox())!.width).toBeGreaterThan(fitted);
    expect(await stage.evaluate((element) => element.scrollWidth > element.clientWidth + 1)).toBe(true);

    await page.getByTestId("ie-chart-zoom-in").tap();
    await expect(lightbox).toHaveAttribute("data-zoom", "3");
    await expect(page.getByTestId("ie-chart-zoom-in")).toBeDisabled();

    // Tapping the sheet itself returns to the fitting view, and taps again to 2×.
    await image.dispatchEvent("click");
    await expect(lightbox).toHaveAttribute("data-zoom", "1");
    await image.dispatchEvent("click");
    await expect(lightbox).toHaveAttribute("data-zoom", "2");

    await page.getByTestId("ie-chart-close").tap();
    await expect(lightbox).toHaveCount(0);
    await openChart.tap();
    await expect(lightbox).toBeVisible();
    await expect(lightbox).toHaveAttribute("data-zoom", "1");
});

test("a phone dialog is a bottom sheet whose body is the one scroller", async ({page}) => {
    await page.goto("/localIE");
    await expect(page.getByTestId("ie-mobile-dock")).toBeVisible();
    await page.evaluate(() => {
        const board = document.querySelector(".ie-board");
        if (board === null) throw new Error("no board");
        board.insertAdjacentHTML("beforeend", `
            <div class="ie-choice-backdrop" data-testid="ie-fixture-backdrop">
              <div class="ie-choice-modal ie-decision-modal" data-testid="ie-fixture-modal">
                <header class="ie-choice-head">
                  <h2 class="ie-choice-title">你的决策</h2>
                  <span class="ie-choice-required">
                    <span class="ie-muted" data-testid="ie-fixture-required">此项决策为必选。</span>
                    <button type="button" class="ie-btn secondary" data-testid="ie-fixture-undo">撤销</button>
                    <button type="button" class="ie-btn secondary" data-testid="ie-fixture-collapse">收起</button>
                  </span>
                </header>
                <div class="ie-choice-body" data-testid="ie-fixture-body">
                  <div class="ie-pending">
                    <div class="ie-pending-options" data-testid="ie-fixture-options"><div style="height: 120px; width: 240px"></div></div>
                    <div style="height: 900px"></div>
                  </div>
                </div>
                <footer class="ie-choice-foot" data-testid="ie-fixture-foot">
                  <button type="button" class="ie-btn primary" data-testid="ie-fixture-dismiss">知道了</button>
                </footer>
              </div>
            </div>`);
    });

    const modal = page.getByTestId("ie-fixture-modal");
    const box = (await modal.boundingBox())!;
    expect(box.x).toBeCloseTo(0, 0);
    expect(box.width).toBeCloseTo(320, 0);
    expect(box.y + box.height).toBeCloseTo(568, 0);

    const required = (await page.getByTestId("ie-fixture-required").boundingBox())!;
    expect(required.width).toBeLessThanOrEqual(1);
    expect(required.height).toBeLessThanOrEqual(1);

    for (const key of ["ie-fixture-undo", "ie-fixture-collapse", "ie-fixture-dismiss"]) {
        const target = (await page.getByTestId(key).boundingBox())!;
        expect(target.width).toBeGreaterThanOrEqual(44);
        expect(target.height).toBeGreaterThanOrEqual(44);
    }
    const dismiss = (await page.getByTestId("ie-fixture-dismiss").boundingBox())!;
    expect(dismiss.width).toBeGreaterThan(box.width * 0.8);

    const body = page.getByTestId("ie-fixture-body");
    expect(await body.evaluate((element) => element.scrollHeight > element.clientHeight + 100)).toBe(true);
    expect(await body.evaluate((element) => {
        element.scrollTop = 120;
        return element.scrollTop > 0;
    })).toBe(true);
    expect(await page.getByTestId("ie-fixture-options").evaluate((element) => {
        const style = getComputedStyle(element);
        return style.maxHeight === "none" && style.overflow === "visible";
    })).toBe(true);

    // The head stays put while the body scrolls: the sheet owns the scroll.
    const head = (await modal.locator(".ie-choice-head").boundingBox())!;
    const foot = (await page.getByTestId("ie-fixture-foot").boundingBox())!;
    expect(head.y).toBeGreaterThanOrEqual(box.y - 1);
    expect(head.y).toBeLessThan(box.y + 8);
    expect(foot.y + foot.height).toBeLessThanOrEqual(568 + 1);
    expect(foot.y).toBeGreaterThan((await body.boundingBox())!.y);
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

test("a landscape phone keeps the dock, hand and map controls in reach", async ({page}) => {
    await page.setViewportSize({width: 844, height: 390});
    await page.goto("/localIE");

    const dock = page.getByTestId("ie-mobile-dock");
    const bar = dock.locator(".ie-mobile-bar");
    const map = page.locator(".ie-map-region");
    const body = page.getByTestId("ie-mobile-body");
    await expect(dock).toHaveAttribute("data-open", "false");
    await expect(dock).toHaveAttribute("data-tab", "orders");
    await expect(page.getByTestId("ie-desktop-nav")).toHaveCount(0);
    await expect(map).toBeVisible();
    await expect(bar).toBeInViewport({ratio: 1});

    const closedDock = (await dock.boundingBox())!;
    expect(closedDock.y + closedDock.height).toBeLessThanOrEqual(390);
    expect((await map.boundingBox())!.height).toBeGreaterThan(0);

    await dock.getByTestId("ie-mobile-tab-hand").tap();
    await expect(dock).toHaveAttribute("data-open", "true");
    await expect(dock).toHaveAttribute("data-tab", "hand");
    expect((await body.boundingBox())!.height).toBeGreaterThanOrEqual(90);
    await expect(bar).toBeInViewport({ratio: 1});

    await dock.getByTestId("ie-mobile-expand").tap();
    await expect(dock).toHaveAttribute("data-expanded", "true");
    expect((await body.boundingBox())!.height).toBeGreaterThanOrEqual(390 / 2);
    await expect(bar).toBeInViewport({ratio: 1});
    const expandedDock = (await dock.boundingBox())!;
    expect(expandedDock.y + expandedDock.height).toBeLessThanOrEqual(390);

    const firstHandRow = dock.locator(".ie-hand .ie-card-open").first();
    await expect(firstHandRow).toBeAttached();
    await firstHandRow.evaluate((row) => row.scrollIntoView({block: "nearest", inline: "nearest"}));
    expect(await firstHandRow.evaluate((row) => {
        const rowBox = row.getBoundingClientRect();
        const bodyBox = row.closest(".ie-mobile-body")!.getBoundingClientRect();
        return rowBox.height > 0 && rowBox.top >= Math.max(bodyBox.top, 0) - 1 &&
            rowBox.bottom <= Math.min(bodyBox.bottom, window.innerHeight) + 1;
    })).toBe(true);
});

test("the setup pages are fingertip targets at 320 px", async ({page}) => {
    // `?solo=1` is the seat-setup entrance: the screen is the page, no menu.
    await page.goto("/localIE?solo=1");
    const seats = page.getByTestId("ie-local-bot-seats");
    await expect(seats).toBeVisible();
    // Each checkbox lives inside its chip label; the label is the target.
    await expect(seats.locator(".ie-local-bot-seat")).toHaveCount(6);

    for (const power of ["GE", "UK", "FR", "AU", "RU", "OT"]) {
        const chip = page.getByTestId(`ie-local-bot-${power}`);
        const box = (await chip.locator("xpath=..").boundingBox())!;
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(320);
    }
    const start = page.getByTestId("ie-start-match");
    expect((await start.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    await page.goto("/localIE/solo");
    for (const power of ["GE", "UK", "FR", "AU", "RU", "OT"]) {
        const box = (await page.locator(`.ie-solo-power[data-power="${power}"]`).boundingBox())!;
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.x + box.width).toBeLessThanOrEqual(320);
    }
    const solo = page.getByTestId("ie-solo-start");
    expect((await solo.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("an opened hand card's operations are fingertip targets", async ({page}) => {
    await page.goto("/localIE");
    await page.getByTestId("ie-mobile-tab-hand").tap();
    const card = page.locator(".ie-hand .ie-card").first();
    await card.locator(".ie-card-open").tap();
    const buttons = card.locator(".ie-card-body-actions button");
    await expect(buttons.first()).toBeVisible();
    expect(await buttons.evaluateAll((nodes) => nodes.every((node) => node.getBoundingClientRect().height >= 44))).toBe(true);
    // The row rule at 36 px is one selector deeper, so it must not win back.
    expect(await card.locator(".ie-card-open").evaluate((node) => node.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
});

/**
 * A synthetic touch gesture. React's root listeners need `bubbles` and a pointer
 * id, and `dispatchEvent` never synthesizes the trailing click the browser
 * makes on release, so a suppression test has to send that click itself.
 */
const gesture = (page: import("@playwright/test").Page, selector: string, from: {x: number; y: number}, to: {x: number; y: number}) =>
    page.locator(selector).first().evaluate((element, {from, to}) => {
        const init = (x: number, y: number): PointerEventInit => ({
            bubbles: true, cancelable: true, composed: true, pointerId: 1, pointerType: "touch", isPrimary: true,
            clientX: x, clientY: y, buttons: 1,
        });
        element.dispatchEvent(new PointerEvent("pointerdown", init(from.x, from.y)));
        element.dispatchEvent(new PointerEvent("pointermove", init(to.x, to.y)));
        element.dispatchEvent(new PointerEvent("pointerup", {...init(to.x, to.y), buttons: 0}));
    }, {from, to});

test("dragging the title bar moves the sheet through its three positions", async ({page}) => {
    await page.goto("/localIE");
    const dock = page.getByTestId("ie-mobile-dock");
    await expect(dock).toHaveAttribute("data-open", "false");
    const bar = await page.getByTestId("ie-mobile-toggle").boundingBox();
    const x = bar!.x + 2;
    const y = bar!.y + bar!.height / 2;

    await gesture(page, ".ie-mobile-bar", {x, y: y + 10}, {x, y}); // a short press is not a drag
    await gesture(page, ".ie-mobile-bar", {x, y: y + 10}, {x, y: y - 60});
    await expect(dock).toHaveAttribute("data-open", "true");
    await expect(dock).toHaveAttribute("data-expanded", "false");

    const barNow = await page.getByTestId("ie-mobile-toggle").boundingBox();
    await gesture(page, ".ie-mobile-bar", {x, y: barNow!.y + 20}, {x, y: barNow!.y - 60});
    await expect(dock).toHaveAttribute("data-expanded", "true");

    const fullBar = await page.getByTestId("ie-mobile-toggle").boundingBox();
    await gesture(page, ".ie-mobile-bar", {x, y: fullBar!.y + 10}, {x, y: fullBar!.y + 80});
    await expect(dock).toHaveAttribute("data-expanded", "false");
    await expect(dock).toHaveAttribute("data-open", "true");
});

test("swiping the body steps pages and stops at both ends", async ({page}) => {
    await page.goto("/localIE");
    const dock = page.getByTestId("ie-mobile-dock");
    await page.getByTestId("ie-mobile-tab-orders").tap();
    await expect(dock).toHaveAttribute("data-tab", "orders");

    const body = (await page.getByTestId("ie-mobile-body").boundingBox())!;
    const mid = {x: body.x + body.width / 2, y: body.y + body.height / 2};
    const swipe = (dx: number) => gesture(page, ".ie-mobile-body", mid, {x: mid.x + dx, y: mid.y});

    await swipe(120); // right: already first
    await expect(dock).toHaveAttribute("data-tab", "orders");
    await swipe(-120);
    await expect(dock).toHaveAttribute("data-tab", "hand");
    await swipe(-120);
    await expect(dock).toHaveAttribute("data-tab", "panel");
    await swipe(120);
    await expect(dock).toHaveAttribute("data-tab", "hand");
});

test("a swipe's release does not also press the control under the finger", async ({page}) => {
    await page.goto("/localIE");
    const dock = page.getByTestId("ie-mobile-dock");
    await page.getByTestId("ie-mobile-tab-orders").tap();
    const body = (await page.getByTestId("ie-mobile-body").boundingBox())!;
    const mid = {x: body.x + body.width / 2, y: body.y + body.height / 2};
    await gesture(page, ".ie-mobile-body", mid, {x: mid.x - 120, y: mid.y});
    await expect(dock).toHaveAttribute("data-tab", "hand");

    // The browser would now synthesize a click at the release point: here the
    // Orders tab, which would step the page back.  The dock must swallow
    // exactly that one click, not the reader's next tap.
    await page.getByTestId("ie-mobile-tab-orders").evaluate((element) => {
        element.dispatchEvent(new MouseEvent("click", {bubbles: true, clientX: 40, clientY: 560}));
    });
    await expect(dock).toHaveAttribute("data-tab", "hand");
    await page.getByTestId("ie-mobile-tab-log").tap();
    await expect(dock).toHaveAttribute("data-tab", "log");
});

/**
 * The Orders page's first screen used to be heading + tabs + unit picker +
 * "now available" — four rows, all fingertip-tall, ahead of the action list, so
 * at 320×568 no action was on screen.  This walks a real match to the action
 * phase and proves the first action row is inside the body's scroll port at
 * four phone sizes, including the two landscape ones: a half-height landscape
 * sheet has a 92.4 px body at 844×390 and 72 px at 740×360, so its chrome
 * cannot fit above the list and the sheet paints the list first, with the
 * heading, the tabs and the unit strip after it.
 *
 * Some enabled buttons carry legacy test ids (`ie-gw-march`, …) instead of
 * `ie-action-now-<id>`, and a hint line sits below the button inside its
 * `ie-action` wrapper, so the boxes measured are the buttons themselves.
 */
for (const [width, height] of [[320, 568], [390, 844], [844, 390], [740, 360]]) {
    test(`the first action row is on screen when Orders opens at ${width}×${height}`, async ({page}) => {
        await page.setViewportSize({width: 1440, height: 900});
        await page.addInitScript(() => {
            localStorage.setItem("ie_map_view", "sheet");
            localStorage.setItem("ie_confirm_actions", "off");
            localStorage.setItem("ie_local_bot_seats", JSON.stringify(["UK", "FR", "AU", "RU", "OT"]));
        });
        await page.goto("/localIE?solo=1");
        await page.getByTestId("ie-start-match").click();
        await expect(page.getByTestId("ie-mobile-dock")).toBeAttached();

        const phase = () => page.locator(".ie-track-step button[aria-current]").innerText();
        const press = async (id: string) => {
            const button = page.getByTestId(id).first();
            if (await button.count() === 0) return false;
            if (!(await button.isVisible().catch(() => false))) return false;
            if (!(await button.isEnabled().catch(() => false))) return false;
            await button.click({timeout: 3000});
            return true;
        };
        // Prep and diplomacy are the seat's own exits; the bots take theirs.
        await expect.poll(async () => {
            const now = await phase();
            if (now.includes("行动")) return "行动";
            if (now.includes("准备")) await press("ie-finish-prep");
            else if (now.includes("外交")) {
                if (!(await press("ie-open-home-card"))) {
                    const card = page.locator('[data-testid^="ie-choose-home-"]').first();
                    if (await card.count() > 0) await card.click({timeout: 3000}).catch(() => undefined);
                    else if (!(await press("ie-finish-negotiation"))) await press("ie-end-diplomacy");
                }
            }
            return now;
        }, {timeout: 90_000, intervals: [500]}).toBe("行动");

        // An impulse runs only after a card is played for CP.
        await page.setViewportSize({width: 800, height: 900});
        await page.getByTestId("ie-tray-toggle").click();
        await page.locator(".ie-hand .ie-card-open").first().click();
        await page.locator('[data-testid^="ie-play-cp-"]').first().click();
        await expect(page.getByTestId("ie-dock-summary")).toContainText("请选择行动");

        // Pick Berlin so the page has a real action list (and the unit picker),
        // then bring the dock up on Orders.
        await page.setViewportSize({width, height});
        await page.getByTestId("ie-map-find").click();
        await page.getByTestId("ie-picker-search").fill("柏林");
        await page.getByTestId("ie-picker-item-berlin").click();
        await page.getByTestId("ie-mobile-tab-orders").click();
        await page.waitForTimeout(1200);

        const port = (await page.getByTestId("ie-turn-panel-action").boundingBox())!;
        // The rows' own buttons: some enabled buttons carry legacy ids
        // (`ie-gw-march`, …) instead of `ie-action-now-<id>`, and a hint sits
        // below the button inside its `ie-action` wrapper, so neither the button
        // test ids nor the wrapper heights can locate the first row.
        const rows = page.locator(".ie-mobile-dock .ie-orders-pane-actions .ie-action-now .ie-action > .ie-btn");
        const row = (await rows.first().boundingBox())!;
        const second = await rows.nth(1).boundingBox();
        expect(row.y + row.height).toBeLessThanOrEqual(port.y + port.height + 1);
        expect(second === null || second.y < port.y + port.height).toBe(true);
        // The map keeps its 150 px floor while the half sheet is open in
        // portrait.  A landscape table has the sheet's own 36 dvh against the
        // viewport's 390 px, so there the map only has to stay visible.
        const map = (await page.locator(".ie-map-region").boundingBox())!.height;
        if (height > 500) expect(map).toBeGreaterThanOrEqual(150);
        else expect(map).toBeGreaterThan(0);
    });
}
