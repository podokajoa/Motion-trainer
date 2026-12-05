const { chromium } = require('playwright');
const fs = require('fs');
const BASE = 'http://localhost:8000';
function expected(opts = {}) {
  const pad = (i, w) => String(i).padStart(w, '0'); const m = [];
  m.push('MARK-H1','MARK-BOLD','MARK-SPANBOLD','MARK-ITALIC','MARK-LINK','MARK-FAKEH','MARK-NEST-OUT-TOP','MARK-NEST-OUT-BOTTOM','MARK-WIDE-START','MARK-WIDE-END','MARK_TEXTAREA','MARK-LI-1','MARK-LI-2','MARK-LI-2a','MARK-LI-2b','MARK-GRID-H1','MARK-GRID-A3','MARK-SHADOW','MARK-SHADOW-BOLD','MARK-SLOT','MARK-IFRAME-SAME','MARK-END');
  for (let i = 1; i <= 50; i++) m.push('MARK-VS-' + pad(i, 2));
  for (let c = 1; c <= 30; c++) { m.push('MARK-HC-' + pad(c, 2)); for (let r = 1; r <= 3; r++) m.push(`MARK-TC-${r}-${pad(c, 2)}`); }
  for (let i = 1; i <= 10; i++) m.push('MARK-CLIP-' + pad(i, 2));
  for (let i = 1; i <= 12; i++) m.push('MARK-NEST-IN-' + pad(i, 2));
  for (let i = 1; i <= 20; i++) m.push('MARK-SCRIPT-' + pad(i, 2));
  for (let i = 1; i <= 4; i++) m.push('MARK-IFRAME-SCROLL-' + i);
  for (let k = 1; k <= 10; k++) m.push('MARK-LAZY-0-' + pad(k, 2));
  if (opts.deep) { for (let p = 1; p <= 3; p++) for (let k = 1; k <= 10; k++) m.push(`MARK-LAZY-${p}-${pad(k, 2)}`); for (let i = 1; i <= 1000; i++) m.push('MARK-VIRT-' + pad(i, 4)); }
  else for (let i = 1; i <= 7; i++) m.push('MARK-VIRT-' + pad(i, 4));
  if (opts.xframe) m.push('MARK-XFRAME', 'MARK-XFRAME-BOLD');
  if (opts.closed) m.push('MARK-CLOSED');
  return m;
}
function check(label, text, exp) {
  const miss = exp.filter(k => !new RegExp(k.replace(/[-]/g, '\\-') + '(?![0-9])').test(text));
  console.log(`${label}: ${exp.length - miss.length}/${exp.length} 찾음` + (miss.length ? '  빠짐: ' + miss.slice(0, 15).join(', ') + (miss.length > 15 ? ' …' : '') : ''));
  return miss;
}
(async () => {
  const href = fs.readFileSync('/home/user/motion-trainer/copyall/index.html', 'utf8').match(/id="bm" href="([^"]+)"/)[1];
  const code = decodeURIComponent(href.slice('javascript:'.length));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 } });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE });
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.goto(BASE + '/test.html?x=' + encodeURIComponent('http://127.0.0.1:8001/frame-x.html'));
  await page.waitForTimeout(500);
  await page.evaluate(code); // 북마크 누른 것과 같음
  await page.waitForTimeout(300);
  const r1 = await page.evaluate(() => { const r = window.__copyall.build({}); return { text: r.text, md: r.markdown, html: r.html, stats: r.stats }; });
  console.log('stats', JSON.stringify(r1.stats));
  check('바로 모으기(text)', r1.text, expected());
  check('바로 모으기(md)', r1.md, expected());
  check('바로 모으기(html)', r1.html, expected());
  console.log('숨긴 글 기본 제외:', !r1.text.includes('MARK-HIDDEN'));
  const r1h = await page.evaluate(() => window.__copyall.build({ includeHidden: true }).text);
  console.log('숨긴 글 옵션 포함:', r1h.includes('MARK-HIDDEN'));
  // 서식 확인
  const fm = {
    'h1 제목': /<h1>[^<]*MARK-H1/.test(r1.html), '굵게(b)': /<b>MARK-BOLD/.test(r1.html), '스타일 굵게→b': /<b>MARK-SPANBOLD/.test(r1.html),
    '가짜 제목→h1': /<h1>MARK-FAKEH/.test(r1.html), '표 30칸 행': (r1.html.match(/<tr>/g) || []).length >= 4, 'pre 대본': /<pre>진행자: MARK-SCRIPT-01 대사\n    게스트: MARK-SCRIPT-02/.test(r1.html),
    '링크': /href="https:\/\/example.com\/page"/.test(r1.html), 'md 제목': /^# 시험 제목 MARK-H1/m.test(r1.md), 'md 굵게': /\*\*MARK-BOLD 굵은 글\*\*/.test(r1.md),
    'md 표': /\| MARK-HC-01 \| MARK-HC-02 \|/.test(r1.md) && /\| --- \|/.test(r1.md), 'md 목록 중첩': /- MARK-LI-2 둘째\n\s+1\. MARK-LI-2a/.test(r1.md), 'md 링크': /\[MARK-LINK 링크\]\(https:\/\/example.com\/page\)/.test(r1.md),
    '텍스트 표=탭': /MARK-HC-01\tMARK-HC-02/.test(r1.text), 'textarea 들여쓰기': /\n  return "들여쓰기 유지";/.test(r1.text), 'div 표(role)': /\| MARK-GRID-H1 \| MARK-GRID-H2 \| MARK-GRID-H3 \|/.test(r1.md),
  };
  console.log('서식:', Object.entries(fm).map(([k, v]) => (v ? '✓' : '✗') + k).join('  '));
  // 패널 버튼으로 복사 (페이지가 copy 막아 둠)
  const host = page.locator('#__copyall_host');
  await page.screenshot({ path: '/tmp/catest/panel.png', clip: { x: 700, y: 0, width: 400, height: 560 } });
  await host.locator('button.copy').click(); await page.waitForTimeout(300);
  const clip = await page.evaluate(async () => { const it = (await navigator.clipboard.read())[0]; const o = {}; for (const t of it.types) o[t] = await (await it.getType(t)).text(); return o; });
  console.log('클립보드 형식:', Object.keys(clip).join(', '), '| 버튼:', await host.locator('button.copy').textContent());
  check('클립보드 html', clip['text/html'] || '', expected());
  // 끝까지 내려보기
  const t0 = Date.now();
  await host.locator('.row button').first().click();
  await page.waitForFunction(() => !document.getElementById('__copyall_host').shadowRoot.querySelector('.box').classList.contains('busy'), null, { timeout: 90000 });
  console.log('내려보기 시간', ((Date.now() - t0) / 1000).toFixed(1) + '초');
  const r2 = await page.evaluate(() => document.getElementById('__copyall_host').shadowRoot.querySelector('textarea').value);
  const r2full = await page.evaluate(() => { const vm = null; return null; });
  await host.locator('button.copy').click(); await page.waitForTimeout(300);
  const clip2 = await page.evaluate(async () => (await navigator.clipboard.readText()));
  check('끝까지 내려본 뒤(클립보드)', clip2, expected({ deep: true }));
  const order = [...clip2.matchAll(/MARK-VIRT-(\d{4})/g)].map(m => +m[1]); let ok = true; for (let i = 1; i < order.length; i++) if (order[i] !== order[i - 1] + 1) ok = false;
  console.log('가상 목록 순서 그대로:', ok, order.length, '줄');
  console.log('스크롤 위치 원래대로:', await page.evaluate(() => [window.scrollY, document.getElementById('virt').scrollTop, document.getElementById('vs').scrollTop].join(',')));
  await page.screenshot({ path: '/tmp/catest/panel2.png', clip: { x: 700, y: 0, width: 400, height: 560 } });
  fs.writeFileSync('/tmp/catest/out.md', r1.md); fs.writeFileSync('/tmp/catest/out.txt', clip2); fs.writeFileSync('/tmp/catest/out.html', clip['text/html'] || '');
  console.log('페이지 오류:', errs.length ? errs : '없음');
  await browser.close();
})();
