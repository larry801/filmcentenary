import {expect, test} from "@playwright/test";

/**
 * The Song-Jinn "one sheet": one status row over a persistent map, with the
 * rule-mandated decision in a single dock. These checks are deliberately
 * behavioural (what a player can see and press), not a snapshot of markup.
 */
test.describe("Song-Jinn one sheet", () => {
    test("mounts with one status row, a map and the opening decision", async ({page}) => {
        await page.goto("/local");

        await expect(page.getByTestId("sj-status")).toBeVisible();
        await expect(page.getByTestId("sj-map")).toBeVisible();

        const decision = page.getByTestId("sj-decision");
        await expect(decision).toBeVisible();
        await expect(decision.getByRole("heading", {name: "选择先手玩家"})).toBeVisible();
        // Exactly one filled action inside the decision dock.
        await expect(decision.locator('[data-primary="true"]')).toHaveCount(1);
    });

    test("answers the opening decision and moves to plan selection", async ({page}) => {
        await page.goto("/local");

        const decision = page.getByTestId("sj-decision");
        await decision.getByRole("button", {name: "确定先手"}).click();

        // Either plan selection opens, or the drawn plans are all unplayable
        // and the engine advances to showing plans; both leave the opening
        // decision behind.
        await expect(decision).not.toContainText("选择先手玩家");
    });

    test("opens and closes the orders, info and log drawers", async ({page}) => {
        await page.goto("/local");

        await page.getByRole("button", {name: "指令"}).click();
        const orders = page.getByTestId("sj-orders-drawer");
        await expect(orders).toHaveAttribute("data-open", "true");
        await orders.getByRole("button", {name: "关闭"}).click();
        await expect(orders).toHaveAttribute("data-open", "false");

        await page.getByRole("button", {name: /信息/}).click();
        const info = page.getByTestId("sj-info-drawer");
        await expect(info).toHaveAttribute("data-open", "true");
        await info.getByRole("button", {name: "关闭"}).click();
        await expect(info).toHaveAttribute("data-open", "false");

        await page.getByRole("button", {name: /记录/}).click();
        const log = page.getByTestId("sj-log-drawer");
        await expect(log).toHaveAttribute("data-open", "true");
        await expect(log.getByRole("tab", {name: "记录"})).toBeVisible();
        await log.getByRole("button", {name: "关闭"}).click();
        await expect(log).toHaveAttribute("data-open", "false");
    });

    test("selects a map region and shows its place card", async ({page}) => {
        await page.goto("/local");

        await expect(page.getByTestId("sj-map")).toBeVisible();
        // The zoomed atlas can put a region's centre outside the viewport;
        // dispatch the click instead of relying on hit testing.
        await page.locator(".sj-region-path").first().dispatchEvent("click");
        const card = page.getByTestId("sj-place-card");
        await expect(card).toBeVisible();
        await expect(card).toContainText("地形");
    });

    test("switches hotseat seats without duplicating the shell", async ({page}) => {
        await page.goto("/local");

        const tabs = page.getByRole("tablist", {name: "本地玩家面板"});
        await expect(tabs).toBeVisible();
        await expect(page.getByTestId("sj-status")).toHaveCount(1);

        await tabs.getByRole("tab", {name: "金"}).click();
        await expect(tabs.getByRole("tab", {name: "金"})).toHaveAttribute("aria-selected", "true");
        await expect(page.getByTestId("sj-status")).toHaveCount(1);
    });

    test("keeps the hand in a bottom tray", async ({page}) => {
        await page.goto("/local");

        const hand = page.getByTestId("sj-hand");
        await expect(hand).toBeVisible();
        await hand.getByRole("button", {name: "展开手牌"}).click();
        await expect(hand).toHaveAttribute("data-open", "true");
        await expect(hand.locator(".sj-card-row").first()).toBeVisible();
    });
});
