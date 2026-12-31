import fs from 'node:fs';
import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';

// Run the exact JavaScript the Debug iPhone target uses after loading its
// bundle. The macOS job also checks the native recipient and the built app's
// resources. This check exercises the in-memory bundle with no server or network.
const swift = fs.readFileSync('Ball8/Ball8App.swift', 'utf8');
const smoke = swift.match(/callAsyncJavaScript\("""([\s\S]*?)""", arguments:/)?.[1];
assert.ok(smoke, 'Missing simulator exercise');
const executablePath =
  process.env.CHROMIUM || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined);
const browser = await chromium.launch({ executablePath, args: ['--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({
    viewport: { width: 393, height: 852 },
    isMobile: true,
    hasTouch: true,
    offline: true,
  });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error));
  page.on('request', (request) => {
    if (/^https?:/.test(request.url())) errors.push(request.url());
  });
  await page.setContent(fs.readFileSync('Ball8/Game/index.html', 'utf8'), { timeout: 60000 });
  const result = await page.evaluate('(async () => {' + smoke + '})()');
  assert.deepEqual(errors, []);
  assert.equal(result, 'PASS');
  console.log('Passed the offline document load, WebGL, serve, flip, pause and resume exercise.');
} finally {
  await browser.close();
}
