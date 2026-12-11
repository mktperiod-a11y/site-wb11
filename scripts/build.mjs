// 정적 사이트 생성: node scripts/build.mjs [--base-url https://example.com/path]
import { readFile, writeFile, mkdir, rm, cp } from 'node:fs/promises';
import { existsSync, writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { parts, EXCLUDED } from './lib/score.mjs';

const arg = process.argv.indexOf('--base-url');
const BASE = (arg > -1 ? process.argv[arg + 1] : process.env.BASE_URL || 'https://example.invalid').replace(/\/$/, '');
const ROOT = new URL(BASE).pathname.replace(/\/$/, '');
const OUT = '_site';
const BANNED = ['미투디스크', '파일캐스트', '파일이즈', '애플파일', '스마트파일', '피디팝', '꿀파일', '티플'];
const read = async (f) => JSON.parse(await readFile(f, 'utf8'));
const vendors = (await read('data/vendors.json')).filter((v) => !EXCLUDED.includes(v.id));
const ios = (await read('data/appstore.json')).apps;
const playData = await read('data/play.json');
const play = playData.apps;
const ref = playData.collectedAt;
const [Y, M] = ref.split('-').map(Number);

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const dot = (d) => d.replaceAll('-', '.');
const md = (d) => `${+d.slice(5, 7)}월 ${+d.slice(8, 10)}일`;
const n = (x) => x.toLocaleString('ko-KR');
const inst = (x) => (x >= 1e6 ? `${x / 1e6 * 100}만` : x >= 1e4 ? `${x / 1e4}만` : n(x)) + '+';
const josa = (w, a, b) => ((w.charCodeAt(w.length - 1) - 0xac00) % 28 ? a : b);

const list0 = vendors
  .map((v) => ({ ...v, play: play[v.id], ios: ios[v.id], p: parts(v, play[v.id], ios[v.id], ref) }))
const ed = await read('data/editorial.json');
const ranking = await read('data/ranking.json');
const cmt = Object.fromEntries(ed.order.map((x) => [x.id, x]));
// 노출은 ranking.json의 shown만. 대기열은 화면·사이트맵에 넣지 않는다.
const list = ranking.shown.map((id) => list0.find((v) => v.id === id)).filter(Boolean);
list.forEach((v, i) => { v.rank = i + 1; v.ed = cmt[v.id] || {}; });
// 순위 기록(집계마다 한 줄). 가장 최근 기록이 이번 집계다.
const history = existsSync('data/rank-history.json') ? await read('data/rank-history.json') : [];
const nameOf = (id) => list0.find((v) => v.id === id)?.name || id;
const inList = (id) => list.some((v) => v.id === id);
const days = (d) => Math.max(0, Math.round((Date.parse(ref) - Date.parse(d)) / 864e5));

// 데이터에서 나온 문장만 쓴다
function fit(v) {
  const { devices: d } = v.p;
  if (d.android && d.ios) return '안드로이드·아이폰을 같이 쓰는 집';
  if ((v.play?.installs || 0) >= 500000) return '이용자가 많은 큰 웹하드를 찾는 분';
  if (!d.android && !d.ios) return 'PC에서 주로 받는 분';
  if (v.p.raw >= 4.6) return '평이 좋은 곳을 먼저 써 보려는 분';
  return d.ios && !d.android ? '아이폰으로 주로 보는 분' : '안드로이드 폰으로 주로 보는 분';
}
function why(v) {
  const s = [];
  const { p } = v;
  if (p.cnt) s.push(`두 스토어 평가 ${n(p.cnt)}건 평균 ★${p.raw.toFixed(2)}`);
  if (v.play?.installs) s.push(`안드로이드 설치 ${inst(v.play.installs)}`);
  if (p.last <= 60) s.push('최근 두 달 안에 앱 업데이트');
  else if (p.last > 365 && p.last !== Infinity) s.push('앱 업데이트가 1년 넘게 멈춤');
  if (!p.devices.android && !p.devices.ios) s.push('스토어 앱 미확인');
  return s.join(' · ');
}
const devTags = (d) => [['PC', d.pc], ['모바일웹', d.web], ['안드로이드', d.android], ['아이폰', d.ios]]
  .map(([t, on]) => `<span class="tag${on ? '' : ' off'}">${t}</span>`).join('');
// 웹 로고(가로형). 파일이 없으면 이름 글자로 대신한다.
const icon = (v, h = 40) => existsSync(`src/weblogo/${v.id}.png`)
  ? `<img class="wl" src="/weblogo/${v.id}.png" height="${h}" alt="${esc(v.name)}" loading="lazy">`
  : `<span class="wl ph">${esc(v.name)}</span>`;
const go = (v, cls = 'go', label = '사이트 바로가기') => `<a class="${cls}" href="/visit/${v.id}/" rel="nofollow sponsored" target="_blank">${label} ›</a>`;

function page({ path, title, desc, body, crumbs = [], ld = [], noindex = false, head = '' }) {
  const url = BASE + path;
  const nav = [['/', '웹하드 순위'], ['/guide/', '고르는 법'], ['/method/', '선정 기준']];
  const bc = crumbs.length ? `<nav class="bc" aria-label="위치"><a href="/">홈</a>${crumbs.map((t) => ` › ${esc(t)}`).join('')}</nav>` : '';
  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; img-src 'self'; style-src 'self'; script-src 'none'; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="strict-origin-when-cross-origin">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
${noindex ? '<meta name="robots" content="noindex,nofollow">' : `<link rel="canonical" href="${url}">`}
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${url}">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/icon-32.png" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta property="og:image" content="${BASE}/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:site_name" content="웹하드 비교노트">
<meta name="twitter:card" content="summary_large_image">
<link rel="stylesheet" href="/site.css">
${head}${ld.map((o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`).join('\n')}
</head>
<body>
<header class="top"><div class="wrap">
<a class="brand" href="/"><img class="mk" src="/favicon.svg" width="28" height="28" alt="">웹하드 비교노트</a>
<nav class="menu" aria-label="주 메뉴">${nav.map(([h, t]) => `<a href="${h}"${h === path ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav>
</div></header>
<main class="wrap">
${bc}
${body}
</main>
<footer class="foot"><div class="wrap">
<p>이 순위는 편집부가 자체 기준으로 정리했으며, 업체 정책과 서비스 내용은 바뀔 수 있으니 이용 전 각 사이트에서 확인하세요. 바로가기에는 제휴 링크가 포함될 수 있습니다.</p>
<p class="fl"><a href="/iphone/">아이폰 웹하드</a> · <a href="/rating/">평점 높은 웹하드</a> · <a href="/android/">안드로이드 웹하드</a></p>
<p><a href="/legal/#disclaimer">면책 조항</a> · <a href="/legal/#copyright">저작권·복제 금지</a></p>
<p>© 웹하드 비교노트. 이 사이트의 글·순위·디자인을 허락 없이 복제하거나 옮겨 쓸 수 없습니다.</p>
</div></footer>
</body>
</html>
`;
}

// ---------- 홈 ----------
const tagsOf = (v) => {
  const t = [];
  if (v.p.devices.ios && v.p.devices.android) t.push('#안드·아이폰앱');
  else if (v.p.devices.android) t.push('#안드로이드앱');
  else if (!v.p.devices.ios) t.push('#PC전용');
  if (v.p.cnt >= 5000) t.push('#평가많음');
  if (v.p.last <= 60) t.push('#최근업데이트');
  else if (v.p.last > 365 && v.p.last !== Infinity) t.push('#업데이트정체');
  if ((v.play?.installs || 0) >= 500000) t.push('#설치50만+');
  return t.slice(0, 3).map((x) => `<span class="ht">${x}</span>`).join('');
};
const meta = (v) => [v.p.raw ? `★ ${v.p.raw.toFixed(1)}` : null, v.play?.installs ? `설치 ${inst(v.play.installs)}` : null,
  v.p.devices.ios && v.p.devices.android ? '안드·아이폰 앱' : v.p.devices.android ? '안드로이드 앱' : v.p.devices.ios ? '아이폰 앱' : 'PC']
  .filter(Boolean).map((x) => `<span>${x}</span>`).join('');
const card = (v) => `<li class="row">
<span class="no">${v.rank}</span>
<div class="bd">
<a class="lg" href="/review/${v.id}/">${icon(v, 34)}</a>
<h3><a href="/review/${v.id}/">${esc(v.name)}</a></h3>
<p>${esc(v.ed.comment || '')}</p>
<div class="mt">${meta(v)}</div>
</div>
${go(v, 'go', '바로가기')}
</li>`;
const champ = (v) => `<section class="champ" aria-labelledby="h-1">
<div class="big" aria-hidden="true">1</div>
<div class="cb">
<div class="clogo">${icon(v, 64)}</div>
<h2 id="h-1">${esc(v.name)}</h2>
<p class="cc">${esc(v.ed.comment || '')}</p>
<dl class="kpi">
<div><dt>두 스토어 평균</dt><dd>★ ${v.p.raw ? v.p.raw.toFixed(2) : '-'}</dd></div>
<div><dt>평가</dt><dd>${n(v.p.cnt)}건</dd></div>
<div><dt>안드로이드 설치</dt><dd>${v.play?.installs ? inst(v.play.installs) : '-'}</dd></div>
<div><dt>최근 업데이트</dt><dd>${v.p.last === Infinity ? '-' : Math.round(v.p.last) + '일 전'}</dd></div>
</dl>
${go(v, 'go big', `${esc(v.name)} 바로가기`)}
</div>
</section>`;

const top = list[0];
const byUsers = [...list].sort((a, b) => (b.play?.installs || 0) - (a.play?.installs || 0) || b.p.cnt - a.p.cnt)[0];
const byRating = [...list].filter((v) => v.p.cnt >= 500).sort((a, b) => b.p.raw - a.p.raw)[0];
const both = list.filter((v) => v.p.devices.ios && v.p.devices.android);
const fresh = [...list].sort((a, b) => a.p.last - b.p.last)[0];
const stale = list.filter((v) => v.p.last > 365 && v.p.last !== Infinity);
const noApp = list.filter((v) => !v.p.devices.android && !v.p.devices.ios);
const gaps = list.filter((v) => v.play?.rating && v.ios?.rating && v.ios.ratingCount >= 20)
  .map((v) => ({ v, g: Math.round((v.play.rating - v.ios.rating) * 100) / 100 })).sort((a, b) => Math.abs(b.g) - Math.abs(a.g));
const picks = [
  ['많이 쓰는 곳', byUsers, `안드로이드 설치 ${inst(byUsers.play.installs)}로 이용자 규모가 가장 큽니다.`],
  ['평이 좋은 곳', byRating, `평가 500건 이상인 곳 가운데 평균 ★${byRating.p.raw.toFixed(2)}로 가장 높습니다.`],
  ['아이폰도 쓴다면', both[0], `두 스토어 모두 앱이 있는 ${both.length}곳 중 편집부 순위가 가장 높습니다.`],
  ['관리가 활발한 곳', fresh, `앱 업데이트가 가장 최근입니다(${Math.round(fresh.p.last)}일 전).`],
];
// 이번 주 순위 변동: 이번 집계 기록의 changes(직전 날짜 기록과 비교)
const cur = history.at(-1)?.date === ref ? history.at(-1) : null;
const prevDate = cur ? history.at(-2)?.date : null;
const lastMoveDate = [...history].reverse().find((h) => h.changes?.length)?.date;
const moveRow = (c) => {
  const nm = inList(c.id) ? `<a href="/review/${c.id}/">${esc(nameOf(c.id))}</a>` : `<span class="nm">${esc(nameOf(c.id))}</span>`;
  const from = c.from ? `${c.from}위` : '후보', to = c.to ? `${c.to}위` : '후보';
  const d = c.from && c.to ? c.from - c.to : null;
  const badge = d === null ? (c.to ? '새로 진입' : '후보로 이동') : d > 0 ? `▲ ${d}` : `▼ ${-d}`;
  return `<li>${nm}<span class="ft">${from} → ${to}</span><b class="${d === null ? (c.to ? 'up' : 'dn') : d > 0 ? 'up' : 'dn'}">${badge}</b></li>`;
};
const moves = (cur?.changes || []).slice().sort((a, b) => (a.to ?? 99) - (b.to ?? 99));
const movesHtml = moves.length
  ? `<ul class="moves">${moves.map(moveRow).join('')}</ul><p class="note">${md(ref)} 집계${prevDate ? `, 직전 집계(${md(prevDate)})와 비교` : ''}. 순위는 매주 월요일 다시 정리합니다.</p>`
  : `<p>${md(ref)} 집계에서는 순위 변동이 없습니다.${lastMoveDate ? ` 마지막 변동은 ${md(lastMoveDate)}입니다.` : ''}</p>`;
const homeFaq = [
  ['웹하드 순위는 누가 정하나요?', `편집부가 정합니다. 두 스토어의 평점·평가 수·설치 수·업데이트 날짜와 기기 지원 범위를 참고하되, 수치만으로 줄을 세우지는 않습니다. 참고 지표는 업체별 페이지에서 모두 볼 수 있습니다.`],
  ['평점이 높은데 순위가 낮은 곳은 왜 그런가요?', `평가 수가 적으면 평점만 보고 판단하지 않습니다. 평가 20건의 ★4.9보다 평가 1만 건의 ★4.7을 더 믿을 만하다고 봅니다.`],
  ['앱이 없는 웹하드는 쓰기 불편한가요?', `스토어 앱이 확인되지 않은 곳은 PC 프로그램과 모바일 웹으로 이용합니다. 휴대폰으로 자주 본다면 앱이 있는 곳이 편합니다.`],
  ['순위는 얼마나 자주 바뀌나요?', '매주 월요일 스토어 자료를 새로 받아 순위를 다시 정리합니다. 변동이 있으면 그날 바로 반영됩니다.'],
  ['노제휴 웹하드는 왜 없나요?', '저작권 제휴가 확인되지 않은 곳은 다루지 않습니다. 이용 중 불법 자료로 의심되는 파일은 받지 말고 신고하세요.'],
];
const homeTitle = `웹하드 순위 ${M}월 - 웹하드 추천 P2P 사이트 TOP ${list.length}`;
const home = page({
  path: '/',
  title: homeTitle,
  desc: `편집부가 웹하드·P2P 사이트 ${list.length}곳을 비교해 고른 ${M}월 웹하드 추천 순위입니다. 1위 ${top.name}${josa(top.name, '을', '를')} 비롯해 두 스토어 평점·설치 수·기기 지원과 이번 주 순위 변동을 정리했습니다.`,
  ld: [{ '@context': 'https://schema.org', '@type': 'ItemList', name: homeTitle, dateModified: ref,
    itemListElement: list.map((v) => ({ '@type': 'ListItem', position: v.rank, name: v.name, url: `${BASE}/review/${v.id}/` })) },
  { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: homeFaq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) }],
  body: `<section class="hero home">
<p class="issue">${md(ref)} 갱신</p>
<h1>웹하드 순위 ${M}월</h1>
<p class="lead">편집부가 웹하드·P2P 사이트 ${list.length}곳을 직접 비교해 고른 추천 순위입니다. 안드로이드·아이폰 스토어에 쌓인 평가 ${n(list.reduce((t, v) => t + v.p.cnt, 0))}건과 앱 관리 상태를 함께 살폈습니다.</p>
</section>
<div class="layout"><div class="col">
${champ(top)}
<section aria-labelledby="h-rank"><h2 id="h-rank" class="lbl">2위부터 ${list.length}위까지</h2>
<ol class="rows" start="2">${list.slice(1).map(card).join('\n')}</ol>
<p class="note">순위는 편집부가 정했습니다. 선정 방향은 <a href="/method/">선정 기준</a>에서 볼 수 있습니다.</p>
</section></div>
<aside class="side" aria-labelledby="h-pick"><h2 id="h-pick" class="lbl">용도별로 고르면</h2>
<ul class="picks">${picks.map(([t, v, s]) => `<li><span class="pt">${t}</span><a class="pn" href="/review/${v.id}/"><span class="plg">${icon(v, 22)}</span>${esc(v.name)}</a><p>${s}</p>${go(v, 'go sm', '바로가기')}</li>`).join('')}</ul>
</aside></div>
<section aria-labelledby="h-move"><h2 id="h-move">이번 주 순위 변동</h2>
${movesHtml}</section>
<section aria-labelledby="h-sum"><h2 id="h-sum">이번 주 요약</h2>
<ul class="facts">
<li>편집부 1위는 <b>${esc(top.name)}</b>입니다. ${why(top)}.</li>
<li>두 스토어 모두 앱이 있는 곳은 ${both.length}곳(${both.map((v) => v.name).join(', ')})뿐입니다. 나머지는 아이폰에서 모바일 웹으로 이용합니다.</li>
${stale.length ? `<li>${stale.map((v) => v.name).join(', ')}${josa(stale.at(-1).name, '은', '는')} 앱 업데이트가 1년 넘게 없습니다.</li>` : ''}
${noApp.length ? `<li>${noApp.map((v) => v.name).join(', ')}${josa(noApp.at(-1).name, '은', '는')} 스토어 앱이 확인되지 않았습니다.</li>` : ''}
</ul></section>
<section aria-labelledby="h-gap"><h2 id="h-gap">안드로이드와 아이폰, 평가가 다른 곳</h2>
<p class="lead">같은 웹하드라도 기기에 따라 만족도가 다릅니다. 두 스토어 평점 차이가 큰 순서입니다(아이폰 평가 20건 이상).</p>
<ul class="gaps">${gaps.map(({ v, g }) => `<li><a href="/review/${v.id}/">${esc(v.name)}</a><span class="gr"><span>안드로이드 ★${v.play.rating.toFixed(2)}</span><span>아이폰 ★${v.ios.rating.toFixed(2)}</span></span><b class="${g > 0 ? 'and' : 'ios'}">${g > 0 ? '안드로이드' : '아이폰'} +${Math.abs(g).toFixed(2)}</b></li>`).join('')}</ul>
<p class="note">아이폰에서 평점이 크게 낮다면 아이폰 앱보다 모바일 웹이 나을 수 있습니다.</p></section>
<section aria-labelledby="h-tbl"><h2 id="h-tbl">웹하드 비교표</h2>
<div class="tbl"><table>
<thead><tr><th scope="col">순위</th><th scope="col">웹하드</th><th scope="col"><span class="wide">평균 </span>평점</th><th scope="col">평가 수</th><th scope="col"><span class="wide">안드로이드 </span>설치</th><th scope="col">아이폰<span class="wide"> 앱</span></th></tr></thead>
<tbody>${list.map((v) => `<tr><td>${v.rank}</td><th scope="row"><a href="/review/${v.id}/">${esc(v.name)}</a></th><td>${v.p.raw ? v.p.raw.toFixed(2) : '-'}</td><td>${v.p.cnt ? n(v.p.cnt) : '-'}</td><td>${v.play?.installs ? inst(v.play.installs) : '-'}</td><td>${v.ios ? '있음' : '-'}</td></tr>`).join('')}</tbody>
</table></div></section>
<section aria-labelledby="h-more"><h2 id="h-more">상황별로 보기</h2>
<div class="more">
<a href="/iphone/"><b>아이폰에서 쓸 수 있는 웹하드</b><span>앱스토어 앱이 있는 ${both.length}곳과 최소 iOS·아이패드 지원</span></a>
<a href="/rating/"><b>앱 평점 높은 웹하드</b><span>평가 수까지 함께 본 두 스토어 평점 순서</span></a>
<a href="/android/"><b>안드로이드 웹하드 앱 비교</b><span>설치 수·평점·업데이트로 본 구글 플레이 앱</span></a>
</div></section>
<section aria-labelledby="h-faq"><h2 id="h-faq">자주 묻는 질문</h2>
<dl class="faq">${homeFaq.map(([q, a]) => `<div><dt>${esc(q)}</dt><dd>${esc(a)}</dd></div>`).join('')}</dl></section>`,
});

// ---------- 업체 상세 ----------
function review(v) {
  const { p } = v;


  const near = list.filter((x) => Math.abs(x.rank - v.rank) <= 2 && x.id !== v.id);
  const cmp = near[0];
  const store = (label, s, extra) => s
    ? `<div class="st"><h3>${label}</h3><dl><div><dt>평점</dt><dd>★ ${s.rating?.toFixed(2) ?? '-'}</dd></div><div><dt>평가 수</dt><dd>${n(s.ratingCount)}</dd></div>${extra}<div><dt>최근 업데이트</dt><dd>${s.updated ? Math.max(0, Math.round((Date.parse(ref) - Date.parse(s.updated)) / 864e5)) + '일 전' : '-'}</dd></div></dl></div>`
    : `<div class="st off"><h3>${label}</h3><p>스토어 앱을 확인하지 못했습니다.</p></div>`;
  const mob = [
    v.play ? `안드로이드는 구글 플레이 앱이 있습니다(설치 ${inst(v.play.installs)}, ★${v.play.rating?.toFixed(2) ?? '-'}).` : '안드로이드 앱은 확인되지 않았습니다. 휴대폰에서는 브라우저로 접속해 이용합니다.',
    v.ios ? `아이폰은 앱스토어 앱이 있으며 iOS ${esc(v.ios.minOs)} 이상에서 설치됩니다${v.ios.ipad ? '. 아이패드에서도 쓸 수 있습니다' : ''}.` : '아이폰 앱은 확인되지 않았습니다. 사파리 등 브라우저로 접속해 이용합니다.',
    v.mobileUrl ? '모바일 전용 웹 화면이 따로 있습니다.' : '모바일 전용 웹 주소는 확인되지 않았습니다.',
  ];
  const flow = history.slice(-8).map((h) => ({ d: h.date, r: h.shown.indexOf(v.id) + 1 || null }));
  const rs = flow.map((f) => f.r).filter(Boolean);
  const diff = flow.length >= 2 && flow.at(-1).r && flow.at(-2).r ? flow.at(-2).r - flow.at(-1).r : null;
  const flowText = flow.length >= 2
    ? `최근 ${flow.length}번의 집계에서 ${Math.min(...rs)}위~${Math.max(...rs)}위 사이였습니다. ${diff === null ? '' : diff > 0 ? `직전 집계보다 ${diff}계단 올랐습니다.` : diff < 0 ? `직전 집계보다 ${-diff}계단 내려갔습니다.` : '직전 집계와 같은 순위입니다.'}`
    : '집계 기록이 쌓이면 순위 흐름을 함께 보여 드립니다.';
  return page({
    path: `/review/${v.id}/`,
    title: `${v.name} 평점·모바일·아이폰 앱 정리 - 웹하드 ${v.rank}위 (${M}월)`,
    desc: `${v.name} 평점과 모바일·아이폰 앱 지원을 정리했습니다. ${M}월 편집부 선정 웹하드 ${v.rank}위, ${why(v)}.`,
    crumbs: [v.name],
    body: `<section class="hero rv">${icon(v, 72)}<div>
<p class="chip">편집부 선정 ${v.rank}위</p>
<h1>${esc(v.name)} 평점과 모바일 이용 정리</h1>
<p class="lead">${esc(v.ed.comment || '')}</p><p class="note">${why(v)}</p>
<p>${go(v, 'btn', `${esc(v.name)} 바로가기`)}</p></div></section>
<section><h2>지원 기기</h2>
<div class="tags">${devTags(p.devices)}</div></section>
<section><h2>${esc(v.name)} 모바일·아이폰에서 쓰려면</h2><ul class="facts">${mob.map((x) => `<li>${x}</li>`).join('')}</ul></section>
<section><h2>최근 순위 흐름</h2>
<ol class="flow">${flow.map((f) => `<li><span>${md(f.d)}</span><b>${f.r ? `${f.r}위` : '후보'}</b></li>`).join('')}</ol>
<p class="note">${flowText}</p></section>
<section><h2>스토어별 수치</h2><div class="stores">
${store('안드로이드 (Google Play)', v.play, v.play ? `<div><dt>설치</dt><dd>${inst(v.play.installs)}</dd></div>` : '')}
${store('아이폰 (App Store)', v.ios, v.ios ? `<div><dt>최소 iOS</dt><dd>${esc(v.ios.minOs)}</dd></div>` : '')}
</div><p class="note">${md(ref)} 기준. 스토어 화면에 보이는 값과 시점에 따라 조금 다를 수 있습니다.</p></section>
${cmp ? `<section><h2>${esc(cmp.name)}${josa(cmp.name, '과', '와')} 비교하면</h2><p>${esc(cmp.name)}${josa(cmp.name, '은', '는')} 편집부 ${cmp.rank}위입니다. ${
  cmp.p.raw && p.raw ? `평균 평점은 ${p.raw > cmp.p.raw ? esc(v.name) : esc(cmp.name)}${josa(p.raw > cmp.p.raw ? v.name : cmp.name, '이', '가')} 높고, ` : ''}설치 수는 ${(v.play?.installs || 0) >= (cmp.play?.installs || 0) ? esc(v.name) : esc(cmp.name)} 쪽이 같거나 많습니다. <a href="/review/${cmp.id}/">${esc(cmp.name)} 보기</a></p></section>` : ''}
<section><h2>주변 순위</h2><ul class="mini">${near.map((o) => `<li><a href="/review/${o.id}/">${esc(o.name)} <span>${o.rank}위</span></a></li>`).join('')}</ul></section>`,
  });
}

// ---------- 고르는 법 ----------
const guide = page({
  path: '/guide/',
  title: `웹하드 고르는 법 - 평점·설치 수·앱 관리로 확인하기`,
  desc: '웹하드를 고를 때 가입 혜택보다 먼저 볼 것들입니다. 스토어 평점 읽는 법, 설치 수의 의미, 앱 업데이트 확인, 아이폰 이용 가능 여부를 정리했습니다.',
  crumbs: ['고르는 법'],
  body: `<section class="hero"><h1>웹하드 고르는 법</h1><p class="lead">가입 포인트는 금방 쓰고 끝나지만, 결제한 뒤 불편한 앱은 계속 씁니다. 결제 전에 스토어에서 직접 확인할 수 있는 네 가지를 정리했습니다.</p></section>
<section><h2>1. 평점은 평가 수와 같이 본다</h2><p>평가가 수십 건뿐인 ★4.9는 몇 사람의 의견일 수 있습니다. 현재 평가 500건 이상인 곳은 ${list.filter((v) => v.p.cnt >= 500).length}곳이고, 이 가운데 평균이 가장 높은 곳은 ${esc(byRating.name)}(★${byRating.p.raw.toFixed(2)})입니다. <a href="/rating/">평점 높은 웹하드 보기</a></p></section>
<section><h2>2. 설치 수는 규모, 평점은 만족도</h2><p>설치 수가 많으면 자료가 많고 서버가 안정적일 가능성이 큽니다. 다만 설치 수가 많다고 만족도가 높지는 않으니 평점과 함께 보세요. 구글 플레이 설치 수는 ‘50만+’처럼 구간으로만 공개됩니다. <a href="/android/">안드로이드 웹하드 앱 비교 보기</a></p></section>
<section><h2>3. 앱 업데이트 날짜를 확인한다</h2><p>1년 넘게 업데이트가 없는 앱은 새 안드로이드·iOS에서 재생이나 다운로드 오류가 생기기 쉽습니다. ${stale.length ? `현재는 ${stale.map((v) => esc(v.name)).join(', ')}${josa(stale.at(-1).name, '이', '가')} 해당합니다.` : '이번 달에는 해당하는 곳이 없습니다.'}</p></section>
<section><h2>4. 아이폰이라면 앱 유무부터</h2><p>안드로이드 앱은 대부분 있지만 아이폰 앱은 ${both.length}곳만 확인됩니다. 아이폰에서는 앱이 없으면 사파리로 모바일 웹을 열어 재생합니다. 화면을 끄면 받기가 끊길 수 있으니 큰 파일은 PC로 받으세요. <a href="/iphone/">아이폰에서 쓸 수 있는 웹하드 보기</a></p></section>
<section><h2>결제 전 체크</h2><ul class="facts"><li>정액제가 모바일 재생에도 적용되는지</li><li>휴대폰 결제 자동 연장과 해지 메뉴 위치</li><li>제휴(저작권 계약) 표시가 있는 콘텐츠인지</li></ul></section>`,
});

// ---------- 기준 ----------
const method = page({
  path: '/method/',
  title: '웹하드 순위 선정 기준 - 편집부가 보는 것',
  desc: '웹하드 비교노트 편집부가 순위를 정할 때 살피는 항목입니다. 이용자 평가, 이용 규모, 앱 관리 상태, 기기 지원 범위를 종합해 매주 다시 정리합니다.',
  crumbs: ['선정 기준'],
  body: `<section class="hero"><h1>선정 기준</h1><p class="lead">순위는 편집부가 여러 자료를 종합해 정합니다. 세부 배점과 가중치는 순위 조작을 막기 위해 공개하지 않습니다.</p></section>
<section><h2>편집부가 살피는 것</h2><ul class="facts">
<li><b>이용자 평가</b> — 안드로이드·아이폰 스토어에 쌓인 평점과 평가 수</li>
<li><b>이용 규모</b> — 공개된 설치 수 구간</li>
<li><b>관리 상태</b> — 앱이 꾸준히 업데이트되는지</li>
<li><b>기기 지원</b> — PC, 모바일 웹, 안드로이드, 아이폰에서 쓸 수 있는지</li>
<li><b>편집부 검토</b> — 위 자료만으로 드러나지 않는 이용 편의와 안정성</li>
</ul></section>
<section><h2>하지 않는 것</h2><p>업체가 순위를 사거나 정할 수 없습니다. 업체에 순위 산정 방식을 미리 알려 주지 않습니다.</p></section>
<section><h2>갱신</h2><p>매주 월요일 스토어 자료를 새로 받아 순위를 다시 정리합니다. 마지막 갱신 ${md(ref)}.</p></section>`,
});

const legal = page({
  path: '/legal/',
  title: '면책 조항 및 저작권 안내 | 웹하드 비교노트',
  desc: '웹하드 비교노트의 면책 조항과 저작권·사이트 복제 금지 안내입니다. 순위·정보의 성격, 외부 사이트 이용 책임, 무단 복제와 크롤링 금지를 안내합니다.',
  crumbs: ['면책 조항·저작권'],
  body: `<section class="hero"><h1>면책 조항 및 저작권 안내</h1><p class="lead">이 사이트를 이용하면 아래 내용에 동의한 것으로 봅니다.</p></section>
<section id="disclaimer"><h2>면책 조항</h2><ol class="facts">
<li>이 사이트의 순위와 평가는 편집부의 주관적인 의견이며, 특정 서비스의 품질이나 안전을 보증하지 않습니다.</li>
<li>평점·설치 수 등 수치는 각 앱 마켓의 공개 정보를 수집 시점 기준으로 옮긴 것으로, 실제와 다르거나 바뀌었을 수 있습니다.</li>
<li>이 사이트는 파일이나 콘텐츠를 저장·배포하지 않으며, 결제나 회원 가입을 대행하지 않습니다.</li>
<li>바로가기로 이동한 외부 사이트의 이용, 결제, 환불, 개인정보 처리, 콘텐츠의 적법성에 대한 책임은 해당 사이트와 이용자에게 있습니다.</li>
<li>일부 바로가기에는 제휴 링크가 포함될 수 있으며, 이용자가 가입하면 사이트가 수수료를 받을 수 있습니다.</li>
<li>이 사이트의 정보를 이용해 생긴 직·간접적인 손해에 대해 운영자는 법이 허용하는 범위에서 책임지지 않습니다.</li>
<li>저작권이 있는 자료는 권리자와 제휴된 콘텐츠만 이용해야 하며, 불법 자료의 이용 책임은 이용자에게 있습니다.</li>
</ol></section>
<section id="copyright"><h2>저작권 및 사이트 복제 금지</h2><ol class="facts">
<li>이 사이트의 글, 순위 구성, 편집 의견, 표, 디자인, 화면 구성, 소스 코드와 데이터의 저작권은 웹하드 비교노트에 있습니다.</li>
<li>사전 서면 동의 없이 사이트 전체 또는 일부를 복제, 전재, 배포, 개작하거나 같은 형태의 사이트를 만드는 데 이용할 수 없습니다.</li>
<li>자동화 프로그램(크롤러, 스크래퍼 등)으로 내용을 수집하거나, 수집한 내용을 다른 사이트·서비스·AI 학습에 쓰는 것을 금지합니다. 검색 엔진의 일반적인 색인은 예외입니다.</li>
<li>출처를 밝히고 링크를 거는 짧은 인용은 허용합니다.</li>
<li>이를 어기면 저작권법 등 관련 법령에 따라 민·형사상 책임을 물을 수 있습니다.</li>
<li>각 업체의 이름과 로고는 해당 업체에 권리가 있으며, 서비스를 알아보기 쉽게 표시하는 용도로만 씁니다.</li>
</ol></section>`,
});

// ---------- 상황별 페이지 ----------
const ver = (x) => x.split('.').map(Number).reduce((t, k, i) => t + k / 100 ** i, 0);
const itemList = (name, arr) => ({ '@context': 'https://schema.org', '@type': 'ItemList', name, dateModified: ref,
  itemListElement: arr.map((v, i) => ({ '@type': 'ListItem', position: i + 1, name: v.name, url: `${BASE}/review/${v.id}/` })) });
const vlink = (v) => `<a href="/review/${v.id}/">${esc(v.name)}</a>`;

// 아이폰
const iosApps = list.filter((v) => v.ios);
const noIos = list.filter((v) => !v.ios);
const iosRated = iosApps.filter((v) => v.ios.ratingCount >= 20);
const iosBest = [...iosRated].sort((a, b) => b.ios.rating - a.ios.rating)[0];
const iosMost = [...iosApps].sort((a, b) => b.ios.ratingCount - a.ios.ratingCount)[0];
const iosOld = [...iosApps].sort((a, b) => ver(a.ios.minOs) - ver(b.ios.minOs))[0];
const iosNew = [...iosApps].sort((a, b) => ver(b.ios.minOs) - ver(a.ios.minOs))[0];
const ipad = iosApps.filter((v) => v.ios.ipad);
const iosTitle = `아이폰 웹하드 앱 정리 - 앱스토어에 있는 웹하드 ${iosApps.length}곳 (${M}월)`;
const iphone = page({
  path: '/iphone/',
  title: iosTitle,
  desc: `아이폰에서 쓸 수 있는 웹하드를 정리했습니다. 편집부 순위 ${list.length}곳 중 앱스토어 앱이 있는 곳은 ${iosApps.length}곳이며, 평점·평가 수·최소 iOS 버전·아이패드 지원을 비교합니다.`,
  crumbs: ['아이폰 웹하드'],
  ld: [itemList(iosTitle, iosApps)],
  body: `<section class="hero"><h1>아이폰에서 쓸 수 있는 웹하드</h1><p class="lead">편집부 순위 ${list.length}곳 가운데 앱스토어에 앱이 있는 곳은 ${iosApps.length}곳입니다. 나머지 ${noIos.length}곳은 사파리 같은 브라우저로 접속해 이용합니다.</p></section>
<section><h2>한눈에 보기</h2><ul class="facts">
${iosBest ? `<li>앱스토어 평가 20건 이상인 곳 중 평점이 가장 높은 곳은 ${vlink(iosBest)}(★${iosBest.ios.rating.toFixed(2)}, 평가 ${n(iosBest.ios.ratingCount)}건)입니다.</li>` : ''}
<li>앱스토어 평가가 가장 많이 쌓인 곳은 ${vlink(iosMost)}(${n(iosMost.ios.ratingCount)}건)입니다.</li>
<li>오래된 아이폰이라면 최소 iOS 버전을 먼저 보세요. ${vlink(iosOld)}${josa(iosOld.name, '은', '는')} iOS ${esc(iosOld.ios.minOs)}부터, ${vlink(iosNew)}${josa(iosNew.name, '은', '는')} iOS ${esc(iosNew.ios.minOs)}부터 설치됩니다.</li>
<li>아이패드에서도 앱을 쓸 수 있는 곳은 ${ipad.length}곳입니다${ipad.length ? `(${ipad.map((v) => esc(v.name)).join(', ')})` : ''}.</li>
</ul></section>
<section><h2>앱스토어 앱이 있는 웹하드</h2><div class="stores">
${iosApps.map((v) => `<div class="st"><h3>${vlink(v)} <span class="rk">${v.rank}위</span></h3><dl>
<div><dt>앱스토어 평점</dt><dd>★ ${v.ios.rating?.toFixed(2) ?? '-'}</dd></div>
<div><dt>평가 수</dt><dd>${n(v.ios.ratingCount)}</dd></div>
<div><dt>최소 iOS</dt><dd>${esc(v.ios.minOs)}</dd></div>
<div><dt>아이패드</dt><dd>${v.ios.ipad ? '지원' : '-'}</dd></div>
<div><dt>최근 업데이트</dt><dd>${v.ios.updated ? days(v.ios.updated) + '일 전' : '-'}</dd></div>
</dl></div>`).join('\n')}
</div><p class="note">${md(ref)} 앱스토어 한국 기준.</p></section>
<section><h2>아이폰 앱이 없는 웹하드</h2><p>아래 ${noIos.length}곳은 아이폰 앱이 확인되지 않았습니다. 브라우저로 접속해 결제·재생합니다.</p>
<ul class="mini">${noIos.map((v) => `<li><a href="/review/${v.id}/">${esc(v.name)} <span>${v.mobileUrl ? '모바일 웹 있음' : '모바일 웹 미확인'}</span></a></li>`).join('')}</ul></section>
<section><h2>아이폰에서 쓸 때 알아 둘 것</h2><ul class="facts">
<li>앱을 닫거나 화면을 끄면 내려받기가 멈출 수 있습니다. 큰 파일은 PC에서 받는 편이 안정적입니다.</li>
<li>앱 안에서 결제할 때와 웹에서 결제할 때 상품 구성이나 가격이 다를 수 있으니 결제 전에 비교하세요.</li>
<li>앱 평점이 안드로이드보다 크게 낮은 곳은 모바일 웹이 더 편할 수 있습니다. <a href="/#h-gap">두 스토어 평점 차이 보기</a></li>
</ul></section>`,
});

// 평점
const rated = list.filter((v) => v.p.cnt > 0).sort((a, b) => b.p.raw - a.p.raw);
const solid = rated.filter((v) => v.p.cnt >= 500);
const thin = rated.filter((v) => v.p.cnt < 500);
const ratingTitle = `평점 높은 웹하드 - 두 스토어 앱 평점·평가 수 비교 (${M}월)`;
const rtable = (arr) => `<div class="tbl"><table>
<thead><tr><th scope="col">웹하드</th><th scope="col"><span class="wide">평균 </span>평점</th><th scope="col">평가 수</th><th scope="col"><span class="wide">안드로이드</span><span class="nar">안드</span></th><th scope="col">아이폰</th></tr></thead>
<tbody>${arr.map((v) => `<tr><th scope="row"><a href="/review/${v.id}/">${esc(v.name)}</a></th><td>${v.p.raw.toFixed(2)}</td><td>${n(v.p.cnt)}</td><td>${v.play?.rating ? v.play.rating.toFixed(2) : '-'}</td><td>${v.ios?.rating ? v.ios.rating.toFixed(2) : '-'}</td></tr>`).join('')}</tbody>
</table></div>`;
const rating = page({
  path: '/rating/',
  title: ratingTitle,
  desc: `안드로이드·아이폰 앱 평점이 높은 웹하드를 평가 수와 함께 정리했습니다. 평가 500건 이상인 곳 중에서는 ${solid[0]?.name || '-'}의 평균이 가장 높습니다.`,
  crumbs: ['평점 높은 웹하드'],
  ld: [itemList(ratingTitle, rated)],
  body: `<section class="hero"><h1>앱 평점 높은 웹하드</h1><p class="lead">두 스토어 평점을 평가 수로 가중해 평균을 냈습니다. 평가가 적으면 몇 사람의 의견에 크게 흔들리므로 평가 500건을 기준으로 나눠 봅니다.</p></section>
<section><h2>평가 500건 이상</h2><p>${solid.length ? `평가가 충분히 쌓인 ${solid.length}곳입니다. ${vlink(solid[0])}${josa(solid[0].name, '이', '가')} ★${solid[0].p.raw.toFixed(2)}로 가장 높고, ${vlink(solid.at(-1))}${josa(solid.at(-1).name, '이', '가')} ★${solid.at(-1).p.raw.toFixed(2)}로 가장 낮습니다.` : '해당하는 곳이 없습니다.'}</p>
${solid.length ? rtable(solid) : ''}</section>
<section><h2>평가 500건 미만</h2><p>${thin.length ? `평점은 참고만 하세요. 평가가 더 쌓이면 평균이 크게 바뀔 수 있습니다.` : '해당하는 곳이 없습니다.'}</p>
${thin.length ? rtable(thin) : ''}</section>
<section><h2>평점을 볼 때</h2><ul class="facts">
<li>평균 평점은 안드로이드와 아이폰 평점을 각 스토어 평가 수만큼 반영해 계산했습니다.</li>
<li>평점은 앱 사용 경험에 대한 평가입니다. 자료 양이나 요금은 따로 확인하세요.</li>
<li>평점과 순위는 다릅니다. 편집부 순위는 평점 외에 이용 규모와 관리 상태도 함께 봅니다. <a href="/">웹하드 순위 보기</a></li>
</ul><p class="note">${md(ref)} 구글 플레이·앱스토어 한국 기준.</p></section>`,
});

// 안드로이드
const andApps = list.filter((v) => v.play).sort((a, b) => (b.play.installs || 0) - (a.play.installs || 0) || (b.play.ratingCount || 0) - (a.play.ratingCount || 0));
const noAnd = list.filter((v) => !v.play);
const buckets = [...new Set(andApps.map((v) => v.play.installs))].sort((a, b) => b - a);
const andFresh = [...andApps].filter((v) => v.play.updated).sort((a, b) => days(a.play.updated) - days(b.play.updated))[0];
const andStale = andApps.filter((v) => v.play.updated && days(v.play.updated) > 365);
const andTitle = `안드로이드 웹하드 앱 비교 - 설치 수·평점·업데이트 (${M}월)`;
const android = page({
  path: '/android/',
  title: andTitle,
  desc: `구글 플레이에 있는 웹하드 앱 ${andApps.length}곳을 설치 수, 평점, 최근 업데이트로 비교했습니다. 설치 수가 가장 많은 구간은 ${inst(buckets[0])}입니다.`,
  crumbs: ['안드로이드 웹하드'],
  ld: [itemList(andTitle, andApps)],
  body: `<section class="hero"><h1>안드로이드 웹하드 앱 비교</h1><p class="lead">편집부 순위 ${list.length}곳 가운데 구글 플레이 앱이 있는 ${andApps.length}곳을 설치 수가 많은 순서로 정리했습니다.</p></section>
<section><h2>한눈에 보기</h2><ul class="facts">
${buckets.map((b) => { const g = andApps.filter((v) => v.play.installs === b); return `<li>설치 ${inst(b)} 구간: ${g.map(vlink).join(', ')}</li>`; }).join('\n')}
${andFresh ? `<li>가장 최근에 앱을 업데이트한 곳은 ${vlink(andFresh)}(${days(andFresh.play.updated)}일 전)입니다.</li>` : ''}
${andStale.length ? `<li>${andStale.map(vlink).join(', ')}${josa(andStale.at(-1).name, '은', '는')} 1년 넘게 앱 업데이트가 없습니다. 최신 안드로이드에서 오류가 없는지 먼저 확인하세요.</li>` : ''}
</ul></section>
<section><h2>구글 플레이 웹하드 앱</h2><div class="tbl"><table>
<thead><tr><th scope="col">웹하드</th><th scope="col">설치</th><th scope="col">평점</th><th scope="col">평가 수</th><th scope="col"><span class="wide">최근 </span>업데이트</th></tr></thead>
<tbody>${andApps.map((v) => `<tr><th scope="row"><a href="/review/${v.id}/">${esc(v.name)}</a></th><td>${inst(v.play.installs)}</td><td>${v.play.rating?.toFixed(2) ?? '-'}</td><td>${n(v.play.ratingCount || 0)}</td><td>${v.play.updated ? days(v.play.updated) + '일 전' : '-'}</td></tr>`).join('')}</tbody>
</table></div><p class="note">${md(ref)} 구글 플레이 한국 기준. 설치 수는 구글이 공개하는 구간 값입니다.</p></section>
${noAnd.length ? `<section><h2>안드로이드 앱이 없는 웹하드</h2><ul class="mini">${noAnd.map((v) => `<li><a href="/review/${v.id}/">${esc(v.name)} <span>${v.mobileUrl ? '모바일 웹 있음' : '모바일 웹 미확인'}</span></a></li>`).join('')}</ul></section>` : ''}
<section><h2>안드로이드에서 고를 때</h2><ul class="facts">
<li>설치 수는 이용 규모를, 평점은 만족도를 보여 줍니다. 둘을 함께 보세요. <a href="/rating/">평점 높은 웹하드 보기</a></li>
<li>구글 플레이 밖에서 받은 설치 파일(APK)은 보안 위험이 있으니 스토어 앱을 쓰세요.</li>
</ul></section>`,
});

// ---------- 바로가기(이동 페이지) ----------
const goPage = (v) => {
  const dest = v.go || v.url;
  return `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><meta name="robots" content="noindex,nofollow">
<meta name="referrer" content="no-referrer-when-downgrade"><meta http-equiv="refresh" content="0;url=${esc(dest)}">
<title>${esc(v.name)}로 이동</title></head><body><p><a href="${esc(dest)}" rel="nofollow sponsored">${esc(v.name)}로 이동</a></p></body></html>\n`;
};

// ---------- 출력 ----------
await rm(OUT, { recursive: true, force: true });
const files = { 'index.html': home, 'iphone/index.html': iphone, 'rating/index.html': rating, 'android/index.html': android, 'guide/index.html': guide, 'method/index.html': method, 'legal/index.html': legal };
for (const v of list) files[`review/${v.id}/index.html`] = review(v);
const sitemap = Object.keys(files);
for (const v of list) files[`visit/${v.id}/index.html`] = goPage(v);
files['404.html'] = page({ path: '/404.html', title: '페이지를 찾을 수 없습니다', desc: '요청한 페이지가 없습니다.', noindex: true, body: '<section class="nf"><h1>페이지를 찾을 수 없습니다</h1><p>주소가 바뀌었거나 없는 페이지입니다.</p><p><a href="/">웹하드 순위로 가기 ›</a></p></section>' });
for (const [f, html] of Object.entries(files)) {
  for (const b of BANNED) if (html.includes(b)) throw new Error(`${f}: 제외 업체 노출 (${b})`);
  const out = `${OUT}/${f}`;
  await mkdir(out.slice(0, out.lastIndexOf('/')), { recursive: true });
  await writeFile(out, html.replaceAll('href="/', `href="${ROOT}/`).replaceAll('src="/', `src="${ROOT}/`));
}
await cp('src', OUT, { recursive: true });
// 글꼴 줄이기: 모든 페이지와 CSS에 쓰인 글자만 남긴다. 도구가 없으면 원본을 그대로 둔다.
{
  const chars = new Set(Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)));
  for (const t of [...Object.values(files), await readFile('src/site.css', 'utf8')]) for (const c of t) chars.add(c);
  const tmp = mkdtempSync(`${tmpdir()}/chars-`);
  writeFileSync(`${tmp}/chars.txt`, [...chars].join(''));
  try {
    execFileSync('python3', ['scripts/subset_fonts.py', `${tmp}/chars.txt`, 'src/font', `${OUT}/font`], { stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    console.warn('글꼴 줄이기 건너뜀(원본 사용):', String(e.stderr || e.message).split('\n').filter(Boolean).at(-1));
  }
}
await writeFile(`${OUT}/sitemap.xml`, `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemap.map((f) => `<url><loc>${BASE}/${f.replace(/index\.html$/, '')}</loc><lastmod>${ref}</lastmod></url>`).join('\n')}\n</urlset>\n`);
await writeFile(`${OUT}/robots.txt`, `${['GPTBot', 'CCBot', 'ClaudeBot', 'Google-Extended', 'Bytespider', 'PerplexityBot'].map((b) => `User-agent: ${b}\nDisallow: /\n`).join('\n')}\nUser-agent: *\nDisallow: ${ROOT}/visit/\nSitemap: ${BASE}/sitemap.xml\n`);
await writeFile(`${OUT}/.nojekyll`, '');
console.log(`페이지 ${Object.keys(files).length}개 → ${OUT}/ (${BASE})`);
