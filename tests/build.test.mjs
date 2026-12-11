import { test } from 'node:test';
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { parts } from '../scripts/lib/score.mjs';
const score = (a, ref) => parts({ mobileUrl: 'x' }, null, a, ref).total;

test('적은 평가 수는 보정된다', () => {
  const few = score({ rating: 5, ratingCount: 2, updated: '2026-01-01', minOs: '15.0' }, '2026-01-02');
  const many = score({ rating: 4.2, ratingCount: 5000, updated: '2026-01-01', minOs: '15.0' }, '2026-01-02');
  assert.ok(many > few);
});

test('빌드 결과에 제외 업체가 없다', () => {
  execFileSync('node', ['scripts/build.mjs', '--base-url', 'https://example.invalid/p']);
  const banned = ['미투디스크', '파일캐스트', '파일이즈', '애플파일', '스마트파일', '피디팝', '꿀파일', '티플'];
  const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(`${d}/${e.name}`) : e.name.endsWith('.html') ? [`${d}/${e.name}`] : []);
  for (const f of walk('_site')) {
    const h = readFileSync(f, 'utf8');
    for (const b of banned) assert.ok(!h.includes(b), `${f}: ${b}`);
    assert.ok(!h.includes('href="/') || h.includes('href="/p/'), `${f}: 경로 접두사`);
  }
  const sm = readFileSync('_site/sitemap.xml', 'utf8');
  for (const u of ['/iphone/', '/rating/', '/android/']) assert.ok(sm.includes(u), `사이트맵: ${u}`);
});
