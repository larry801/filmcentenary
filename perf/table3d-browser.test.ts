/**
 * Real-browser measurement of the Imperial Elegy 3D table (perf only).
 *
 * Loads `/localIE` from a Vite server, switches to the table view and reads the
 * scene's own instrumentation (`data-markers`, `data-draw-calls`, ...) plus a
 * frame-gap trace taken **inside the page**:
 *
 *   rAF timestamps for N frames while the camera orbits, so the numbers are
 *   produced by the same browser that draws the scene, not inferred from CPU
 *   profiles or from the number of draw calls.
 *
 * Usage (needs the three.js dev server and a local Playwright browser):
 *
 *   npx vite --port 5173 --strictPort &
 *   npx jest --config perf/jest.config.js perf/table3d-browser.test.ts
 *
 * It is a *measurement*, not an assertion: it prints TABLE3D_BROWSER JSON so
 * two revisions can be compared with the same scenario.  It skips itself when
 * Playwright or a running server is unavailable, so CI (`yarn test`) is not
 * affected; the browser suite that does run on CI is `e2e/table3d.spec.ts`.
 */
import {spawn, type ChildProcess} from "child_process";
import * as http from "http";
import * as path from "path";

const maybe = process.env.TABLE3D_BROWSER === "1" ? it : it.skip;

const canReach = (url: string): Promise<boolean> => new Promise((resolve) => {
    const request = http.get(url, (response) => {
        response.resume();
        resolve(response.statusCode !== undefined && response.statusCode < 500);
    });
    request.on("error", () => resolve(false));
    request.setTimeout(1500, () => {
        request.destroy();
        resolve(false);
    });
});

const findServer = async (): Promise<{url: string; stop: () => void} | null> => {
    const local = "http://localhost:5173";
    if (await canReach(`${local}/localIE`)) return {url: local, stop: () => undefined};
    // Start one on a private port so a developer's own server is never touched.
    const port = 5199;
    const child: ChildProcess = spawn(path.join("node_modules", ".bin", "vite"), [
        "--port", String(port), "--strictPort",
    ], {cwd: path.join(__dirname, ".."), stdio: "ignore"});
    const url = `http://localhost:${port}`;
    for (let attempt = 0; attempt < 60; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 500));
        if (await canReach(`${url}/localIE`)) {
            return {url, stop: () => child.kill()};
        }
    }
    child.kill();
    return null;
};

maybe("3D table: structure + in-page frame gaps (real Chromium)", async () => {
    // Playwright is a dev dependency; the perf config is CommonJS.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const {chromium} = require("@playwright/test");
    const server = await findServer();
    if (server === null) {
        // eslint-disable-next-line no-console
        console.log("TABLE3D_BROWSER skipped: no Vite server could be started");
        return;
    }
    const browser = await chromium.launch({
        headless: true,
        args: ["--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader"],
    });
    try {
        const page = await browser.newPage({viewport: {width: 1280, height: 800}});
        await page.goto(`${server.url}/localIE`);
        await page.getByTestId("ie-map-view-table").click();
        const stage = page.locator(".ie-table-3d");
        await stage.waitFor();
        await page.waitForFunction(() => {
            const node = document.querySelector(".ie-table-3d");
            return node !== null && node.getAttribute("data-sheet-texture") === "loaded";
        }, undefined, {timeout: 60000});
        // Let the counter faces decode so `data-faces` is the settled value.
        await page.waitForTimeout(1500);

        const read = async () => page.evaluate(() => {
            const node = document.querySelector(".ie-table-3d");
            const attr = (name: string) => Number(node?.getAttribute(name) ?? NaN);
            return {
                markers: attr("data-markers"),
                tokens: attr("data-tokens"),
                faces: attr("data-faces"),
                drawCalls: attr("data-draw-calls"),
                triangles: attr("data-triangles"),
                shadows: node?.getAttribute("data-shadows"),
                pixelRatio: attr("data-pixel-ratio"),
            };
        });

        const structure = await read();

        // One frame-gap trace: orbit the camera for ~2 s and record rAF times.
        const box = await stage.boundingBox();
        if (box === null) throw new Error("table has no box");
        const frames = await page.evaluate(async ({x, y, width, height}) => {
            const target = document.querySelector("canvas.ie-table-3d-canvas") as HTMLCanvasElement | null;
            if (target === null) throw new Error("no canvas");
            // Dispatch real pointer events on the canvas so the table's own
            // orbit handling runs; a synthetic `requestAnimationFrame` loop
            // then only records when the browser painted.
            const point = (dx: number, dy: number) => new PointerEvent("pointermove", {
                bubbles: true, cancelable: true, pointerId: 1, pointerType: "mouse", isPrimary: true,
                button: 0, buttons: 1, clientX: x + width / 2 + dx, clientY: y + height / 2 + dy,
            });
            target.dispatchEvent(new PointerEvent("pointerdown", {
                bubbles: true, cancelable: true, pointerId: 1, pointerType: "mouse", isPrimary: true,
                button: 0, buttons: 1, clientX: x + width / 2, clientY: y + height / 2,
            }));
            const timestamps: number[] = [];
            const start = performance.now();
            await new Promise<void>((resolve) => {
                const loop = () => {
                    const elapsed = performance.now() - start;
                    timestamps.push(elapsed);
                    target.dispatchEvent(point(elapsed * 0.12, Math.sin(elapsed / 240) * 40));
                    if (elapsed < 2000) requestAnimationFrame(loop);
                    else resolve();
                };
                requestAnimationFrame(loop);
            });
            target.dispatchEvent(new PointerEvent("pointerup", {
                bubbles: true, cancelable: true, pointerId: 1, pointerType: "mouse", isPrimary: true,
                button: 0, buttons: 0, clientX: x + width / 2 + 240, clientY: y + height / 2,
            }));
            const gaps: number[] = [];
            for (let i = 1; i < timestamps.length; i += 1) gaps.push(timestamps[i] - timestamps[i - 1]);
            return {gaps, frames: timestamps.length};
        }, {x: box.x, y: box.y, width: box.width, height: box.height});

        const sorted = [...frames.gaps].sort((a, b) => a - b);
        const percentile = (p: number) => +sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))].toFixed(2);
        const summary = {
            frames: frames.frames,
            gapMedianMs: percentile(0.5),
            gapP90Ms: percentile(0.9),
            gapP99Ms: percentile(0.99),
            gapMaxMs: +sorted[sorted.length - 1].toFixed(2),
            // A "long" frame is one that missed two 60 Hz slots.
            longFrames: sorted.filter((gap) => gap > 34).length,
        };
        // eslint-disable-next-line no-console
        console.log("TABLE3D_BROWSER " + JSON.stringify({structure, frames: summary}, null, 1));

        expect(structure.markers).toBe(145);
        expect(structure.drawCalls).toBeGreaterThan(0);
        expect(frames.frames).toBeGreaterThan(10);
    } finally {
        await browser.close();
        server.stop();
    }
}, 900000);
