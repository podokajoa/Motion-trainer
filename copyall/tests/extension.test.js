const { chromium } = require('playwright');
const EXT = '/home/user/motion-trainer/copyall/extension';
(async () => {
  const ctx = await chromium.launchPersistentContext('/tmp/catest/prof', { channel: 'chromium', headless: true, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  let sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
  const page = await ctx.newPage();
  await page.goto('http://localhost:8000/test.html?x=' + encodeURIComponent('http://127.0.0.1:8001/frame-x.html'));
  await page.waitForTimeout(800); await page.bringToFront();
  const n = await sw.evaluate(async () => { const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true }); return self.runOn(tab.id); });
  console.log('다른 출처 프레임에서 받아온 수:', n);
  await page.waitForTimeout(500);
  const ta = await page.evaluate(() => document.getElementById('__copyall_host').shadowRoot.querySelector('textarea').value);
  const warn = await page.evaluate(() => getComputedStyle(document.getElementById('__copyall_host').shadowRoot.querySelector('.warn')).display);
  for (const k of ['MARK-XFRAME', 'MARK-XFRAME-BOLD', 'MARK-CLOSED', 'MARK-SHADOW', 'MARK-IFRAME-SAME', 'MARK-VS-50', 'MARK-TC-3-30'])
    console.log(k, ta.includes(k) ? '✓' : '✗');
  console.log('경고 숨김:', warn === 'none');
  const i1 = ta.indexOf('MARK-XFRAME'), i0 = ta.indexOf('MARK-IFRAME-SCROLL-4'), i2 = ta.indexOf('13. 가상');
  console.log('프레임 글이 제자리(12번과 13번 사이):', i0 < i1 && i1 < i2);
  await page.screenshot({ path: '/tmp/catest/ext.png', clip: { x: 0, y: 0, width: 1280, height: 600 } });
  await ctx.close();
})();
