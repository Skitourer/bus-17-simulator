// @ts-check
/**
 * Visual tests (#19): from the menu to the 3D game, and a few views on the road, compared with the pictures
 * of `reference/`. After a wanted change of look: `npm run test:visual:update`, then check the new pictures.
 */
import { expect, test } from '@playwright/test';
import { drawFrames, hideInterface, open, prepare, waitForGame } from './harness.js';

/** Frames drawn before a picture: the camera and the tiles settle. */
const SETTLING_FRAMES = 30;

/** @param {import('@playwright/test').Page} page @param {string} picture @param {string[]} errors */
async function comparePicture(page, picture, errors) {
  await waitForGame(page);
  await drawFrames(page, SETTLING_FRAMES);
  await hideInterface(page);
  await expect(page).toHaveScreenshot(`${picture}.png`);
  expect(errors).toEqual([]);
}

for (const direction of [0, 1])
  test(`from the menu to the game, direction ${direction}`, async ({ page }) => {
    const errors = await prepare(page);
    await open(page, 'index.html');
    await page.locator('[data-screen="play"]').click();
    const choice = page.locator('#dirChips button').nth(direction);
    await choice.click();
    await expect(choice).toHaveClass(/\bon\b/);
    await page.locator('#goBtn').click();
    await page.waitForURL(/hd2d\.html/);
    await comparePicture(page, `line-17-direction-${direction}`, errors);
  });

const DRIVE = 'dep=10:00&day=20261201&date=20261201&weather=dry&auto&s=3000&ff=20';
const VIEWS = {
  'bus-outside': `line=17&route=0&${DRIVE}`,
  'bus-cab': `line=17&route=1&cam=3&${DRIVE}`,
  'tram-outside': `line=B&route=0&bus=tram&${DRIVE}`,
};
for (const [picture, query] of Object.entries(VIEWS))
  test(`on the road, ${picture}`, async ({ page }) => {
    const errors = await prepare(page);
    await open(page, `hd2d.html?${query}`);
    await comparePicture(page, picture, errors);
  });
