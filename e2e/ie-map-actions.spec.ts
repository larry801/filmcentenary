import {expect, test, type Page} from "@playwright/test";

/**
 * The map's own action entry: right-click, long-press, or the space card's Actions
 * button, with the popover titled by its own space.  The rows are
 * `spaceActionModel.test.ts`'s job; this spec proves the entry and the close paths.
 */
const popover = (page: Page) => page.getByTestId("ie-space-actions-popover");
const popoverTitle = (page: Page) => page.getByTestId("ie-space-actions-title");
const cardTitle = (page: Page) => page.locator('[data-testid="ie-space-card"] .ie-space-card-title');

/**
 * The centre of a space's printed marker, in client pixels: the group also holds
 * nameplates and counters, so the first shape inside it is the marker.  The map
 * mounts after the board's first measurement, hence the poll.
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

/**
 * Click Berlin until the card names it: the panel re-frames the map after
 * measuring, so a marker read a moment earlier can move from under the click
 * (a single click flaked one run in three).
 */
const selectBerlin = async (page: Page) => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
        const berlin = await markerPoint(page, "berlin");
        await page.mouse.click(berlin.x, berlin.y);
        try {
            await expect(cardTitle(page)).toHaveText(/柏林|Berlin/, {timeout: 2000});
            return;
        } catch (error) {
            if (attempt === 4) throw error;
        }
    }
};

/** Right-click Berlin until its popover opens (the same re-frame race). */
const openBerlinPopover = async (page: Page) => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
        const berlin = await markerPoint(page, "berlin");
        await page.mouse.click(berlin.x, berlin.y, {button: "right"});
        try {
            await expect(popover(page)).toBeVisible({timeout: 2000});
            return;
        } catch (error) {
            if (attempt === 4) throw error;
        }
    }
};

test("right-clicking a space opens its actions and Escape closes them", async ({page}) => {
    await page.goto("/localIE");
    await openBerlinPopover(page);
    // The title names the space the popover is about, never the card beneath.
    await expect(popoverTitle(page)).toHaveText(/柏林|Berlin/);

    // Escape belongs to the popover, and leaves the board alone.
    await page.keyboard.press("Escape");
    await expect(popover(page)).toHaveCount(0);
});

test("an outside press closes the popover", async ({page}) => {
    await page.goto("/localIE");
    // A right-click opens the card without selecting, so select first for a title.
    await selectBerlin(page);
    await openBerlinPopover(page);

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
    await page.getByTestId("ie-space-actions-close").click();
    await expect(popover(page)).toHaveCount(0);
});

/**
 * The hover card: reported as "地块tooltip 内容太少 只显示有几个单位" — it used to say
 * who the space was, and only a stack of more than three counters opened a card.
 * It now names the space, its control and key class, lists its counters, and the
 * map's "i" button opens it for the selected space.
 */
// Addressed by the space it describes (`ie-stack-popover-<id>`), so no stale card answers.
const tooltip = (page: Page) => page.locator('.ie-stack-popover[data-kind="space"]');

/** Hover Berlin until the card names it (the panel re-frames after measuring). */
const hoverBerlin = async (page: Page) => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
        const berlin = await markerPoint(page, "berlin");
        await page.mouse.move(berlin.x, berlin.y);
        try {
            await expect(tooltip(page)).toBeVisible({timeout: 2000});
            await expect(tooltip(page)).toContainText(/柏林|Berlin/);
            return;
        } catch (error) {
            if (attempt === 4) throw error;
        }
    }
};

test("hovering a space opens a card with its control, key type and units", async ({page}) => {
    await page.goto("/localIE");
    await hoverBerlin(page);

    // The card is the space's record, not a count of counters.
    await expect(tooltip(page).getByTestId(/ie-stack-popover-[a-z-]+-control$/)).toBeVisible();
    await expect(tooltip(page).getByTestId(/ie-stack-popover-[a-z-]+-units$/)).toContainText(/单位|Units/);
    await expect(tooltip(page).getByTestId(/ie-stack-popover-[a-z-]+-type$/)).toContainText(/首都|Capital/);
    // A spectating-free hotseat always knows the seat, so the supply line shows.
    await expect(tooltip(page).getByTestId(/ie-stack-popover-[a-z-]+-supply$/)).toBeVisible();

    await page.mouse.move(4, 4);
    await expect(tooltip(page)).toHaveCount(0);
});

test("the map's info button opens the card for the selected space", async ({page}) => {
    await page.goto("/localIE");
    await selectBerlin(page);
    // The first selection opens the Orders drawer beside the bar's column; the
    // legend's info button sits on the drawer's row, so it becomes pressable
    // only once the drawer is closed.
    await page.getByTestId("ie-panel-close").click();
    await expect(page.locator(".ie-turn-slot")).toHaveAttribute("data-open", "false");

    const button = page.getByTestId("ie-map-space-info");
    await expect(button).toBeVisible();
    await button.click();
    await expect(tooltip(page)).toBeVisible();
    await expect(tooltip(page)).toContainText(/柏林|Berlin/);
    await expect(tooltip(page).getByTestId(/ie-stack-popover-[a-z-]+-control$/)).toBeVisible();

    // The card's own close button dismisses it, and the button reads closed.
    await tooltip(page).getByRole("button", {name: /关闭|Close/}).click();
    await expect(tooltip(page)).toHaveCount(0);
    await expect(button).toHaveAttribute("aria-expanded", "false");
});

test.describe("on a phone", () => {
    test.use({isMobile: true, hasTouch: true, viewport: {width: 390, height: 844}});

    test("the card keeps its Actions button and a long-press opens the popover", async ({page}) => {
        await page.goto("/localIE");
        await selectBerlin(page);

        // The dock owns Orders on a phone; the map-first Actions button stays on the card.
        const button = page.getByTestId("ie-open-actions");
        await expect(button).toBeVisible();
        const box = await button.boundingBox();
        expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);

        // A touch long-press arrives as a `contextmenu`; dispatch it at the marker.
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

        // It fits the viewport: the stage clips and the card scrolls.
        const card = await popover(page).boundingBox();
        expect(card).not.toBeNull();
        expect(card!.x).toBeGreaterThanOrEqual(0);
        expect(card!.y).toBeGreaterThanOrEqual(0);
        expect(card!.x + card!.width).toBeLessThanOrEqual(390);
    });

    /**
     * The drawer's gutter is desktop geometry and used to leak onto the phone: a
     * decision or battle sets `panelOpen`, so `data-orders-open` was true at 390 px
     * and the footer's 358 px padding wrapped the legend one glyph per line and
     * squeezed the stage to zero.  Hence: open the drawer at 1440 px first.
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

/**
 * The map's framing bar: three controls and a menu, down from eleven chips (the
 * presentation, atlas sheets, theatre list and printed-board link moved into the
 * 视图 popover).  `barControls` reads the bar's children and last right edge — the
 * row is absolutely positioned, so "fits" means that edge, not the scroll width.
 */
const barControls = async (page: Page) => page.evaluate(() => {
    const bar = document.querySelector('[data-testid="ie-map-views"]');
    if (bar === null) return null;
    const children = [...bar.querySelectorAll(":scope > button, :scope > a, :scope > select")];
    const stage = document.querySelector(".ie-map-stage");
    return {
        controls: children.map((node) => node.getAttribute("data-testid") ?? node.tagName.toLowerCase()),
        scrollWidth: bar.scrollWidth,
        clientWidth: bar.clientWidth,
        lastRight: Math.max(...children.map((node) => node.getBoundingClientRect().right)),
        stageRight: stage === null ? null : stage.getBoundingClientRect().right,
    };
});

test.describe("map space search", () => {
    test("search keeps the drawer and selection, and respects composition and keyboard focus", async ({page}) => {
        await page.goto("/localIE");
        const find = page.getByTestId("ie-map-find");
        const search = page.getByTestId("ie-picker-search");
        await find.click();
        await expect(search).toBeFocused();
        await search.fill("柏林");
        await search.dispatchEvent("keydown", {key: "Enter", isComposing: true, bubbles: true});
        await expect(search).toBeFocused();
        await search.press("Enter");
        await expect(cardTitle(page)).toHaveText(/柏林|Berlin/);
        await expect(find).toHaveAttribute("aria-expanded", "false");
        await expect(page.getByTestId("ie-dock")).toBeVisible();

        await find.click();
        await expect(search).toHaveValue("");
        const rows = page.getByTestId("ie-picker-list").locator(".ie-picker-item");
        await search.press("Enter");
        await expect(rows.first()).toBeFocused();
        await page.keyboard.press("ArrowDown");
        await expect(rows.nth(1)).toBeFocused();
        await page.keyboard.press("End");
        await expect(rows.last()).toBeFocused();
        await page.keyboard.press("Escape");
        await expect(find).toBeFocused();
        await expect(page.getByTestId("ie-dock")).toBeVisible();
        await expect(cardTitle(page)).toHaveText(/柏林|Berlin/);

        await find.click();
        await search.fill("paris");
        await search.press("ArrowDown");
        await page.keyboard.press("Tab");
        await expect(page.getByTestId("ie-picker-locate-paris")).toBeFocused();
        await page.keyboard.press("Enter");
        await expect(search).toBeHidden();
        await expect(cardTitle(page)).toHaveText(/柏林|Berlin/);
    });

    test("view and find stay usable alongside the hand and dismiss on outside press", async ({page}) => {
        await page.goto("/localIE");
        // The bar's card dock: a card's chip opens the hand drawer on that card.
        const cardChip = page.locator('[data-testid^="ie-map-hud-card-"]').first();
        await cardChip.click();
        const hand = page.getByTestId("ie-hand-tray");
        await expect(hand).toBeVisible();
        await page.getByTestId("ie-map-menu").click();
        const menu = page.getByTestId("ie-map-menu-panel");
        await expect(menu).toBeVisible();
        await page.getByTestId("ie-map-find").click();
        await expect(menu).toBeHidden();
        const panel = page.getByTestId("ie-picker-panel");
        await expect(panel).toBeVisible();
        const drawer = (await hand.boundingBox())!;
        expect((await panel.boundingBox())!.x).toBeGreaterThanOrEqual(drawer.x + drawer.width);
        await page.keyboard.press("Escape");
        await expect(panel).toBeHidden();
    });
});

test.describe("the map's framing menu", () => {
    test("the bar is view, find and full screen, and the menu holds the rest", async ({page}) => {
        await page.goto("/localIE");
        await expect(page.getByTestId("ie-map-views")).toBeVisible();
        const bar = await barControls(page);
        expect(bar).not.toBeNull();
        expect(bar!.controls).toEqual(["ie-map-menu", "ie-map-find", "ie-map-fullscreen"]);
        expect(bar!.lastRight).toBeLessThanOrEqual(bar!.stageRight!);

        const panel = page.getByTestId("ie-map-menu-panel");
        await expect(panel).toBeHidden();
        await page.getByTestId("ie-map-menu").click();
        await expect(panel).toBeVisible();
        for (const id of [
            "ie-map-view-sheet", "ie-map-view-table", "ie-map-section-europeAmerica",
            "ie-map-section-asia", "ie-map-section-africa", "ie-map-fit", "ie-map-capital",
            "ie-map-theatre", "ie-map-printed-board",
        ]) {
            await expect(page.getByTestId(id)).toBeAttached();
        }

        await page.getByTestId("ie-map-section-africa").click();
        await expect(panel).toBeHidden();
    });

    test("Escape and an outside press close the menu", async ({page}) => {
        await page.goto("/localIE");
        const panel = page.getByTestId("ie-map-menu-panel");
        await page.getByTestId("ie-map-menu").click();
        await expect(panel).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(panel).toBeHidden();

        await page.getByTestId("ie-map-menu").click();
        await expect(panel).toBeVisible();
        // A press on the map, well clear of the menu's own top-left corner.
        const map = (await page.getByTestId("ie-map").filter({visible: true}).first().boundingBox())!;
        await page.mouse.click(map.x + map.width * 0.75, map.y + map.height * 0.8);
        await expect(panel).toBeHidden();
    });

    test("full screen hides the chrome, keeps the HUD and exits with Escape", async ({page}) => {
        await page.goto("/localIE");
        await page.getByTestId("ie-map-fullscreen").click();

        // The body class is the contract; the site bar and the strip follow it.
        await expect(page.locator("body")).toHaveClass(/ie-map-fullscreen/);
        await expect(page.locator(".MuiAppBar-root")).toBeHidden();
        await expect(page.getByTestId("ie-track-strip")).toBeHidden();
        await expect(page.locator(".ie-map-footer")).toBeHidden();
        await expect(page.getByTestId("ie-map-hud")).toBeVisible();
        // The five docks are chips of their own; the bar prints no seat name
        // and no CP (both would be second copies of the strip and the dock).
        for (const dock of ["战局", "记录", "行动", "空间"]) {
            await expect(page.getByTestId(`ie-map-hud-dock-${dock}`)).toBeVisible();
        }
        await expect(page.getByTestId("ie-map-hud-seat")).toHaveCount(0);
        await expect(page.getByTestId("ie-map-hud-cp")).toHaveCount(0);

        const board = await page.locator(".ie-board").boundingBox();
        const viewport = page.viewportSize()!;
        expect(board!.height).toBeGreaterThan(viewport.height - 4);

        // Every dock is one press away, and opening it does not leave the mode.
        const drawer = page.locator(".ie-turn-slot");
        await expect(drawer).toHaveAttribute("data-open", "false");
        await page.getByTestId("ie-map-hud-dock-记录").click();
        await expect(drawer).toHaveAttribute("data-open", "true");
        await expect(drawer).toHaveAttribute("data-dock", "true");
        await expect(page.getByTestId("ie-turn-panel-log")).toBeVisible();
        await expect(page.getByTestId("ie-turn-tabs")).toHaveCount(0);
        await expect(page.locator("body")).toHaveClass(/ie-map-fullscreen/);
        // The first Escape closes the drawer (the drawer owns the key first)...
        await page.keyboard.press("Escape");
        await expect(drawer).toHaveAttribute("data-open", "false");
        await expect(page.locator("body")).toHaveClass(/ie-map-fullscreen/);
        // ...the next one leaves the full screen.
        await page.keyboard.press("Escape");
        await expect(page.locator("body")).not.toHaveClass(/ie-map-fullscreen/);
        await expect(page.getByTestId("ie-track-strip")).toBeVisible();
    });

    test.describe("on a short laptop screen", () => {
        // 1000x690 is a 13" laptop at 125 % scaling, under the board's
        // `max-height: 699px` breakpoint (chrome is a scrolling block).  Full screen
        // must own the whole viewport, not its upper half.
        test.use({viewport: {width: 1000, height: 690}});

        test("the map fills the height, with no empty half below it", async ({page}) => {
            await page.goto("/localIE");
            await page.getByTestId("ie-map-fullscreen").click();
            await expect(page.locator("body")).toHaveClass(/ie-map-fullscreen/);

            const table = (await page.locator(".ie-table").boundingBox())!;
            const region = (await page.locator(".ie-map-region").boundingBox())!;
            const stage = (await page.getByTestId("ie-map").filter({visible: true}).first().boundingBox())!;
            expect(table.height).toBeGreaterThan(690 - 2);
            expect(region.height).toBeGreaterThan(690 - 2);
            // The board does not scroll: everything was laid out where it is.
            expect(await page.evaluate(() => document.documentElement.scrollHeight))
                .toBeLessThanOrEqual(690);
            // And the map reaches the bottom edge, with only the legend strip below.
            expect(stage.y + stage.height).toBeGreaterThan(690 - 60);
        });
    });

    test("the strip's round button enters the mode too", async ({page}) => {
        await page.goto("/localIE");
        await page.getByTestId("ie-map-fullscreen-toggle").click();
        await expect(page.locator("body")).toHaveClass(/ie-map-fullscreen/);
        // The HUD's exit is the way back out with the mouse.
        await page.getByTestId("ie-map-fullscreen-exit").click();
        await expect(page.locator("body")).not.toHaveClass(/ie-map-fullscreen/);
    });

    test("the HUD's card chips open the hand drawer itself", async ({page}) => {
        await page.goto("/localIE");
        await page.getByTestId("ie-map-fullscreen").click();
        // The mode hides the status row, so the bar's cards are the hand's only
        // route there ("帝国挽歌全屏模式找不到手牌面板"): one chip per card.
        const tray = page.getByTestId("ie-hand-tray");
        await expect(tray).toBeHidden();
        const cards = page.locator('[data-testid^="ie-map-hud-card-"][data-dock]');
        const count = await cards.count();
        expect(count).toBeGreaterThan(0);
        const button = cards.first();
        await button.click();
        await expect(tray).toBeVisible();
        await expect(tray).toHaveAttribute("data-open", "true");
        // The drawer prints the hand's rows themselves (no head, no chain): its
        // own address stays `ie-hand-tray`, with `data-light` saying what it shows.
        await expect(tray).toHaveAttribute("data-light", "true");
        const cardId = (await button.getAttribute("data-dock"))!;
        await expect(tray.locator(`[data-testid="ie-card-${cardId}"]`)).toBeVisible();

        // It is the table's left-edge drawer: flush left, its own width, and as
        // tall as the table — not the old bottom sheet.
        const table = (await page.locator(".ie-table").boundingBox())!;
        const sheet = (await tray.boundingBox())!;
        const hud = (await page.getByTestId("ie-map-hud").boundingBox())!;
        expect(sheet.x).toBeLessThanOrEqual(1);
        expect(sheet.y).toBeGreaterThanOrEqual(table.y - 1);
        expect(sheet.width).toBeGreaterThanOrEqual(240);
        expect(sheet.width).toBeLessThanOrEqual(349);
        expect(sheet.y + sheet.height).toBeGreaterThanOrEqual(table.y + table.height - 2);
        // An open drawer covers the bar's column, so the bar steps clear of it:
        // it returns at the map's bottom-right, where its cards still close the
        // drawer (a second press on the same chip folds it again).
        expect(hud.x).toBeGreaterThanOrEqual(sheet.x + sheet.width - 1);

        // The map kept its height: the drawer is drawn over it, not in its grid.
        const board = await page.locator(".ie-board").boundingBox();
        expect(board!.height).toBeGreaterThan(900 - 4);

        // It closes again from the bar's own way back, and the mode survives.
        await page.keyboard.press("Escape");
        await expect(tray).toBeHidden();
        await expect(page.locator("body")).toHaveClass(/ie-map-fullscreen/);

        // The drawer owns `Esc` first, like the Orders drawer: close, then leave.
        await button.click();
        await expect(tray).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(tray).toBeHidden();
        await expect(page.locator("body")).toHaveClass(/ie-map-fullscreen/);
        await page.keyboard.press("Escape");
        await expect(page.locator("body")).not.toHaveClass(/ie-map-fullscreen/);
    });

    test("the floating bar's docks and card chips open exclusive left drawers", async ({page}) => {
        await page.goto("/localIE");
        const orders = page.locator(".ie-turn-slot");
        const hand = page.getByTestId("ie-hand-tray");
        const footer = page.locator(".ie-map-footer");
        const table = (await page.locator(".ie-table").boundingBox())!;
        await expect(orders).toBeHidden();
        await expect(hand).toBeHidden();
        // The status row's text toggles are gone; the bar owns both routes.
        await expect(page.getByTestId("ie-panel-toggle")).toHaveCount(0);
        await expect(page.getByTestId("ie-hand-toggle")).toHaveCount(0);
        // It is a column, not a row: the docks sit above the drawer switch.
        const docksBox = (await page.getByTestId("ie-map-hud-docks").boundingBox())!;
        const drawerButton = (await page.getByTestId("ie-map-hud-drawer").boundingBox())!;
        expect(drawerButton.y).toBeGreaterThanOrEqual(docksBox.y + docksBox.height - 1);
        // The column runs docks → cards → drawer switch, top to bottom.
        const cardsBox = (await page.getByTestId("ie-map-hud-cards").boundingBox())!;
        expect(cardsBox.y).toBeGreaterThanOrEqual(docksBox.y + docksBox.height - 1);
        expect(drawerButton.y).toBeGreaterThanOrEqual(cardsBox.y + cardsBox.height - 1);

        // A dock: flush left, and the space card steps aside on the left.
        await page.getByTestId("ie-map-hud-dock-行动").click();
        await expect(orders).toBeVisible();
        await expect(orders).toHaveAttribute("data-open", "true");
        const ordersBox = (await orders.boundingBox())!;
        expect(ordersBox.x).toBeLessThanOrEqual(table.x + 1);
        expect(ordersBox.width).toBeGreaterThanOrEqual(240);
        expect(ordersBox.width).toBeLessThanOrEqual(349);
        expect(await footer.evaluate((node) => getComputedStyle(node).paddingLeft)).toBe("358px");

        // A card chip: opening the hand closes the drawer, and the gutter follows it.
        await page.locator('[data-testid^="ie-map-hud-card-"][data-dock]').first().click();
        await expect(hand).toBeVisible();
        await expect(hand).toHaveAttribute("data-open", "true");
        await expect(orders).toBeHidden();
        await expect(orders).toHaveAttribute("data-open", "false");
        const handBox = (await hand.boundingBox())!;
        expect(handBox.x).toBeLessThanOrEqual(table.x + 1);
        expect(handBox.width).toBeGreaterThanOrEqual(240);
        expect(handBox.width).toBeLessThanOrEqual(349);
        expect(await footer.evaluate((node) => getComputedStyle(node).paddingLeft)).toBe("358px");

        // Esc closes it, and the gutter returns with it.
        await page.keyboard.press("Escape");
        await expect(hand).toBeHidden();
        expect(await footer.evaluate((node) => getComputedStyle(node).paddingLeft)).toBe("0px");

        // Opening a dock again is one press; the two never sit side by side.
        await page.getByTestId("ie-map-hud-dock-战局").click();
        await expect(orders).toBeVisible();
        await expect(hand).toBeHidden();
    });
});

test.describe("the framing menu and full screen on a phone", () => {
    test.use({viewport: {width: 390, height: 844}, hasTouch: true, isMobile: true});

    test("space search resets empty results and keeps both row actions reachable", async ({page}) => {
        await page.goto("/localIE");
        await page.getByTestId("ie-map-find").tap();
        const search = page.getByTestId("ie-picker-search");
        await search.fill("zzzzzz");
        await page.getByTestId("ie-picker-reset").tap();
        await expect(search).toHaveValue("");
        await expect(search).toBeFocused();
        const slot = page.locator(".ie-map-picker-slot");
        expect(await slot.evaluate((node) => node.scrollWidth <= node.clientWidth &&
            node.getBoundingClientRect().bottom <= node.closest(".ie-map-stage")!.getBoundingClientRect().bottom)).toBe(true);
        await search.fill("Berlin");
        for (const id of ["ie-picker-item-berlin", "ie-picker-locate-berlin", "ie-picker-close"]) {
            const box = (await page.getByTestId(id).boundingBox())!;
            expect(box.width).toBeGreaterThanOrEqual(44);
            expect(box.height).toBeGreaterThanOrEqual(44);
        }
        await page.getByTestId("ie-picker-item-berlin").tap();
        await expect(slot).toBeHidden();
        await expect(cardTitle(page)).toHaveText(/柏林|Berlin/);
    });

    test("three controls fit the row and the menu opens as a sheet", async ({page}) => {
        await page.goto("/localIE");
        // The board mounts its map after its first measurement; wait for the bar.
        await expect(page.getByTestId("ie-map-views")).toBeVisible();
        const bar = await barControls(page);
        expect(bar).not.toBeNull();
        expect(bar!.controls).toEqual(["ie-map-menu", "ie-map-find", "ie-map-fullscreen"]);
        // The row must not run past the map at 390 px, which the old chip row got
        // from `display: none`; the 1-2 px scroll overshoot is hit-area insets.
        expect(bar!.lastRight).toBeLessThanOrEqual(bar!.stageRight!);
        expect(bar!.scrollWidth).toBeLessThanOrEqual(bar!.clientWidth + 4);

        await page.getByTestId("ie-map-menu").click();
        const panel = page.getByTestId("ie-map-menu-panel");
        await expect(panel).toBeVisible();
        const box = (await panel.boundingBox())!;
        expect(box.width).toBeGreaterThan(390 * 0.8);
        // The three sheets are real rows here, not hidden in the theatre select.
        for (const id of ["ie-map-section-europeAmerica", "ie-map-section-asia", "ie-map-section-africa"]) {
            await expect(page.getByTestId(id)).toBeVisible();
        }
        // A fingertip row, not a 28 px desktop chip.
        const chip = await page.getByTestId("ie-map-section-africa").boundingBox();
        expect(chip!.height).toBeGreaterThanOrEqual(40);
    });

    test("full screen keeps the dock and the HUD above it", async ({page}) => {
        await page.goto("/localIE");
        await page.getByTestId("ie-map-fullscreen").click();
        await expect(page.locator(".MuiAppBar-root")).toBeHidden();
        await expect(page.getByTestId("ie-track-strip")).toBeHidden();
        // The dock is the phone's only route to Orders / Hand / Mat / Log.
        const dock = page.getByTestId("ie-mobile-dock");
        await expect(dock).toBeVisible();
        expect((await dock.boundingBox())!.height).toBeLessThanOrEqual(60);
        // The HUD sits above the dock's bar, not on top of its tabs, and under
        // the framing row's own icons (it is the icon-only exit there).
        const hud = (await page.getByTestId("ie-map-hud").boundingBox())!;
        const views = (await page.getByTestId("ie-map-views").boundingBox())!;
        expect(hud.y).toBeGreaterThanOrEqual(views.y + views.height - 1);
        expect(hud.x).toBeGreaterThanOrEqual(views.x);
        expect(hud.y + hud.height).toBeLessThanOrEqual(844 - 44 + 2);

        // A dock tab still opens its sheet over the map, and the mode survives.
        await page.getByTestId("ie-mobile-tab-log").click();
        await expect(dock).toHaveAttribute("data-open", "true");
        await expect(page.locator("body")).toHaveClass(/ie-map-fullscreen/);

        // Fold the sheet first: the dock sits above the HUD's z-index and would take the press.
        await page.getByTestId("ie-mobile-toggle").click();
        await expect(dock).toHaveAttribute("data-open", "false");
        await page.getByTestId("ie-map-fullscreen-exit").click();
        await expect(page.locator("body")).not.toHaveClass(/ie-map-fullscreen/);
        await expect(page.getByTestId("ie-track-strip")).toBeVisible();
    });
});
