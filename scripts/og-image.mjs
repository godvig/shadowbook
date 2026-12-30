#!/usr/bin/env node
// Photographs scripts/og-image.html into public/og.png, the picture that shared links show.
//
//   npm run og-image      (CHROME_PATH=/path/to/chrome when Google Chrome is not installed)
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

/* global document */

const { CHROME_PATH } = process.env;
const browser = await chromium.launch({ executablePath: CHROME_PATH, channel: CHROME_PATH ? undefined : 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await page.goto(new URL('./og-image.html', import.meta.url).href);
  // A font that is missing would be replaced without a word.
  const fonts = await page.evaluate(() => document.fonts.ready.then((all) => [...all].map((font) => `${font.family}: ${font.status}`)));
  if (fonts.length !== 2 || !fonts.every((font) => font.endsWith(': loaded'))) throw new Error(`The fonts did not load (${fonts.join(', ')}). Run npm ci first.`);
  await page.screenshot({ path: fileURLToPath(new URL('../public/og.png', import.meta.url)) });
  console.log('wrote public/og.png');
} finally {
  await browser.close();
}
