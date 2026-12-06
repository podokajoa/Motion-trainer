/* 전체 복사 — 화면 오른쪽 위에 뜨는 작은 창 */
(function () {
  'use strict';
  var C = window.__copyall;
  if (!C || C.open) return;

  var CSS = [
    ':host{all:initial}',
    '.box{position:fixed;top:12px;right:12px;z-index:2147483647;width:min(380px,calc(100vw - 24px));max-height:calc(100vh - 24px);overflow:auto;',
    'background:#fff;color:#16181d;border:1px solid #d5d9e0;border-radius:14px;box-shadow:0 10px 40px rgba(0,0,0,.25);',
    'font:14px/1.45 system-ui,-apple-system,"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif;padding:14px;box-sizing:border-box}',
    '.head{display:flex;align-items:center;justify-content:space-between;margin-bottom:6px}',
    '.title{font-weight:800;font-size:16px}',
    '.x{border:0;background:none;font-size:20px;line-height:1;cursor:pointer;color:#666;padding:4px 6px}',
    '.big{font-size:26px;font-weight:800;letter-spacing:-.5px}',
    '.sub{color:#5b6270;font-size:12.5px;margin:2px 0 10px}',
    '.warn{background:#fff6e0;border:1px solid #f1d38a;border-radius:8px;padding:6px 8px;font-size:12.5px;margin:0 0 10px;color:#6b4e00}',
    '.seg{display:flex;border:1px solid #cfd4dc;border-radius:10px;overflow:hidden;margin-bottom:10px}',
    '.seg button{flex:1;border:0;background:#fff;padding:8px 4px;font:inherit;font-size:13px;cursor:pointer;color:#333}',
    '.seg button+button{border-left:1px solid #cfd4dc}',
    '.seg button.on{background:#16181d;color:#fff;font-weight:700}',
    '.copy{width:100%;border:0;border-radius:10px;background:#2563eb;color:#fff;font:inherit;font-weight:800;font-size:16px;padding:12px;cursor:pointer}',
    '.copy.done{background:#16a34a}',
    '.row{display:flex;gap:6px;margin-top:8px}',
    '.row button{flex:1;border:1px solid #cfd4dc;border-radius:10px;background:#fff;font:inherit;font-size:13px;padding:8px 4px;cursor:pointer;color:#222}',
    '.opts{margin-top:10px;font-size:13px;color:#333}',
    '.opts label{display:flex;gap:6px;align-items:center;margin:4px 0;cursor:pointer}',
    'textarea{width:100%;box-sizing:border-box;height:140px;margin-top:10px;border:1px solid #e1e4ea;border-radius:8px;padding:8px;',
    'font:12px/1.4 ui-monospace,Consolas,monospace;color:#333;background:#fafbfc;resize:vertical}',
    '.busy{opacity:.55;pointer-events:none}'
  ].join('');

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function fmtNum(x) { return String(x).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }

  C.open = function (o) {
    o = o || {};
    var old = document.getElementById(C.HOST_ID); if (old) old.remove();
    var host = document.createElement('div'); host.id = C.HOST_ID;
    var root = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
    try { var sh = new CSSStyleSheet(); sh.replaceSync(CSS); root.adoptedStyleSheets = [sh]; }
    catch (e) { var st = document.createElement('style'); st.textContent = CSS; root.appendChild(st); }
    (document.body || document.documentElement).appendChild(host);

    var state = { fmt: 'rich', includeHidden: false, source: false, images: false, virtualMap: null, result: null };
    var box = el('div', 'box'); root.appendChild(box);
    var head = el('div', 'head'); head.appendChild(el('div', 'title', '전체 복사'));
    var x = el('button', 'x', '×'); x.title = '닫기'; x.onclick = function () { host.remove(); }; head.appendChild(x);
    box.appendChild(head);
    var big = el('div', 'big'); var sub = el('div', 'sub'); var warn = el('div', 'warn'); warn.style.display = 'none';
    box.appendChild(big); box.appendChild(sub); box.appendChild(warn);

    var seg = el('div', 'seg');
    [['rich', '서식 그대로'], ['text', '글자만'], ['md', '마크다운']].forEach(function (p) {
      var b = el('button', p[0] === state.fmt ? 'on' : '', p[1]); b.dataset.f = p[0];
      b.onclick = function () { state.fmt = p[0]; [].forEach.call(seg.children, function (c) { c.className = c.dataset.f === state.fmt ? 'on' : ''; }); preview(); };
      seg.appendChild(b);
    });
    box.appendChild(seg);

    var copyBtn = el('button', 'copy', '복사하기'); box.appendChild(copyBtn);
    var row = el('div', 'row');
    var deepBtn = el('button', '', '끝까지 내려보기');
    var saveBtn = el('button', '', '파일로 저장');
    if (!o.noDeep) row.appendChild(deepBtn);
    row.appendChild(saveBtn); box.appendChild(row);

    var opts = el('div', 'opts');
    function chk(key, label) {
      var lb = el('label'); var c = document.createElement('input'); c.type = 'checkbox'; c.checked = state[key];
      c.onchange = function () { state[key] = c.checked; run(); };
      var sp = el('span', '', label); lb.appendChild(c); lb.appendChild(sp); opts.appendChild(lb); return sp;
    }
    var hidLabel = chk('includeHidden', '숨겨진 글도 넣기');
    chk('source', '맨 위에 페이지 제목·주소 넣기');
    chk('images', '이미지도 넣기 (서식 그대로일 때)');
    box.appendChild(opts);
    var ta = el('textarea'); ta.readOnly = true; box.appendChild(ta);

    function current() {
      var r = state.result;
      if (state.fmt === 'rich') return { html: r.html, text: r.text };
      if (state.fmt === 'md') return { text: r.markdown };
      return { text: r.text };
    }
    function preview() { if (state.result) ta.value = current().text.slice(0, 20000); }
    function run() {
      var r = state.result = C.build(Object.assign({ includeHidden: state.includeHidden, source: state.source, images: state.images, virtualMap: state.virtualMap || undefined, extraFrames: o.extraFrames }, o.buildOpts || {}));
      var s = r.stats;
      big.textContent = fmtNum(r.chars) + '자 모음';
      var parts = [];
      if (s.scrollBoxes) parts.push('스크롤 칸 ' + s.scrollBoxes);
      if (s.hScroll) parts.push('가로 스크롤 ' + s.hScroll);
      if (s.tables) parts.push('표 ' + s.tables);
      if (s.frames) parts.push('프레임 ' + s.frames);
      if (s.virtual) parts.push('긴 목록 ' + s.virtual);
      sub.textContent = parts.length ? parts.join(' · ') + ' 포함' : '이 페이지의 글을 모두 모았어요';
      hidLabel.textContent = '숨겨진 글도 넣기' + (s.hiddenChars && !state.includeHidden ? ' (' + fmtNum(s.hiddenChars) + '자 있음)' : '');
      if (s.blockedFrames.length) {
        warn.style.display = '';
        warn.textContent = o.blockedNote ? o.blockedNote.replace('{n}', s.blockedFrames.length) : '다른 사이트에서 불러온 칸 ' + s.blockedFrames.length + '개는 보안 때문에 북마크로는 못 읽어요. 크롬 확장 프로그램 버전을 쓰면 같이 모아요.';
      } else warn.style.display = 'none';
      copyBtn.textContent = '복사하기'; copyBtn.className = 'copy';
      preview();
    }

    copyBtn.onclick = function () {
      C.copy(current()).then(function (ok) {
        copyBtn.textContent = ok ? '복사됐어요! 붙여넣기 하세요' : '복사 실패 — 파일로 저장을 눌러 주세요';
        copyBtn.className = ok ? 'copy done' : 'copy';
      });
    };
    saveBtn.onclick = function () {
      var r = state.result, name = (r.title || 'page').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 60) || 'page';
      if (state.fmt === 'rich') C.download(name + '.html', 'text/html', '<!doctype html><html><head><meta charset="utf-8"><title>' + name.replace(/[<>&]/g, ' ') + '</title></head><body>' + r.html.replace('<meta charset="utf-8">', '') + '</body></html>');
      else if (state.fmt === 'md') C.download(name + '.md', 'text/markdown', r.markdown);
      else C.download(name + '.txt', 'text/plain', r.text);
    };
    deepBtn.onclick = function () {
      box.classList.add('busy'); deepBtn.textContent = '내려보는 중…';
      C.deepScroll(function (k, total) { deepBtn.textContent = '내려보는 중… ' + k + '/' + total; }).then(function (vm) {
        state.virtualMap = vm; box.classList.remove('busy'); deepBtn.textContent = '끝까지 내려보기'; run();
        sub.textContent = '끝까지 내려봤어요 · ' + sub.textContent;
      });
    };
    run();
    return state;
  };
})();
