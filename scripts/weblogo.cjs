// 웹 로고 수집: 공식 PC 사이트를 실제 브라우저로 열어 헤더 로고 요소만 잘라 PNG로 저장한다.
// node scripts/weblogo.cjs [id ...]   결과: src/weblogo/<id>.png, data/weblogos.json
const { chromium } = require('playwright');
const fs = require('fs');
const vendors = JSON.parse(fs.readFileSync('data/vendors.json', 'utf8'));
const only = process.argv.slice(2);
const fixed = JSON.parse(fs.readFileSync('data/weblogo-sources.json', 'utf8'));
const out = fs.existsSync('data/weblogos.json') ? JSON.parse(fs.readFileSync('data/weblogos.json', 'utf8')) : {};
(async () => {
  const b = await chromium.launch();
  for (const v of vendors) {
    if (only.length && !only.includes(v.id)) continue;
    const p = await b.newPage({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 2, locale: 'ko-KR' });
    try {
      if (fixed[v.id]) {
        const r = await p.request.get(fixed[v.id], { headers: { referer: v.url } });
        if (!r.ok()) throw new Error('지정 로고 HTTP ' + r.status());
        await p.setContent(`<body style="margin:0;background:transparent"><img id="l" src="data:image/*;base64,${(await r.body()).toString('base64')}"></body>`);
        await p.locator('#l').screenshot({ path: `src/weblogo/${v.id}.png`, omitBackground: true });
        out[v.id] = { from: new URL(fixed[v.id]).host, at: new Date().toISOString().slice(0, 10), fixed: true };
        console.log(v.id, 'ok(지정)');
        await p.close();
        continue;
      }
      await p.goto(v.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await p.waitForTimeout(3500);
      let h = null;
      for (const f of p.frames()) {
        const fh = await f.evaluateHandle(() => {
        const vis = (e) => { const r = e.getBoundingClientRect(); return r.width >= 60 && r.height >= 18 && r.height <= 140 && r.top < 260 && r.left < 900; };
        const score = (e) => {
          const s = ((e.getAttribute('src') || '') + ' ' + (e.className?.baseVal ?? e.className ?? '') + ' ' + (e.id || '') + ' ' + (e.getAttribute('alt') || '')).toLowerCase();
          let n = 0;
          if (/logo/.test(s)) n += 5;
          if (/event|banner|join|pop|fixed/.test(s)) n -= 4;
          const a = e.closest('a');
          if (a && /^(\/|\.\/|https?:\/\/[^/]+\/?)(index|main)?[^/]*$/.test(a.getAttribute('href') || '') ) n += 2;
          if (e.closest('header,#header,.header,h1')) n += 2;
          n -= e.getBoundingClientRect().top / 100;
          return n;
        };
        const cands = [...document.querySelectorAll('img,svg,h1 a,a[class*=logo],div[class*=logo],span[class*=logo]')].filter(vis);
        cands.sort((x, y) => score(y) - score(x));
        return cands[0] && score(cands[0]) > 0 ? cands[0] : null;
        }).catch(() => null);
        if (fh?.asElement()) { h = fh; break; }
      }
      const el = h?.asElement();
      if (!el) throw new Error('로고 후보 없음');
      await el.screenshot({ path: `src/weblogo/${v.id}.png`, omitBackground: true });
      out[v.id] = { from: new URL(p.url()).host, at: new Date().toISOString().slice(0, 10) };
      console.log(v.id, 'ok');
    } catch (e) { console.log(v.id, '실패', e.message.split('\n')[0]); }
    await p.close();
  }
  await b.close();
  fs.writeFileSync('data/weblogos.json', JSON.stringify(out, null, 1) + '\n');
})();
