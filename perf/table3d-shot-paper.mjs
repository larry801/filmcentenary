/**
 * Deterministic screenshot of the Imperial Elegy 3D table, paper material.
 *
 * `table3d-shot.mjs` captures the felt table (shadows on).  This one switches
 * to the plain paper material first, where the scene draws with no shadow map,
 * so a diff isolates the non-shadow picture:
 *
 *   node perf/table3d-shot-paper.mjs /tmp/before-paper.png
 */
import {chromium} from "@playwright/test";
import {createHash} from "crypto";
import {writeFileSync} from "fs";

const out = process.argv[2] ?? "/tmp/table3d-paper.png";
const url = process.argv[3] ?? "http://localhost:5173/localIE";

const browser = await chromium.launch({
    headless: true,
    args: ["--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader"],
});
try {
    const page = await browser.newPage({viewport: {width: 1280, height: 800}, deviceScaleFactor: 1});
    await page.goto(url);
    await page.getByTestId("ie-map-view-table").click();
    await page.locator(".ie-table-3d").waitFor();
    await page.waitForFunction(() => {
        const node = document.querySelector(".ie-table-3d");
        return node !== null && node.getAttribute("data-sheet-texture") === "loaded";
    }, undefined, {timeout: 60000});
    await page.getByTestId("ie-table-art-paper").click();
    await page.waitForFunction(() => {
        const node = document.querySelector(".ie-table-3d");
        return node !== null && node.getAttribute("data-art") === "paper";
    }, undefined, {timeout: 30000});
    await page.waitForFunction(() => {
        const node = document.querySelector(".ie-table-3d");
        return Number(node?.getAttribute("data-faces") ?? "0") > 0;
    }, undefined, {timeout: 60000});
    await page.waitForTimeout(1200);
    const shot = await page.locator(".ie-table-3d").screenshot();
    writeFileSync(out, shot);
    const structure = await page.evaluate(() => {
        const node = document.querySelector(".ie-table-3d");
        const attr = (name) => Number(node?.getAttribute(name) ?? NaN);
        return {drawCalls: attr("data-draw-calls"), triangles: attr("data-triangles"), shadows: node?.getAttribute("data-shadows")};
    });
    console.log(JSON.stringify({out, sha256: createHash("sha256").update(shot).digest("hex"), bytes: shot.length, structure}));
} finally {
    await browser.close();
}
