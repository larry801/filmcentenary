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

/**
 * Click Berlin until the card names it.
 *
 * The panel frames the map after its first measurement, so a marker read a
 * moment earlier can move out from under the click.  Re-reading the point and
 * retrying is the honest wait; a single click flaked one run in three.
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

    // Escape belongs to the popover: it closes it and leaves the board alone.
    await page.keyboard.press("Escape");
    await expect(popover(page)).toHaveCount(0);
});

test("an outside press closes the popover", async ({page}) => {
    await page.goto("/localIE");
    // A right-click opens the card but deliberately does not select, so select
    // first — the space card only carries a title for a selected space.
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
    // The docked card is addressed by its own close button.
    await page.getByTestId("ie-space-actions-close").click();
    await expect(popover(page)).toHaveCount(0);
});

/**
 * The hover card.
 *
 * Reported as "地块tooltip 内容太少 只显示有几个单位": hovering a space used
 * to say who it was and nothing else, and only a stack of more than three
 * counters opened a card at all.  The card now names the space, its control and
 * key class, and lists its counters, and a touch reader can open it for the
 * selected space with the map's "i" button.
 */
// The card is addressed by the space it describes (`ie-stack-popover-<id>`),
// so one at a time is on the board and a stale one cannot answer a selector.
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

    // The card is the space's record, not a counter of counters: the control
    // line and the unit section are both there, and the units section names
    // the space rather than only a number.
    await expect(tooltip(page).getByTestId(/ie-stack-popover-[a-z-]+-control$/)).toBeVisible();
    await expect(tooltip(page).getByTestId(/ie-stack-popover-[a-z-]+-units$/)).toContainText(/单位|Units/);
    await expect(tooltip(page).getByTestId(/ie-stack-popover-[a-z-]+-type$/)).toContainText(/首都|Capital/);
    // A spectating-free hotseat always knows the seat, so the supply line shows.
    await expect(tooltip(page).getByTestId(/ie-stack-popover-[a-z-]+-supply$/)).toBeVisible();

    // Moving the pointer off the board closes it.
    await page.mouse.move(4, 4);
    await expect(tooltip(page)).toHaveCount(0);
});

test("the map's info button opens the card for the selected space", async ({page}) => {
    await page.goto("/localIE");
    await selectBerlin(page);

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

/**
 * The map's framing bar is three controls and a menu.
 *
 * It used to print eleven chips over the top-left of the map; the presentation,
 * the atlas sheets, the theatre list and the printed-board link moved into the
 * 视图 popover.  The bar itself is the part that must not overflow, at either
 * width, and the full-screen mode is entered from it and from the strip.
 */
/**
 * The framing bar's own children, its overflow, and how far the last one
 * reaches — the row is absolutely positioned, so "fits" means its right edge,
 * not a scroll width that a chip's 2 px hit-area pseudo-element also counts.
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

test.describe("the map's framing menu", () => {
    test("the bar is view, find and full screen, and the menu holds the rest", async ({page}) => {
        await page.goto("/localIE");
        await expect(page.getByTestId("ie-map-views")).toBeVisible();
        const bar = await barControls(page);
        expect(bar).not.toBeNull();
        expect(bar!.controls).toEqual(["ie-map-menu", "ie-map-find", "ie-map-fullscreen"]);
        expect(bar!.lastRight).toBeLessThanOrEqual(bar!.stageRight!);

        // Closed (and hidden) until asked for, then every old control is there.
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

        // A choice re-frames the map and closes the menu.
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
        await expect(page.getByTestId("ie-map-hud-cp")).toBeVisible();

        // The map took the viewport: the board is the window's height.
        const board = await page.locator(".ie-board").boundingBox();
        const viewport = page.viewportSize()!;
        expect(board!.height).toBeGreaterThan(viewport.height - 4);

        // Orders is still one press away, and opening it does not leave the mode.
        const drawer = page.locator(".ie-turn-slot");
        await expect(drawer).toHaveAttribute("data-open", "false");
        await page.getByTestId("ie-map-hud-orders").click();
        await expect(drawer).toHaveAttribute("data-open", "true");
        await expect(page.getByTestId("ie-dock")).toBeVisible();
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
        // 1000x690 is a 13" laptop at 125 % scaling: under the board's
        // `max-height: 699px` breakpoint, which lays the chrome layout out as a
        // scrolling `display: block`.  The full-screen mode must still own the
        // whole viewport, not the upper half of it.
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
            // And the map itself reaches the bottom edge (the legend is the one
            // strip under it), rather than stopping halfway down.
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

    test("the HUD's Hand button opens the tray as a sheet over the map", async ({page}) => {
        await page.goto("/localIE");
        await page.getByTestId("ie-map-fullscreen").click();
        // The tray is the table's second row and the mode collapses the table to
        // the map, so the row is gone: without the HUD button the hand had no
        // route at all ("帝国挽歌全屏模式找不到手牌面板").
        const tray = page.getByTestId("ie-hand-tray");
        await expect(tray).toBeHidden();
        const button = page.getByTestId("ie-map-hud-hand");
        await expect(button).toHaveAttribute("aria-expanded", "false");
        await button.click();
        await expect(tray).toBeVisible();
        await expect(tray).toHaveAttribute("data-open", "true");
        await expect(button).toHaveAttribute("aria-expanded", "true");

        // The sheet floats over the map, clear of the HUD that opened it and
        // clear of the viewport's bottom edge (so its own controls are usable).
        const sheet = (await tray.boundingBox())!;
        const hud = (await page.getByTestId("ie-map-hud").boundingBox())!;
        expect(sheet.y + sheet.height).toBeLessThanOrEqual(hud.y + 1);
        expect(sheet.x).toBeGreaterThanOrEqual(0);
        expect(sheet.x + sheet.width).toBeLessThanOrEqual(1440 - 1);

        // The map kept its height: the sheet is drawn over it, not in its grid.
        const board = await page.locator(".ie-board").boundingBox();
        expect(board!.height).toBeGreaterThan(900 - 4);

        // It folds again from the same button, and the mode survives.
        await button.click();
        await expect(tray).toBeHidden();
        await expect(page.locator("body")).toHaveClass(/ie-map-fullscreen/);
        await expect(button).toHaveAttribute("aria-expanded", "false");

        // The sheet owns `Esc` first, like the Orders drawer: the first press
        // folds it and the mode survives, the second leaves the mode.
        await button.click();
        await expect(tray).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(tray).toBeHidden();
        await expect(page.locator("body")).toHaveClass(/ie-map-fullscreen/);
        await page.keyboard.press("Escape");
        await expect(page.locator("body")).not.toHaveClass(/ie-map-fullscreen/);
    });
});

test.describe("the framing menu and full screen on a phone", () => {
    test.use({viewport: {width: 390, height: 844}, hasTouch: true, isMobile: true});

    test("three controls fit the row and the menu opens as a sheet", async ({page}) => {
        await page.goto("/localIE");
        // The board mounts its map after its first measurement, so wait for the
        // bar before reading it (the desktop case does the same).
        await expect(page.getByTestId("ie-map-views")).toBeVisible();
        const bar = await barControls(page);
        expect(bar).not.toBeNull();
        expect(bar!.controls).toEqual(["ie-map-menu", "ie-map-find", "ie-map-fullscreen"]);
        // The row must not run past the map at 390 px, which is what the old
        // chip row relied on `display: none` to achieve.  (The bar's own scroll
        // width is one to two pixels over its box: each chip's hit area is a
        // pseudo-element inset by -2 px, so it is measured, not clipped.)
        expect(bar!.lastRight).toBeLessThanOrEqual(bar!.stageRight!);
        expect(bar!.scrollWidth).toBeLessThanOrEqual(bar!.clientWidth + 4);

        await page.getByTestId("ie-map-menu").click();
        const panel = page.getByTestId("ie-map-menu-panel");
        await expect(panel).toBeVisible();
        const box = (await panel.boundingBox())!;
        expect(box.width).toBeGreaterThan(390 * 0.8);
        // The three sheets are real rows here, not hidden and buried in the
        // theatre select.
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
        // The HUD sits above the dock's bar, not on top of its tabs.
        const hud = (await page.getByTestId("ie-map-hud").boundingBox())!;
        expect(hud.y + hud.height).toBeLessThanOrEqual(844 - 44 + 2);

        // A dock tab still opens its sheet over the map, and the mode survives.
        await page.getByTestId("ie-mobile-tab-log").click();
        await expect(dock).toHaveAttribute("data-open", "true");
        await expect(page.locator("body")).toHaveClass(/ie-map-fullscreen/);

        // Fold the sheet away again before reaching for the HUD: the open sheet
        // covers it (the dock sits above the HUD's z-index, so its own controls
        // win the press), which is the layering the mode intends.
        await page.getByTestId("ie-mobile-toggle").click();
        await expect(dock).toHaveAttribute("data-open", "false");
        await page.getByTestId("ie-map-fullscreen-exit").click();
        await expect(page.locator("body")).not.toHaveClass(/ie-map-fullscreen/);
        await expect(page.getByTestId("ie-track-strip")).toBeVisible();
    });
});
