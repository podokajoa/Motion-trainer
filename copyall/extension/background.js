// 아이콘을 누르면: 모든 프레임에 같은 코드를 넣고, 다른 사이트 프레임의 글까지 받아서 위쪽 페이지 창에 합칩니다.
async function runOn(tabId) {
  const all = { tabId, allFrames: true };
  try { await chrome.scripting.executeScript({ target: all, files: ['copyall.js'] }); } catch (e) {}
  let extras = [];
  try {
    const res = await chrome.scripting.executeScript({ target: all, func: () => window.__copyall && window.__copyall.frameReport() });
    extras = res.filter(r => r.frameId !== 0 && r.result && !r.result.coveredByParent).map(r => r.result);
  } catch (e) {}
  await chrome.scripting.executeScript({ target: { tabId }, func: (x) => { window.__copyall.open({ extraFrames: x }); }, args: [extras] });
  return extras.length;
}
chrome.action.onClicked.addListener(tab => runOn(tab.id));
self.runOn = runOn;
