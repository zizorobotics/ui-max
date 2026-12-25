// Does the browser on this machine ask pages for reduced motion (Windows: Settings > Accessibility > Visual effects >
// Animation effects off)? The homepage holds everything still when it does.   node projects/yascuts-v1/motion-check.mjs
import puppeteer from 'puppeteer-core';
import { findBrowser } from '../../tools/browser.mjs';

const browser = await puppeteer.launch({ executablePath: findBrowser(), headless: 'new', args: ['--no-first-run'] });
const page = await browser.newPage();
await page.goto('about:blank');
console.log('prefers-reduced-motion: reduce =', await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches));
await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
console.log('after emulating no-preference =', await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches));
await browser.close();
