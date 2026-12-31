import {expect, test, type Page} from "@playwright/test";

/**
 * The 3D table, against the real renderer: CI's Chromium headless shell on
 * SwiftShader, so these prove three.js, WebGL, texture and token layers and the
 * pointer — not a mocked scene; the sheet stays the default and each spec opts in.
 */

// Only this file needs the software rasteriser; forcing it everywhere would starve
// the VQ boards' SVG-heavy timeouts on SwiftShader.
test.use({launchOptions: {args: ["--enable-unsafe-swiftshader"]}});

/** The presentation chips live in the map's 视图 menu now. */
const openMapMenu = async (page: Page) => {
    const menu = page.getByTestId("ie-map-menu");
    if (await menu.getAttribute("aria-expanded") !== "true") await menu.click();
    await expect(page.getByTestId("ie-map-menu-panel")).toBeVisible();
};

const openTable = async (page: Page, sheetState: "preview" | "loaded" = "loaded") => {
    await page.addInitScript(() => localStorage.setItem("ie_map_view", "sheet"));
    await page.goto("/localIE");
    await expect(page.getByTestId("ie-map")).toBeVisible();
    await openMapMenu(page);
    await page.getByTestId("ie-map-view-table").click();
    const stage = page.locator(".ie-table-3d");
    await expect(stage).toBeVisible();
    // The small sheet derivative is applied first; `loaded` waits for the full scan.
    await expect(stage).toHaveAttribute("data-sheet-texture", sheetState, {timeout: 30000});
    return stage;
};

test("the diplomatic archive keeps the 3D camera and its layers", async ({page}, testInfo) => {
    const counterFaces = ["FR-Influence.png", "Belgium-Control-Copy.png"].map(face =>
        page.waitForResponse(response => response.url().endsWith(`/counters/${face}`) && response.ok()));
    await page.goto("/localIE");
    const stage = page.getByTestId("ie-map-3d");
    await expect(stage).toHaveAttribute("data-sheet-texture", "loaded", {timeout: 30000});
    await expect(stage).toHaveAttribute("data-faces", /^[1-9]\d*$/);
    expect(Number(await stage.getAttribute("data-map-tokens"))).toBeGreaterThan(100);
    // The browser locale starts zh_CN: the 3D counter layers receive the Chinese captions.
    await expect(stage).toHaveAttribute("data-counter-captions", /控制/);
    await Promise.all(counterFaces);
    const label = stage.locator(".ie-table-name").first();
    await expect(label).toBeVisible();
    // The archive rests as a spine on load; open Orders before reading the
    // camera geometry, so the hand checks compare the same column widths.
    await page.getByTestId("ie-turn-tab-action").click();
    await expect(page.getByTestId("ie-turn-panel-action")).toBeVisible();
    await page.screenshot({path: testInfo.outputPath("archive-table.png")});
    await page.getByTestId("ie-map-layers").click();
    await expect(label).toBeHidden();
    await page.getByTestId("ie-map-layers").click();
    const initial = await label.boundingBox();
    await stage.locator(".ie-map-controls button").first().click();
    await expect.poll(() => label.boundingBox()).not.toEqual(initial);
    const zoomed = await label.boundingBox();
    const canvas = await stage.locator("canvas").elementHandle();
    await page.getByTestId("ie-tray-toggle").click();
    await expect(page.getByTestId("ie-hand-tray")).toBeVisible();
    // Orders' own tab row is at the page head; switching it keeps the canvas.
    await page.getByTestId("ie-orders-tab-actions").click();
    expect(await canvas.evaluate((node) => node.isConnected)).toBe(true);
    // The hand floats over the table instead of taking a row from it, so the
    // camera and the label stay put while it is open and after it folds: one
    // camera, one label, the same zoom.
    expect(await label.boundingBox()).toEqual(zoomed);
    await page.getByTestId("ie-tray-toggle").click();
    expect(await label.boundingBox()).toEqual(zoomed);
});

test("the sheet shows a readable preview while the full scan loads", async ({page}) => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    // Hold only the 4096 scan: the 1024 preview must land and draw on its own.
    await page.route("**/imperial-elegy/maps/world-table.jpg", async (route) => {
        await gate;
        await route.continue();
    });

    const stage = await openTable(page, "preview");
    await expect(stage).toHaveAttribute("data-sheet-resolution", "1024");
    // A map is on the sheet, so the "laying the table" card has gone.
    await expect(page.getByTestId("ie-table-3d-loading")).toHaveCount(0);

    release();
    await expect(stage).toHaveAttribute("data-sheet-texture", "loaded", {timeout: 30000});
    await expect(stage).toHaveAttribute("data-sheet-resolution", "4096");
});

test("the 3D table draws the board and picks a space", async ({page}) => {
    const stage = await openTable(page);

    // Every printed space has its control plate and the opening setup's counters;
    // displays, influence chart and track markers are laid out around the sheet.
    await expect(stage).toHaveAttribute("data-markers", "145");
    await expect(stage).toHaveAttribute("data-panels", "6");
    await expect(stage).toHaveAttribute("data-chart", "1");
    expect(Number(await stage.getAttribute("data-map-tokens"))).toBeGreaterThanOrEqual(8);
    expect(Number(await stage.getAttribute("data-tokens"))).toBeGreaterThan(0);
    // Standees wear the module's own counter faces; the drawn stand-in is the fallback.
    await expect(stage).toHaveAttribute("data-faces", /^[1-9]\d*$/);
    expect(Number(await stage.getAttribute("data-draw-calls"))).toBeGreaterThan(0);
    expect(Number(await stage.getAttribute("data-triangles"))).toBeGreaterThan(0);
    // Standees and rings are batched: 34 counters plus the table are a few dozen
    // draws, not one per piece (a per-counter `Group` was 242 calls here).
    expect(Number(await stage.getAttribute("data-draw-calls"))).toBeLessThan(80);
    // A browser with no WebGL would have fallen back to the sheet with a note.
    await expect(page.getByTestId("ie-table-3d-fallback")).toHaveCount(0);
    await expect(page.locator("canvas.ie-table-3d-canvas")).toBeVisible();

    // Clicking the table selects a space like clicking the sheet does.
    const box = await stage.boundingBox();
    expect(box).not.toBeNull();
    await page.mouse.click(box!.x + box!.width * 0.52, box!.y + box!.height * 0.45);
    // The title only exists on a selected space (its hint always mentions clicking).
    await expect(page.locator('[data-testid="ie-space-card"] .ie-space-card-title')).toBeVisible();

    const before = await stage.screenshot();
    await page.mouse.move(box!.x + box!.width * 0.5, box!.y + box!.height * 0.6);
    await page.mouse.down();
    await page.mouse.move(box!.x + box!.width * 0.5 + 180, box!.y + box!.height * 0.6 + 40, {steps: 12});
    await page.mouse.up();
    await page.waitForTimeout(700);
    const after = await stage.screenshot();
    expect(Buffer.compare(before, after)).not.toBe(0);
});

test("the printed influence chart opens the MPIT controls", async ({page}) => {
    const stage = await openTable(page);
    // A screen reader (and this test) gets one address per printed column.
    await page.getByTestId("ie-table-3d-mpit-open-GE").dispatchEvent("click");
    await expect(page.getByTestId("ie-table-3d-mpit")).toBeVisible();
    await expect(page.getByTestId("ie-table-3d-mpit-values")).toBeVisible();
    // GE may not be in its action phase: placement buttons or the explanation.
    const place = page.getByTestId("ie-table-3d-mpit-place-GE-te");
    if (await place.count() > 0 && await place.isVisible()) {
        await expect(place).toBeEnabled();
    } else {
        await expect(page.getByTestId("ie-table-3d-mpit-locked")).toBeVisible();
    }
    await page.getByTestId("ie-table-3d-whole").click();
    await expect(stage).toHaveAttribute("data-panels", "6");
});

test("hovering the table shows the space card, not just a unit count", async ({page}) => {
    const stage = await openTable(page);
    const box = await stage.boundingBox();
    expect(box).not.toBeNull();

    // Reported as "地块tooltip 内容太少 只显示有几个单位": this is the sheet's card, on the table.
    const hover = page.locator(".ie-table-3d-hover");
    let reached = false;
    for (let step = 0; step < 40 && !reached; step += 1) {
        // A sparse sweep: the first space that answers is proof, and a fixed point
        // would depend on the opening camera.
        const x = box!.x + box!.width * (0.3 + (step % 8) * 0.05);
        const y = box!.y + box!.height * (0.3 + Math.floor(step / 8) * 0.08);
        await page.mouse.move(x, y);
        reached = await hover.count() > 0;
    }
    expect(reached).toBe(true);
    await expect(hover).toBeVisible();

    // The card names the space and its control, never only "单位: N".
    const card = hover.locator('.ie-stack-popover[data-kind="space"]');
    await expect(card).toHaveCount(1);
    await expect(card.getByTestId(/ie-stack-popover-[a-z-]+-control$/)).toBeVisible();
    await expect(card.getByTestId(/ie-stack-popover-[a-z-]+-units$/)).toContainText(/单位|Units/);
});

test("switching back to the sheet keeps the selection", async ({page}) => {
    const stage = await openTable(page);
    const box = await stage.boundingBox();
    await page.mouse.click(box!.x + box!.width * 0.52, box!.y + box!.height * 0.45);
    // The card is a flex column, so `innerText` breaks at every field while
    // `toHaveText` compares collapsed whitespace: `useInnerText` compares like with like.
    const card = page.getByTestId("ie-space-card");
    const selected = await card.innerText();

    // The first selection opens the Orders drawer over the map's top-left, which
    // covers the framing bar; close it to reach the view menu (the same step the
    // info-button case takes).
    await page.getByTestId("ie-panel-close").click();

    await openMapMenu(page);
    await page.getByTestId("ie-map-view-sheet").click();
    await expect(page.getByTestId("ie-map")).toBeVisible();
    await expect(card).toHaveText(selected, {useInnerText: true});

    // And the choice is remembered, so a reload comes back to the table.
    await openMapMenu(page);
    await page.getByTestId("ie-map-view-table").click();
    await expect(page.locator(".ie-table-3d")).toBeVisible();
    expect(await page.evaluate(() => window.localStorage.getItem("ie_map_view"))).toBe("table");
});

test("the table has two materials and remembers the chosen one", async ({page}) => {
    const stage = await openTable(page);
    await expect(stage).toHaveAttribute("data-art", "felt");
    await openMapMenu(page);
    await page.getByTestId("ie-table-art-paper").click();
    await expect(stage).toHaveAttribute("data-art", "paper");
    expect(await page.evaluate(() => window.localStorage.getItem("ie_table_art"))).toBe("paper");

    // The two materials are visibly different, not a class name only.
    const paper = await stage.screenshot();
    await openMapMenu(page);
    await page.getByTestId("ie-table-art-felt").click();
    await expect(stage).toHaveAttribute("data-art", "felt");
    await page.waitForTimeout(400);
    const felt = await stage.screenshot();
    expect(Buffer.compare(paper, felt)).not.toBe(0);
});

test("WASD walks the camera and stops when the key lifts", async ({page}) => {
    const stage = await openTable(page);
    const box = await stage.boundingBox();
    expect(box).not.toBeNull();
    // Clicking focuses the table (one focus stop) and selects a space.
    await page.mouse.click(box!.x + box!.width * 0.5, box!.y + box!.height * 0.45);
    const before = await stage.screenshot();

    await page.keyboard.down("w");
    await page.waitForTimeout(600);
    await page.keyboard.up("w");
    await page.waitForTimeout(300);
    const walked = await stage.screenshot();
    expect(Buffer.compare(before, walked)).not.toBe(0);

    // The walk is a held movement, not a step: key up and the camera settles.
    const settled = await stage.screenshot();
    await page.waitForTimeout(400);
    expect(Buffer.compare(settled, await stage.screenshot())).toBe(0);

    // A/S/D walk the other way; the keyboard also never scrolls the page.
    await page.keyboard.down("s");
    await page.waitForTimeout(500);
    await page.keyboard.up("s");
    await page.waitForTimeout(300);
    expect(Buffer.compare(walked, await stage.screenshot())).not.toBe(0);
});

test("the printed sheet keeps drawing while the camera orbits", async ({page}) => {
    const stage = await openTable(page);
    const box = await stage.boundingBox();
    expect(box).not.toBeNull();
    const cx = box!.x + box!.width * 0.5;
    const cy = box!.y + box!.height * 0.45;

    // Frames are weighed, not eyeballed: the sheet's cardboard edge used to be
    // coplanar with the print, so on some frames the plain edge won the depth test
    // and the board flashed blank under a drag.  A blank map compresses to well
    // under two thirds of a printed one, so the smallest frame is the check.
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    const sizes: number[] = [];
    for (let step = 1; step <= 16; step += 1) {
        await page.mouse.move(cx + step * 14, cy + step * 3);
        await page.waitForTimeout(120);
        sizes.push((await stage.screenshot()).length);
    }
    await page.mouse.up();

    const sorted = [...sizes].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    for (const size of sizes) {
        expect(size).toBeGreaterThan(median * 0.7);
    }
});

test.describe("on a phone", () => {
    test.use({isMobile: true, hasTouch: true, viewport: {width: 412, height: 820}, deviceScaleFactor: 2});

    test("the stick walks the camera and never orbits the table under it", async ({page}) => {
        const stage = await openTable(page);
        const stick = page.getByTestId("ie-table-3d-joystick");
        await expect(stick).toBeVisible();
        const base = await stick.boundingBox();
        expect(base).not.toBeNull();
        // A thumb on the stick is a camera move, not a board gesture: the stage would
        // claim the pointer (`setPointerCapture`) and orbit, so the stick captures first.
        await page.evaluate(() => {
            const stage = document.querySelector(".ie-table-3d");
            // `gotpointercapture` bubbles from the stick too: only the stage's own counts.
            stage?.addEventListener("gotpointercapture", (event) => {
                if (event.target === stage) window.__stageCapture += 1;
            });
        });
        await page.evaluate(() => { window.__stageCapture = 0; });
        const before = await stage.screenshot();

        const centre = {x: base!.x + base!.width / 2, y: base!.y + base!.height / 2};
        await page.mouse.move(centre.x, centre.y);
        await page.mouse.down();
        await page.mouse.move(centre.x, centre.y - 30, {steps: 4});
        await page.waitForTimeout(500);
        const knob = page.getByTestId("ie-table-3d-joystick-knob");
        await expect(knob).not.toHaveCSS("transform", "matrix(1, 0, 0, 1, 0, 0)");
        await page.mouse.up();
        await page.waitForTimeout(300);
        expect(Buffer.compare(before, await stage.screenshot())).not.toBe(0);
        // Released, the knob returns to the middle and the walk stops.
        await expect(knob).toHaveCSS("transform", "matrix(1, 0, 0, 1, 0, 0)");
        expect(await page.evaluate(() => window.__stageCapture)).toBe(0);
        const settled = await stage.screenshot();
        await page.waitForTimeout(400);
        expect(Buffer.compare(settled, await stage.screenshot())).toBe(0);
    });
});

/**
 * Android takes the WebGL context from a backgrounded app and gives it back on
 * the return.  Dropping the scene on that first event is what used to say
 * "this browser has no WebGL" after every app switch, so the table must keep
 * its canvas and draw again into the same context.
 */
test("the table survives a graphics context loss", async ({page}) => {
    const stage = await openTable(page);
    await expect(stage).toHaveAttribute("data-context-lost", "false");

    // Lose the context the way the system does, from inside the live canvas. The
    // extension handle has to be kept: once the context is gone, asking the canvas
    // for it again answers null, so a test that re-asked could never give it back.
    expect(await page.evaluate(() => {
        const canvas = document.querySelector<HTMLCanvasElement>(".ie-table-3d-canvas");
        const lose = canvas?.getContext("webgl2")?.getExtension("WEBGL_lose_context");
        if (!lose) return false;
        (window as unknown as {__ieLose: unknown}).__ieLose = lose;
        lose.loseContext();
        return true;
    })).toBe(true);

    // The table is held, not thrown away: no print-sheet notice, a restoring note,
    // and the canvas still on the page.
    await expect(stage).toHaveAttribute("data-context-lost", "true");
    await expect(page.getByTestId("ie-table-3d-context-lost")).toBeVisible();
    await expect(page.getByTestId("ie-table-3d-fallback")).toHaveCount(0);
    await expect(page.getByTestId("ie-map")).toHaveCount(0);
    expect(await page.evaluate(() => {
        const canvas = document.querySelector(".ie-table-3d-canvas");
        return canvas !== null && canvas.isConnected;
    })).toBe(true);

    // Give it back: the table notices, says so, and draws into the same canvas.
    await page.evaluate(() => {
        (window as unknown as {__ieLose: {restoreContext: () => void}}).__ieLose.restoreContext();
    });
    await expect(stage).toHaveAttribute("data-context-lost", "false", {timeout: 15000});
    await expect(page.getByTestId("ie-table-3d-context-lost")).toHaveCount(0);
    await expect(page.getByTestId("ie-table-3d-fallback")).toHaveCount(0);
    expect(Number(await stage.getAttribute("data-draw-calls"))).toBeGreaterThan(0);

    // And the board still works: the same layers, and a click still selects.
    await expect(stage).toHaveAttribute("data-markers", "145");
    const box = await stage.boundingBox();
    await page.mouse.click(box!.x + box!.width * 0.52, box!.y + box!.height * 0.45);
    await expect(page.locator('[data-testid="ie-space-card"] .ie-space-card-title')).toBeVisible();
});
