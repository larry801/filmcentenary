import {expect, test, type Page} from "@playwright/test";

test.beforeEach(async ({page}) => {
    await page.addInitScript(() => localStorage.setItem("ie_map_view", "sheet"));
});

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
    await expect(page.getByTestId("ie-turn-panel-action")).toBeVisible();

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

/**
 * The gestures write the board group's `transform` straight into the DOM and
 * hand the view to React on a throttle (`GESTURE_COMMIT_MS` in `map.tsx`).  This
 * pins the user-visible contract: a drag pans the printed sheet and survives the
 * release (no snap-back), a drag is never a click, and the map keeps reacting
 * after one.
 */
const boardGroupTransform = (page: Page) =>
    page.evaluate(() => document.querySelector("svg.ie-map > g")?.getAttribute("transform") ?? null);

test("a drag pans the sheet, ends where the hand left it, and selects nothing", async ({page}) => {
    await page.goto("/localIE");
    // At fit zoom the view is clamped to the sheet, so a pan needs room first.
    await page.locator(".ie-map-controls").getByRole("button", {name: "放大", exact: true}).click();
    const svg = page.getByTestId("ie-map");
    await expect(svg).toBeVisible();
    const box = (await svg.boundingBox())!;
    const start = {x: box.x + box.width * 0.65, y: box.y + box.height * 0.55};

    const before = await boardGroupTransform(page);
    const zoom = await svg.getAttribute("data-k");
    expect(before).not.toBeNull();

    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x - 140, start.y - 90, {steps: 12});
    await page.mouse.up();

    // The pan reached the DOM (the group's transform is written straight into it).
    await expect.poll(() => boardGroupTransform(page)).not.toEqual(before);
    // The release commits the same view: the transform does not move again and
    // the pointer never zoomed.
    const settled = await boardGroupTransform(page);
    await page.waitForTimeout(250);
    expect(await boardGroupTransform(page)).toEqual(settled);
    expect(await svg.getAttribute("data-k")).toEqual(zoom);
    // A drag is not a click: nothing got selected.
    await expect(page.locator('[data-testid="ie-space-card"] .ie-space-card-title')).toHaveCount(0);
});

test("the top-bar seat bar switches hotseat seats in one click and via 1-6", async ({page}) => {
    await page.setViewportSize({width: 1440, height: 900});
    await page.goto("/localIE");
    await expect(page.getByTestId("ie-seat-strip-top")).toBeVisible();
    await page.getByTestId("ie-seat-top-UK").click();
    await expect(page.locator('.ie-seat[data-active="true"]')).toHaveAttribute("data-testid", "ie-seat-UK");
    await expect(page.getByTestId("ie-seat-top-UK")).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("3");
    await expect(page.locator('.ie-seat[data-active="true"]')).toHaveAttribute("data-testid", "ie-seat-FR");

    // Narrow desktop folds the six chips into the next-seat cycle control.
    await page.setViewportSize({width: 1024, height: 640});
    await expect(page.getByTestId("ie-seat-cycle-top")).toBeVisible();
    await page.getByTestId("ie-seat-cycle-top").click();
    await expect(page.locator('.ie-seat[data-active="true"]')).toHaveAttribute("data-testid", "ie-seat-AU");
});

test("desktop map overlays leave the hand stack and each other clear", async ({page}) => {
    await page.addInitScript(() => localStorage.setItem("ie_map_view", "sheet"));
    await page.setViewportSize({width: 1024, height: 640});
    await page.goto("/localIE");
    await selectBerlin(page);
    await expect(page.getByTestId("ie-open-actions")).toBeVisible();
    await page.getByTestId("ie-open-actions").click();
    const popoverBox = await popover(page).boundingBox();
    const stackBox = await page.getByTestId("ie-tray-toggle").boundingBox();
    expect(popoverBox!.y + popoverBox!.height).toBeLessThanOrEqual(stackBox!.y);
    const cardBox = (await page.getByTestId("ie-space-card").boundingBox())!;
    expect(popoverBox!.y).toBeGreaterThanOrEqual(cardBox.y + cardBox.height);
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
    test("the desktop archive leaves the map its height on a phone", async ({page}) => {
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
    test("clicking the French influence chit selects West Africa", async ({page}, testInfo) => {
        await page.goto("/localIE");
        await page.getByTestId("ie-map-find").click();
        await page.getByTestId("ie-picker-search").fill("west africa");
        await page.getByTestId("ie-picker-locate-west-africa").click();
        const influence = page.getByTestId("ie-counter-west-africa-influence");
        await expect(influence).toBeInViewport();
        await expect(influence).toHaveAttribute("data-owner", "FR");
        await expect(page.getByTestId("ie-counter-west-africa-control")).toHaveCount(0);
        await page.screenshot({path: testInfo.outputPath("archive-space-chits.png")});
        await influence.click();
        await expect(cardTitle(page)).toHaveText(/西非|West Africa/);
    });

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
        await page.getByTestId("ie-tray-toggle").click();
        const hand = page.getByTestId("ie-hand-tray");
        await expect(hand).toBeVisible();
        await page.getByTestId("ie-map-menu").click();
        const menu = page.getByTestId("ie-map-menu-panel");
        await expect(menu).toBeVisible();
        await page.getByTestId("ie-map-find").click();
        await expect(menu).toBeHidden();
        const panel = page.getByTestId("ie-picker-panel");
        await expect(panel).toBeVisible();
        // Both float over the map; the picker sits above the open hand's strip,
        // so it stays readable while the hand is up.
        const bar = (await page.getByTestId("ie-hand-bar").boundingBox())!;
        const bounds = (await panel.boundingBox())!;
        expect(bounds.y).toBeLessThan(bar.y);
        await expect(panel).toBeVisible();
        // A press on the rail is outside the picker, so it dismisses it (and
        // opens the page it names).
        await page.getByTestId("ie-turn-tab-action").click();
        await expect(panel).toBeHidden();
    });
});

test.describe("the map's framing menu", () => {
    test("atlas shortcuts and the four view controls fit the map", async ({page}) => {
        await page.goto("/localIE");
        await expect(page.getByTestId("ie-map-views")).toBeVisible();
        const bar = await barControls(page);
        expect(bar).not.toBeNull();
        await expect(page.locator(".ie-atlas-shortcuts button:visible")).toHaveCount(3);
        expect(bar!.controls).toEqual(["ie-map-menu", "ie-map-find", "ie-map-tracks", "ie-map-fullscreen", "ie-switch-view"]);
        expect(bar!.lastRight).toBeLessThanOrEqual(bar!.stageRight!);

        const panel = page.getByTestId("ie-map-menu-panel");
        await expect(panel).toBeHidden();
        await page.getByTestId("ie-map-menu").click();
        await expect(panel).toBeVisible();
        for (const id of [
            "ie-map-view-sheet", "ie-map-view-table", "ie-map-section-asia",
            "ie-map-section-africa", "ie-map-fit", "ie-map-capital",
            "ie-map-theatre", "ie-map-printed-board",
        ]) {
            await expect(page.getByTestId(id)).toBeAttached();
        }
        await expect(page.getByTestId("ie-map-section-europeAmerica")).toHaveCount(0);

        await page.getByTestId("ie-map-section-africa").click();
        await expect(panel).toBeHidden();
    });

    test("the tracks chip brings the archive's tracks page to the front, not a second panel", async ({page}) => {
        await page.goto("/localIE");
        const chip = page.getByTestId("ie-map-tracks");
        const page_ = page.getByTestId("ie-turn-panel-tracks");
        const rail = page.getByTestId("ie-turn-tab-tracks");
        await expect(page_).toBeHidden();
        // A desktop has no sheet over the map: the Alliance Track and the matrix
        // are a page of the archive, beside Orders, War and the Log.
        await expect(page.getByTestId("ie-tracks-panel-wrap")).toHaveCount(0);
        await expect(chip).toHaveAttribute("aria-expanded", "false");
        await chip.click();
        await expect(page_).toBeVisible();
        await expect(rail).toHaveAttribute("aria-selected", "true");
        await expect(chip).toHaveAttribute("aria-expanded", "true");
        for (const box of ["taCommitted", "taAligned", "neutral", "teAligned", "teCommitted"]) {
            await expect(page.getByTestId(`ie-tracks-box-${box}`)).toBeVisible();
        }
        await expect(page.getByTestId("ie-tracks-chit-GE")).toBeVisible();
        // One matrix body, inside the archive column: the placement buttons, or the
        // reason it is read-only right now (a fresh match may be outside the action
        // phase).
        await expect(page.getByTestId("ie-mpit")).toHaveCount(1);
        const place = page.getByTestId("ie-mpit-place-GE-te");
        if (await place.count() > 0 && await place.isVisible()) {
            await expect(place).toBeEnabled();
        } else {
            await expect(page.getByTestId("ie-mpit-locked")).toBeVisible();
        }
        // The page sits in the archive column, which ends where the map begins.
        const stage = (await page.locator(".ie-map-region").boundingBox())!;
        const archive = (await page.locator(".ie-turn-slot").boundingBox())!;
        expect(stage.x + stage.width).toBeCloseTo(archive.x, 0);
        expect((await page_.boundingBox())!.x).toBeGreaterThanOrEqual(archive.x);
        // The same chip folds the page back, and neither button loses focus.
        await chip.click();
        await expect(page_).toBeHidden();
        await expect(chip).toHaveAttribute("aria-expanded", "false");
        await expect(chip).toBeFocused();
        // The rail's own entry is the other way in.
        await rail.click();
        await expect(page_).toBeVisible();
        await expect(rail).toBeFocused();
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
        // The bar is controls only: neither the seat nor CP is repeated in the mode.
        await expect(page.getByTestId("ie-map-hud-seat")).toHaveCount(0);
        await expect(page.getByTestId("ie-map-hud-cp")).toHaveCount(0);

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
        // 1000x690 is a 13" laptop at 125 % scaling, under the old
        // `max-height: 699px` breakpoint.  Both modes must fill the viewport:
        // that breakpoint used to scroll the chrome board and pin the stage to
        // `52dvh`, leaving the map's lower half empty.
        test.use({viewport: {width: 1000, height: 690}});

        test("the map fills the height without entering full screen", async ({page}) => {
            await page.goto("/localIE");
            await expect(page.locator("body")).not.toHaveClass(/ie-map-fullscreen/);

            const board = (await page.locator(".ie-board").boundingBox())!;
            const region = (await page.locator(".ie-map-region").boundingBox())!;
            const stage = (await page.getByTestId("ie-map").filter({visible: true}).first().boundingBox())!;
            // The board keeps the viewport, and the stage is most of that — not
            // the `52dvh` strip the old short-desktop rule left behind.
            expect(board.height).toBeGreaterThan(690 - 2);
            expect(stage.height).toBeGreaterThan(690 * 0.7);
            expect(region.height).toBeGreaterThan(stage.height);
            // The board does not scroll: everything was laid out where it is.
            expect(await page.evaluate(() => document.documentElement.scrollHeight))
                .toBeLessThanOrEqual(690);
        });

        test("the full-screen map fills the height, with no empty half below it", async ({page}) => {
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

    test("the full-screen hand keeps its card stack, opens from the HUD, and Escape restores the panorama", async ({page}) => {
        await page.goto("/localIE");
        await page.getByTestId("ie-map-fullscreen").click();
        const bar = page.getByTestId("ie-hand-bar");
        const toggle = page.getByTestId("ie-tray-toggle");
        // The folded chip stays in the mode, beside the HUD's Hand button.
        await expect(bar).toBeVisible();
        await expect(bar).toHaveAttribute("data-open", "false");
        await expect(toggle).toBeVisible();
        await expect(toggle).toHaveAttribute("aria-label", /展开手牌/);
        await page.getByTestId("ie-map-hud-hand").click();
        await expect(bar).toHaveAttribute("data-open", "true");
        await expect(toggle).toHaveAttribute("aria-label", /收起手牌/);
        // One Escape folds the strip back to its stack, the next leaves the mode.
        await page.keyboard.press("Escape");
        await expect(bar).toHaveAttribute("data-open", "false");
        await expect(toggle).toBeVisible();
        await expect(page.locator("body")).toHaveClass(/ie-map-fullscreen/);
        await page.keyboard.press("Escape");
        await expect(page.locator("body")).not.toHaveClass(/ie-map-fullscreen/);
    });

    test("the rail opens one page and the spine gives the archive width back to the map", async ({page}) => {
        await page.goto("/localIE");
        const rail = page.getByTestId("ie-desktop-nav");
        const map = page.locator(".ie-map-region");
        const table = page.locator(".ie-table");
        const spine = page.getByTestId("ie-archive-spine");
        const dock = page.getByTestId("ie-dock");
        // The archive rests closed: the map keeps the third column's width and
        // the spine still carries the seat's code and figures.
        await expect(spine).toBeVisible();
        await expect(dock).toBeHidden();
        await expect(rail.getByRole("tablist")).toHaveAttribute("aria-orientation", "vertical");
        await expect(dock.getByRole("tablist")).toHaveCount(0);
        const closedWidth = (await table.boundingBox())!.width - 64 - 44;
        expect((await map.boundingBox())!.width).toBeCloseTo(closedWidth, 0);

        // One press opens a page; the spine steps aside and the map gives up width.
        await rail.getByTestId("ie-turn-tab-log").click();
        await expect(page.getByTestId("ie-turn-panel-log")).toBeVisible();
        await expect(spine).toBeHidden();
        const open = await map.boundingBox();

        // Orders' own pages are a row at the page's head; switching page moves nothing.
        await rail.getByTestId("ie-turn-tab-action").click();
        await expect(page.getByTestId("ie-turn-panel-action")).toBeVisible();
        const space = page.getByTestId("ie-orders-tab-space");
        await expect(space).toBeVisible();
        await space.click();
        await expect(page.getByTestId("ie-orders-panel-space")).toBeVisible();
        await expect(page.getByTestId("ie-orders-panel-actions")).toBeHidden();
        expect(await map.boundingBox()).toEqual(open);

        // The × folds to the spine rather than removing the column.
        await page.getByTestId("ie-panel-close").click();
        await expect(spine).toBeVisible();
        await expect(dock).toBeHidden();
        expect((await map.boundingBox())!.width).toBeCloseTo(closedWidth, 0);

        // Clicking the spine restores the page it left: the page head and the
        // chosen Orders page are both still there.
        await spine.click();
        await expect(page.getByTestId("ie-orders-panel-space")).toBeVisible();
        await expect(space).toHaveAttribute("aria-selected", "true");

        // Roving stops at the Orders row: the MPIT matrix is the rail's Tracks
        // page, not an Orders page.
        await page.getByTestId("ie-orders-tab-actions").focus();
        await page.getByTestId("ie-orders-tab-actions").press("ArrowRight");
        await expect(space).toHaveAttribute("aria-selected", "true");
        await expect(page.getByTestId("ie-orders-panel-space")).toBeVisible();
    });

    test("switching pages keeps the bottom bar, and folding it preserves the opened card", async ({page}) => {
        await page.goto("/localIE");
        const toggle = page.getByTestId("ie-tray-toggle");
        await toggle.click();
        await page.locator(".ie-hand .ie-card-open").first().click();
        const card = page.locator(".ie-card.expanded .ie-card-face-holder .ie-card-face").first();
        await expect(card).toBeVisible();
        // The bar is not an archive page: opening Orders and switching its page
        // never closes it.
        await page.getByTestId("ie-turn-tab-action").click();
        await expect(page.getByTestId("ie-turn-panel-action")).toBeVisible();
        await page.getByTestId("ie-orders-tab-space").click();
        await expect(card).toBeVisible();
        await toggle.click();
        await expect(card).toBeHidden();
        await toggle.click();
        await expect(card).toBeVisible();
    });

    test("the pinned card takes the map and prints its face at the inspector's size", async ({page}) => {
        await page.goto("/localIE");
        await page.getByTestId("ie-tray-toggle").click();
        const fanStrip = await page.evaluate(() => ({
            strip: document.querySelector(".ie-hand-overlay")!.getBoundingClientRect().height,
            stage: document.querySelector(".ie-map-stage")!.getBoundingClientRect().height,
        }));
        await page.locator(".ie-hand .ie-card-open").first().click();
        // Nothing else opens on the second tap: the pinned card is the card.
        await expect(page.locator(".ie-hand .ie-card-zoom")).toHaveCount(0);
        const pin = await page.evaluate(() => {
            const strip = document.querySelector(".ie-hand-overlay")!.getBoundingClientRect();
            const stage = document.querySelector(".ie-map-stage")!.getBoundingClientRect();
            // The *drawn* card, not the element box: the vector face's element is
            // letterboxed inside its holder, so only the paper's own rect says how
            // large the printed text actually is. Its proportions must be the
            // card's own `viewBox` (each card is 300 px wide and as tall as its
            // printed text needs), not the holder's.
            const svg = document.querySelector(".ie-card.expanded .ie-card-face-holder svg.ie-card-face")!;
            const [, , vbW, vbH] = (svg.getAttribute("viewBox") ?? "0 0 1 1").split(/\s+/).map(Number);
            const r = svg.querySelector("rect")!.getBoundingClientRect();
            return {
                strip: strip.height,
                height: r.height,
                width: r.width,
                aspect: r.width / r.height,
                printedAspect: vbW / vbH,
                // The strip starts under the framing bar, not at the stage's top.
                topGap: strip.top - stage.top,
            };
        });
        // The old pin topped out at `clamp(320px, 52dvh, 520px)` and sized the
        // face by a slice of the width (~290×366 at 1440×900), so the printed
        // rule text stayed small and the reader had to tap into the inspector.
        // The strip now owns the map between the framing bar and its own bottom
        // furniture: a ~470 px wide, ~600 px tall drawn card at 1440 × 900.
        expect(pin.strip).toBeGreaterThan(fanStrip.strip * 1.6);
        expect(pin.strip).toBeGreaterThan(fanStrip.stage * 0.55);
        expect(pin.topGap).toBeGreaterThanOrEqual(52);
        expect(pin.width).toBeGreaterThanOrEqual(400);
        expect(pin.height).toBeGreaterThanOrEqual(520);
        // Distorted? The drawn card keeps its printed proportions exactly.
        expect(Math.abs(pin.aspect - pin.printedAspect)).toBeLessThan(0.01);

        // The guide stays reachable while a card is pinned (phase actions such as
        // ending an impulse must not vanish mid-read), docked on the left edge
        // clear of the card's right-hand operations column and the close chip.
        // Only the guide floating over the map (a child of `.ie-table`) is
        // measured: the archive's own copy stays inside its grid column.
        await page.locator(".ie-card.expanded .ie-card-open").first().click();
        const floatingGuide = page.locator(".ie-table > .ie-next-bar");
        await expect(floatingGuide).toBeVisible();
        await page.locator(".ie-hand .ie-card-open").first().click();
        await expect(floatingGuide).toBeVisible();
        const clearance = await page.evaluate(() => {
            const guide = document.querySelector(".ie-table > .ie-next-bar")!.getBoundingClientRect();
            const side = document.querySelector(".ie-card.expanded .ie-card-body-actions")!.getBoundingClientRect();
            const chip = document.querySelector('[data-testid="ie-tray-toggle"]')!.getBoundingClientRect();
            const svg = document.querySelector(".ie-card.expanded .ie-card-face-holder svg.ie-card-face")!;
            const paper = svg.querySelector("rect")!.getBoundingClientRect();
            const overlaps = (a: DOMRect, b: DOMRect) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
            return {side: overlaps(guide, side), chip: overlaps(guide, chip), paper: overlaps(guide, paper)};
        });
        expect(clearance).toEqual({side: false, chip: false, paper: false});
        await page.locator(".ie-card.expanded .ie-card-open").first().click();
        await expect(floatingGuide).toBeVisible();

        // The close chip moved inside the strip's corner, and it answers.
        const chip = page.getByTestId("ie-tray-toggle");
        await expect(chip).toBeInViewport({ratio: 1});
        await chip.click();
        await expect(page.getByTestId("ie-hand-bar")).toHaveAttribute("data-open", "false");
    });

    test("a pinned card's operations are reachable and stay on screen", async ({page}) => {
        await page.goto("/localIE");
        await page.getByTestId("ie-tray-toggle").click();
        await page.locator(".ie-hand .ie-card-open").first().click();
        // The card's own head is the way out of the pin (the face no longer is).
        const head = page.locator(".ie-card.expanded .ie-card-open").first();
        await expect(head).toBeVisible();
        await expect(head).toHaveAttribute("aria-expanded", "true");
        const actions = page.locator(".ie-card.expanded .ie-card-body-actions");
        await expect(actions).toBeVisible();
        // The operation column sits beside the face, wholly inside the stage,
        // and no taller than the card body (so nothing scrolls out of reach).
        const boxes = await page.evaluate(() => {
            const face = document.querySelector(".ie-card.expanded .ie-card-face-holder")!.getBoundingClientRect();
            const side = document.querySelector(".ie-card.expanded .ie-card-body-actions")!.getBoundingClientRect();
            const stage = document.querySelector(".ie-map-stage")!.getBoundingClientRect();
            return {faceRight: face.right, sideLeft: side.left, sideTop: side.top, stage: {top: stage.top, bottom: stage.bottom}};
        });
        expect(boxes.sideLeft).toBeGreaterThanOrEqual(boxes.faceRight);
        expect(boxes.sideTop).toBeGreaterThanOrEqual(boxes.stage.top);
        expect(boxes.sideTop).toBeLessThanOrEqual(boxes.stage.bottom);
        const disabled = actions.locator("button:disabled").first();
        await expect(disabled).toBeVisible();
        await head.click();
        await expect(page.locator(".ie-card.expanded")).toHaveCount(0);
        await expect(page.locator(".ie-hand-overlay")).toHaveAttribute("data-open", "true");
    });

    test("left/right keys and a horizontal swipe step the pinned card around the hand", async ({page}) => {
        await page.goto("/localIE");
        await page.getByTestId("ie-tray-toggle").click();
        // The fan's DOM order is the order the keys and swipe walk: home cards first.
        const ids = await page.locator(".ie-hand .ie-card").evaluateAll(
            (cards) => cards.map((card) => card.getAttribute("data-testid") ?? ""),
        );
        expect(ids.length).toBeGreaterThan(1);
        const expanded = page.locator(".ie-card.expanded");

        await page.locator(".ie-hand .ie-card-open").first().click();
        await expect(expanded).toHaveAttribute("data-testid", ids[0]);
        await page.keyboard.press("ArrowRight");
        await expect(expanded).toHaveAttribute("data-testid", ids[1]);
        // The new card's head takes focus, so the next arrow lands in the strip too.
        await expect(page.locator(".ie-card.expanded .ie-card-open")).toBeFocused();
        await page.keyboard.press("ArrowLeft");
        await expect(expanded).toHaveAttribute("data-testid", ids[0]);
        // The ends wrap: first -> last on ArrowLeft, last -> first on ArrowRight.
        await page.keyboard.press("ArrowLeft");
        await expect(expanded).toHaveAttribute("data-testid", ids[ids.length - 1]);
        await page.keyboard.press("ArrowRight");
        await expect(expanded).toHaveAttribute("data-testid", ids[0]);

        // A pointer drag across the face steps it the same way, both directions
        // and across the wrap; the threshold lives in `sheetGesture.test.ts`.
        const dragOnFace = async (dx: number) => {
            const box = (await page.locator(".ie-card.expanded .ie-card-face-holder").boundingBox())!;
            const y = box.y + box.height / 2;
            const startX = dx < 0 ? box.x + box.width * 0.75 : box.x + box.width * 0.25;
            await page.mouse.move(startX, y);
            await page.mouse.down();
            await page.mouse.move(startX + dx, y, {steps: 6});
            await page.mouse.up();
        };
        await dragOnFace(-100);
        await expect(expanded).toHaveAttribute("data-testid", ids[1]);
        await dragOnFace(100);
        await expect(expanded).toHaveAttribute("data-testid", ids[0]);
        await dragOnFace(100);
        await expect(expanded).toHaveAttribute("data-testid", ids[ids.length - 1]);
    });

    test("the inspector still opens from a hand row on a phone", async ({page}) => {
        // The desktop strip's second level is gone; the phone dock's ledger rows
        // still keep the inspector, because their body is a row, not the card.
        await page.setViewportSize({width: 390, height: 844});
        await page.goto("/localIE");
        await page.getByTestId("ie-mobile-tab-hand").click();
        const card = page.locator(".ie-hand .ie-card").first();
        await card.locator(".ie-card-open").click();
        await card.locator(".ie-card-zoom").click();
        const inspector = page.getByTestId("ie-card-inspector");
        await expect(inspector).toBeVisible();
        await expect(page.getByTestId("ie-card-inspector-close")).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(inspector).toHaveCount(0);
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

    test("two controls fit the row and the menu opens as a sheet", async ({page}) => {
        await page.goto("/localIE");
        // The board mounts its map after its first measurement; wait for the bar.
        await expect(page.getByTestId("ie-map-views")).toBeVisible();
        const bar = await barControls(page);
        expect(bar).not.toBeNull();
        // Presentation in the View menu owns the 3D/Sheet swap, so the phone no
        // longer repeats it beside the framing chips; full screen also moved into
        // the menu, leaving the bar two chips wide.
        expect(bar!.controls).toEqual(["ie-map-menu", "ie-map-find"]);
        await expect(page.getByTestId("ie-switch-view")).toHaveCount(0);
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
        for (const id of ["ie-map-section-asia", "ie-map-section-africa"]) {
            await expect(page.getByTestId(id)).toBeVisible();
        }
        await expect(page.getByTestId("ie-map-section-europeAmerica")).toHaveCount(0);
        // The labels toggle moved here from the map's bottom control row.
        await expect(page.getByTestId("ie-map-layers-menu")).toBeVisible();
        await expect(page.getByTestId("ie-map-layers")).toHaveCount(0);
        // A fingertip row, not a 28 px desktop chip.
        const chip = await page.getByTestId("ie-map-section-africa").boundingBox();
        expect(chip!.height).toBeGreaterThanOrEqual(44);
        // Full screen is a 44 px row here too, and the menu closes on it.
        const full = page.getByTestId("ie-map-fullscreen-menu");
        await expect(full).toBeVisible();
        const fullBox = (await full.boundingBox())!;
        expect(fullBox.height).toBeGreaterThanOrEqual(44);
        await full.click();
        await expect(panel).toBeHidden();
        await page.getByTestId("ie-map-fullscreen-exit").click();
        await expect(page.locator("body")).not.toHaveClass(/ie-map-fullscreen/);
    });

    test("the phone reads the tracks as a sheet from the View menu, never as a dock tab", async ({page}) => {
        await page.goto("/localIE");
        // The dock's tab bar holds six pages already; Tracks is a sheet instead,
        // anchored to the map's View menu.
        await expect(page.getByTestId("ie-mobile-tab-tracks")).toHaveCount(0);
        await expect(page.getByTestId("ie-turn-tab-tracks")).toHaveCount(0);
        await expect(page.getByTestId("ie-map-tracks")).toHaveCount(0);
        const sheet = page.getByTestId("ie-tracks-panel-wrap");
        await expect(sheet).toBeHidden();
        await page.getByTestId("ie-map-menu").tap();
        const row = page.getByTestId("ie-map-tracks-menu");
        await expect(row).toBeVisible();
        expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        await row.tap();
        await expect(page.getByTestId("ie-map-menu-panel")).toBeHidden();
        await expect(sheet).toBeVisible();
        for (const box of ["taCommitted", "taAligned", "neutral", "teAligned", "teCommitted"]) {
            await expect(page.getByTestId(`ie-tracks-box-${box}`)).toBeVisible();
        }
        // The sheet is one column of three boxes per row, and never runs past the
        // map's width at 390 px.
        const boxes = page.locator(".ie-tracks-boxes");
        expect(await boxes.evaluate((node) => getComputedStyle(node).gridTemplateColumns.split(" ").length)).toBe(3);
        const stage = (await page.locator(".ie-map-stage").boundingBox())!;
        const box = (await sheet.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(stage.x);
        expect(box.x + box.width).toBeLessThanOrEqual(stage.x + stage.width + 1);
        // Its close chip shuts the sheet (the row it was opened from lives in the
        // View menu, which folded away with it) and the row reopens it.
        await page.getByTestId("ie-tracks-close").tap();
        await expect(sheet).toBeHidden();
        await page.getByTestId("ie-map-menu").tap();
        await expect(page.getByTestId("ie-map-menu-panel")).toBeVisible();
        await page.getByTestId("ie-map-tracks-menu").tap();
        await expect(sheet).toBeVisible();
    });

    test("full screen keeps the dock and the HUD above it", async ({page}) => {
        await page.goto("/localIE");
        await page.getByTestId("ie-map-menu").click();
        await page.getByTestId("ie-map-fullscreen-menu").click();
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

        // Fold the sheet first: the dock sits above the HUD's z-index and would take the press.
        await page.getByTestId("ie-mobile-toggle").click();
        await expect(dock).toHaveAttribute("data-open", "false");
        await page.getByTestId("ie-map-fullscreen-exit").click();
        await expect(page.locator("body")).not.toHaveClass(/ie-map-fullscreen/);
        await expect(page.getByTestId("ie-track-strip")).toBeVisible();
    });
});
