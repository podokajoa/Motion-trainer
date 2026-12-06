// node copyall/build.mjs  (terser 필요: TERSER=/path/to/node_modules/terser/dist/bundle.min.js)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const dir = path.dirname(new URL(import.meta.url).pathname);
const require = createRequire(import.meta.url);
const { minify } = require(process.env.TERSER || 'terser');

const core = fs.readFileSync(path.join(dir, 'src/core.js'), 'utf8');
const ui = fs.readFileSync(path.join(dir, 'src/ui.js'), 'utf8');
const lib = core + '\n' + ui;

// 확장 프로그램용 (자동 실행 없음)
fs.writeFileSync(path.join(dir, 'extension/copyall.js'), lib);

// 북마클릿용 (한 줄, 실행하면 창을 엶)
const min = (await minify(lib + '\nwindow.__copyall.open();', { compress: true, mangle: true, format: { comments: false, ascii_only: true } })).code;
fs.writeFileSync(path.join(dir, 'copyall.min.js'), min);
// 주소로 복사 페이지용 (자동으로 창을 열지 않음)
fs.writeFileSync(path.join(dir, 'copyall.lib.js'), (await minify(lib, { compress: true, mangle: true, format: { comments: false, ascii_only: true } })).code);
const href = 'javascript:' + encodeURIComponent('(function(){' + min + '})();void 0');
const tpl = fs.readFileSync(path.join(dir, 'src/index.tpl.html'), 'utf8');
// 폰용 짧은 코드: 주소 길이 제한(삼성 인터넷 2048자)이 있어 본체는 이 사이트에서 불러옴
const shortCode = "(function(){try{var s=document.createElement('script');s.src='https://podokajoa.github.io/Motion-trainer/copyall/copyall.min.js?v='+Date.now();s.onerror=function(){alert('이 사이트는 외부 코드를 막아 둬서 안 돼요. PC 북마크나 확장 프로그램을 써 주세요.')};document.documentElement.appendChild(s)}catch(e){alert('이 사이트에서는 안 돼요. PC 북마크나 확장 프로그램을 써 주세요.')}})()";
const shortHref = 'javascript:' + shortCode.replace(/ /g, '%20');
fs.writeFileSync(path.join(dir, 'index.html'), tpl.replace('{{BOOKMARKLET}}', href));
console.log('bookmarklet', href.length, 'chars, short', shortHref.length);
