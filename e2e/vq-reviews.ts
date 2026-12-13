import {expect, type Page} from "@playwright/test";

export async function confirmReviews(page: Page) {
    const panel = page.locator('[data-testid="vq-review"]:visible');
    let confirmed = 0;
    for (let step = 0; step < 180 && await panel.count(); step++) {
        const button = panel.getByTestId("vq-confirm-settlement");
        if (!await button.count()) await panel.getByTestId("vq-review-switch").click();
        await button.click();
        confirmed++;
    }
    await expect(panel).toHaveCount(0);
    return confirmed;
}
