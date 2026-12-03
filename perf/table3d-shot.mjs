/**
 * Deterministic screenshot of the Imperial Elegy 3D table (perf only).
 *
 * The scene draws from a fixed camera, a fixed game state and the published map
 * scan, so two revisions of `src/` should produce the **same pixels**.  This
 * script saves a PNG (and its SHA-256) for one revision; run it before and
 * after a rendering change and compare the hashes:
 *
 *   npx vite --port 5173 --strictPort &
 *   node perf/table3d-shot.mjs /tmp/before.png
 *   git stash push -- src/ && node perf/table3d-shot.mjs /tmp/after.png && git stash pop
 *   cmp /tmp/before.png /tmp/after.png
 *
 * It cannot tell "looks better"; it can tell "the batch changed the picture".
 */
import {chromium} from "@playwright/test";
import {createHash} from "crypto";
import {writeFileSync} from "fs";

const out = process.argv[2] ?? "/tmp/table3d.png";
const url = process.argv[3] ?? "http://localhost:5173/localIE";

const browser = await chromium.launch({
    headless: true,
    args: ["--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader"],
});
try {
    const page = await browser.newPage({viewport: {width: 1280, height: 800}, deviceScaleFactor: 1});
    await page.goto(url);
    await page.getByTestId("ie-map-view-table").click();
    const stage = page.locator(".ie-table-3d");
    await stage.waitFor();
    await page.waitForFunction(() => {
        const node = document.querySelector(".ie-table-3d");
        return node !== null && node.getAttribute("data-sheet-texture") === "loaded";
    }, undefined, {timeout: 60000});
    // Wait until the module counter faces have decoded and painted.
    await page.waitForFunction(() => {
        const node = document.querySelector(".ie-table-3d");
        const faces = Number(node?.getAttribute("data-faces") ?? "0");
        return faces > 0;
    }, undefined, {timeout: 60000});
    await page.waitForTimeout(1200);
    const shot = await stage.screenshot();
    writeFileSync(out, shot);
    const structure = await page.evaluate(() => {
        const node = document.querySelector(".ie-table-3d");
        const attr = (name) => Number(node?.getAttribute(name) ?? NaN);
        return {
            markers: attr("data-markers"), tokens: attr("data-tokens"), faces: attr("data-faces"),
            drawCalls: attr("data-draw-calls"), triangles: attr("data-triangles"),
        };
    });
    console.log(JSON.stringify({out, sha256: createHash("sha256").update(shot).digest("hex"), bytes: shot.length, structure}));
} finally {
    await browser.close();
}
