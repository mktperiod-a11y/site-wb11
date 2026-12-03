// 정적 사이트 생성: node scripts/build.mjs [--base-url https://example.com/path]
import { readFile, writeFile, mkdir, rm, cp } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { score, scoreParts, EXCLUDED } from './lib/score.mjs';

const arg = process.argv.indexOf('--base-url');
const BASE = (arg > -1 ? process.argv[arg + 1] : process.env.BASE_URL || 'https://example.invalid').replace(/\/$/, '');
const OUT = '_site';
const ROOT = new URL(BASE).pathname.replace(/\/$/, '');
const read = async (f) => JSON.parse(await readFile(f, 'utf8'));
const vendors = (await read('data/vendors.json')).filter((v) => !EXCLUDED.includes(v.id));
const store = await read('data/appstore.json');
const versions = await read('data/versions.json');
const ref = store.collectedAt;
const [Y, M] = ref.split('-').map(Number);

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const daysSince = (d) => Math.round((Date.parse(ref) - Date.parse(d)) / 864e5);
const dot = (d) => d.replaceAll('-', '.');
const n = (x) => x.toLocaleString('ko-KR');

const ranked = vendors
  .filter((v) => store.apps[v.id])
  .map((v) => ({ ...v, app: store.apps[v.id], s: score(store.apps[v.id], ref) }))
  .sort((a, b) => b.s - a.s || b.app.ratingCount - a.app.ratingCount)
  .map((v, i) => ({ ...v, rank: i + 1 }));
const webOnly = vendors.filter((v) => !store.apps[v.id]);

const freshText = (d) => (d <= 60 ? '최근 두 달 안에 업데이트' : d <= 180 ? '반년 안에 업데이트' : d <= 365 ? '1년 안에 업데이트' : '1년 넘게 업데이트 없음');
const icon = (v, size = 48) => !existsSync(`src/icon/${v.id}.webp`) ? `<span class="ic ph" aria-hidden="true">${v.name[0]}</span>` : `<img class="ic" src="/icon/${v.id}.webp" width="${size}" height="${size}" alt="" loading="lazy">`;

function page({ path, title, desc, body, crumbs = [], ld = [] }) {
  const url = BASE + path;
  const nav = [['/', '아이폰 순위'], ['/safari/', '사파리로 쓰기'], ['/updates/', '업데이트 기록'], ['/method/', '산정 방법']];
  const bc = crumbs.length
    ? `<nav class="bc" aria-label="위치"><a href="/">홈</a>${crumbs.map(([h, t]) => ` › ${h ? `<a href="${h}">${esc(t)}</a>` : esc(t)}`).join('')}</nav>`
    : '';
  const json = ld.map((o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`).join('\n');
  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; img-src 'self'; style-src 'self'; script-src 'none'; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="strict-origin-when-cross-origin">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${url}">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${url}">
<meta name="theme-color" content="#f4f6f5">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/site.css">
${json}
</head>
<body>
<header class="top"><div class="wrap">
<a class="brand" href="/"><span class="mark" aria-hidden="true"></span>아이폰 웹하드 노트</a>
<nav class="menu" aria-label="주 메뉴">${nav.map(([h, t]) => `<a href="${h}"${h === path ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav>
</div></header>
<main class="wrap">
${bc}
${body}
</main>
<footer class="foot"><div class="wrap">
<p>앱 정보 출처: Apple App Store 공개 조회(한국 스토어), 수집 ${dot(ref)}. 평점과 버전은 스토어 표시값이며, 이 사이트는 각 웹하드와 별개로 운영됩니다.</p>
<p>저작권이 있는 자료는 권리자가 허락한 제휴 콘텐츠만 이용하세요.</p>
</div></footer>
</body>
</html>
`;
}

// ---------- 홈 ----------
function rowCard(v) {
  const a = v.app, d = daysSince(a.updated);
  const top = v.rank <= 3 ? ' top' : '';
  return `<li class="card${top}">
<a class="cover" href="/app/${v.id}/" aria-label="${esc(v.name)} 아이폰 앱 자세히"></a>
<span class="rk">${v.rank}</span>${icon(v)}
<div class="who"><strong>${esc(v.name)}</strong>
<span class="meta">★ ${a.rating.toFixed(1)} · 평가 ${n(a.ratingCount)}개 · v${esc(a.version)}</span>
<span class="meta ${d > 365 ? 'warn' : ''}">${freshText(d)} (${dot(a.updated)})</span></div>
<div class="sc"><b>${v.s}</b><span>점</span></div>
<a class="go" href="${esc(v.mobileUrl || v.url)}" rel="nofollow noopener" target="_blank">모바일 사이트</a>
</li>`;
}

const best = ranked[0];
const stale = ranked.filter((v) => daysSince(v.app.updated) > 365);
const mostRated = [...ranked].sort((a, b) => b.app.ratingCount - a.app.ratingCount)[0];
const newest = [...ranked].sort((a, b) => b.app.updated.localeCompare(a.app.updated))[0];
const homeTitle = `아이폰 웹하드 순위 ${Y}년 ${M}월 | 앱스토어 앱 ${ranked.length}곳 비교`;
const homeFaq = [
  ['아이폰에서 쓸 수 있는 웹하드 앱은 몇 개인가요?',
    `${dot(ref)} 한국 앱스토어 기준으로 확인된 웹하드 앱은 ${ranked.length}곳입니다. 나머지 ${webOnly.length}곳은 앱스토어 앱이 확인되지 않아 사파리 모바일 사이트로 이용합니다.`],
  ['앱이 없으면 아이폰에서 못 쓰나요?',
    '아닙니다. 대부분 모바일 웹에서 검색·결제·스트리밍 재생을 지원합니다. 다만 파일 저장은 앱보다 제한적일 수 있어 사파리로 쓰기 안내에 차이를 정리했습니다.'],
  ['점수는 어떻게 매기나요?',
    '앱스토어 평점(평가 수로 보정), 마지막 업데이트 시점, 지원하는 최소 iOS 버전 세 가지만 씁니다. 가입 혜택이나 제휴 여부는 점수에 넣지 않습니다.'],
  ['평점이 높은데 순위가 낮은 앱이 있어요.',
    '평가가 몇 개뿐이면 평점을 전체 평균 쪽으로 당겨 계산합니다. 평가 2개로 받은 5.0점이 평가 수천 개의 4.2점보다 믿을 만하다고 보기 어렵기 때문입니다.'],
];
const home = page({
  path: '/',
  title: homeTitle,
  desc: `아이폰 앱스토어에 있는 웹하드 앱 ${ranked.length}곳을 평점·업데이트 시점·지원 iOS로 비교했습니다. 앱이 없는 곳은 사파리 이용 방법을 따로 정리했습니다. ${dot(ref)} 기준.`,
  ld: [{ '@context': 'https://schema.org', '@type': 'ItemList', name: homeTitle, dateModified: ref,
    itemListElement: ranked.map((v) => ({ '@type': 'ListItem', position: v.rank, name: v.name, url: `${BASE}/app/${v.id}/` })) },
  { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: homeFaq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) }],
  body: `<section class="hero">
<p class="chip">${dot(ref)} 앱스토어 확인</p>
<h1>아이폰 웹하드 순위 ${Y}년 ${M}월</h1>
<p class="lead">안드로이드에서 잘 되는 웹하드가 아이폰에서도 잘 되지는 않습니다. 한국 앱스토어에 실제로 올라와 있는 웹하드 앱 ${ranked.length}곳만 골라 평점, 업데이트, iOS 지원 범위로 줄을 세웠습니다.</p>
</section>
<section aria-labelledby="h-rank">
<h2 id="h-rank" class="sr">아이폰 앱 순위</h2>
<ol class="list">${ranked.map(rowCard).join('\n')}</ol>
<p class="note">점수 100점 = 보정 평점 50 + 업데이트 30 + iOS 지원 20. <a href="/method/">계산 방법 보기</a></p>
</section>
<section class="facts" aria-labelledby="h-facts">
<h2 id="h-facts">이번 달 눈여겨볼 점</h2>
<ul>
<li><b>${esc(best.name)}</b>이(가) ${best.s}점으로 1위입니다. ${freshText(daysSince(best.app.updated))}됐고 평가 ${n(best.app.ratingCount)}개에서 ★${best.app.rating.toFixed(1)}을 받았습니다.</li>
<li>평가가 가장 많이 쌓인 앱은 <b>${esc(mostRated.name)}</b>(${n(mostRated.app.ratingCount)}개)입니다.</li>
<li>가장 최근에 업데이트된 앱은 <b>${esc(newest.name)}</b>(${dot(newest.app.updated)}, v${esc(newest.app.version)})입니다.</li>
${stale.length ? `<li>${stale.map((v) => `<b>${esc(v.name)}</b>`).join(', ')}은(는) 1년 넘게 앱 업데이트가 없습니다. 최신 iOS에서 문제가 생기면 모바일 사이트를 함께 써 보세요.</li>` : ''}
<li>${webOnly.length}곳은 앱스토어 앱이 확인되지 않았습니다. <a href="/safari/">사파리로 쓰는 방법</a>을 참고하세요.</li>
</ul>
</section>
<section aria-labelledby="h-tbl">
<h2 id="h-tbl">한눈에 보는 앱 정보</h2>
<div class="tbl"><table>
<thead><tr><th scope="col">웹하드</th><th scope="col">버전</th><th scope="col">최소 iOS</th><th scope="col">용량</th><th scope="col">아이패드</th><th scope="col">연령</th></tr></thead>
<tbody>${ranked.map((v) => `<tr><th scope="row"><a href="/app/${v.id}/">${esc(v.name)}</a></th><td>${esc(v.app.version)}</td><td>${esc(v.app.minOs)}</td><td>${v.app.sizeMB}MB</td><td>${v.app.ipad ? '지원' : '-'}</td><td>${esc(v.app.age)}</td></tr>`).join('')}</tbody>
</table></div>
</section>
<section aria-labelledby="h-faq">
<h2 id="h-faq">자주 묻는 질문</h2>
<dl class="faq">${homeFaq.map(([q, a]) => `<dt>${esc(q)}</dt><dd>${esc(a)}</dd>`).join('')}</dl>
</section>`,
});

// ---------- 상세 ----------
function detail(v) {
  const a = v.app, p = scoreParts(a, ref), d = daysSince(a.updated);
  const log = (versions[v.id] || []).slice().reverse();
  const years = ((Date.parse(ref) - Date.parse(a.released)) / 31557600000).toFixed(1);
  const t = `${v.name} 아이폰 앱 정보 - 평점·최신 버전·지원 iOS (${Y}.${M})`;
  const tips = [];
  if (Number(a.minOs) >= 17) tips.push(`iOS ${a.minOs} 이상에서만 설치됩니다. 오래된 아이폰(iOS ${Math.floor(Number(a.minOs)) - 1} 이하)은 모바일 사이트를 이용하세요.`);
  else tips.push(`iOS ${a.minOs} 이상이면 설치할 수 있어 몇 해 전 아이폰에서도 쓸 수 있습니다.`);
  if (d > 365) tips.push(`마지막 업데이트가 ${dot(a.updated)}로 1년이 넘었습니다. 새 iOS로 올린 뒤 실행이 안 되면 앱을 지우고 모바일 사이트로 접속해 보세요.`);
  else tips.push(`${dot(a.updated)}에 v${a.version}으로 업데이트됐습니다(${d}일 전).`);
  if (a.ratingCount < 30) tips.push(`평가가 ${a.ratingCount}개뿐이라 평점 ${a.rating.toFixed(1)}은 참고만 하세요.`);
  if (a.sizeMB >= 60) tips.push(`설치 용량이 ${a.sizeMB}MB로 큰 편입니다. 저장 공간이 빠듯하면 확인하세요.`);
  if (a.ipad) tips.push('아이패드에서도 설치할 수 있습니다.');
  const others = ranked.filter((x) => x.id !== v.id).slice(0, 3);
  return page({
    path: `/app/${v.id}/`,
    title: t,
    desc: `${v.name} 아이폰 앱은 앱스토어 ★${a.rating.toFixed(1)}(평가 ${n(a.ratingCount)}개), v${a.version}, iOS ${a.minOs} 이상입니다. 업데이트 기록과 설치 전 확인할 점을 정리했습니다.`,
    crumbs: [[null, v.name]],
    ld: [{ '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: a.trackName, operatingSystem: `iOS ${a.minOs}+`,
      applicationCategory: 'UtilitiesApplication', softwareVersion: a.version, dateModified: a.updated,
      aggregateRating: a.ratingCount ? { '@type': 'AggregateRating', ratingValue: a.rating, ratingCount: a.ratingCount } : undefined }],
    body: `<section class="hero detail">
${icon(v, 72)}
<div><p class="chip">아이폰 순위 ${v.rank}위 · ${v.s}점</p>
<h1>${esc(v.name)} 아이폰 앱</h1>
<p class="lead">앱스토어 이름 “${esc(a.trackName)}”, 개발사 ${esc(a.seller)}. 앱스토어에 올라온 지 ${years}년 됐습니다.</p>
<p class="acts"><a class="btn" href="${esc(v.mobileUrl || v.url)}" rel="nofollow noopener" target="_blank">${esc(v.name)} 모바일 사이트</a></p></div>
</section>
<section aria-labelledby="h-sum"><h2 id="h-sum">앱스토어 표시 정보</h2>
<dl class="grid">
<div><dt>평점</dt><dd>★ ${a.rating.toFixed(2)}</dd></div>
<div><dt>평가 수</dt><dd>${n(a.ratingCount)}개</dd></div>
<div><dt>현재 버전</dt><dd>${esc(a.version)}</dd></div>
<div><dt>최근 업데이트</dt><dd>${dot(a.updated)}</dd></div>
<div><dt>최소 iOS</dt><dd>${esc(a.minOs)}</dd></div>
<div><dt>설치 용량</dt><dd>${a.sizeMB}MB</dd></div>
<div><dt>아이패드</dt><dd>${a.ipad ? '지원' : '미지원'}</dd></div>
<div><dt>연령 등급</dt><dd>${esc(a.age)}</dd></div>
</dl></section>
<section aria-labelledby="h-tip"><h2 id="h-tip">설치 전에 볼 것</h2><ul class="tips">${tips.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></section>
<section aria-labelledby="h-pt"><h2 id="h-pt">점수 내역</h2>
<ul class="bars">
<li><span>보정 평점</span><i class="b"><s class="w${Math.round((p.rating / 50) * 20) * 5}"></s></i><b>${p.rating}/50</b></li>
<li><span>업데이트</span><i class="b"><s class="w${Math.round((p.fresh / 30) * 20) * 5}"></s></i><b>${p.fresh}/30</b></li>
<li><span>iOS 지원</span><i class="b"><s class="w${Math.round((p.os / 20) * 20) * 5}"></s></i><b>${p.os}/20</b></li>
</ul></section>
<section aria-labelledby="h-log"><h2 id="h-log">버전 기록</h2>
<ul class="log">${log.map((x) => `<li><b>v${esc(x.version)}</b> ${dot(x.date)} 출시 <span>(${dot(x.seenAt)} 확인)</span></li>`).join('')}</ul>
<p class="note">이 사이트가 수집을 시작한 뒤 확인한 버전만 쌓입니다.</p></section>
<section aria-labelledby="h-oth"><h2 id="h-oth">다른 아이폰 웹하드 앱</h2>
<ul class="mini">${others.map((o) => `<li><a href="/app/${o.id}/">${icon(o, 32)}${esc(o.name)} <span>${o.rank}위 · ${o.s}점</span></a></li>`).join('')}</ul></section>`,
  });
}

// ---------- 사파리 ----------
const safari = page({
  path: '/safari/',
  title: `앱 없는 웹하드, 아이폰 사파리로 쓰는 법 (${webOnly.length}곳 정리)`,
  desc: `앱스토어 앱이 확인되지 않은 웹하드 ${webOnly.length}곳을 아이폰 사파리에서 쓰는 방법입니다. 홈 화면 추가, 재생과 저장의 차이, 결제 전 확인할 점을 정리했습니다.`,
  crumbs: [[null, '사파리로 쓰기']],
  body: `<section class="hero"><h1>앱 없는 웹하드, 사파리로 쓰기</h1>
<p class="lead">아래 ${webOnly.length}곳은 ${dot(ref)} 기준 한국 앱스토어에서 앱을 확인하지 못했습니다. 그렇다고 아이폰에서 못 쓰는 것은 아닙니다. 모바일 사이트에서 대부분의 기능을 쓸 수 있습니다.</p></section>
<section aria-labelledby="h-wl"><h2 id="h-wl">앱스토어 앱이 확인되지 않은 곳</h2>
<ul class="mini">${webOnly.map((v) => `<li><a href="${esc(v.mobileUrl || v.url)}" rel="nofollow noopener" target="_blank">${icon(v, 32)}${esc(v.name)} <span>${v.mobileUrl ? '모바일 사이트' : '공식 사이트'}</span></a></li>`).join('')}</ul>
<p class="note">앱이 새로 올라오면 다음 확인 때 순위에 들어갑니다.</p></section>
<section aria-labelledby="h-how"><h2 id="h-how">앱처럼 쓰는 세 단계</h2>
<ol class="steps">
<li><b>사파리로 모바일 사이트 열기</b> 카카오톡·인스타그램 안의 브라우저는 로그인이 자주 풀립니다. 꼭 사파리에서 여세요.</li>
<li><b>공유 버튼 → 홈 화면에 추가</b> 아이콘이 생겨 앱처럼 바로 열 수 있고, 로그인도 사파리에 남아 있습니다.</li>
<li><b>설정 › 사파리 › 팝업 차단 확인</b> 재생 창이나 결제 창이 안 뜨면 해당 사이트에서만 잠시 팝업을 허용하세요.</li>
</ol></section>
<section aria-labelledby="h-diff"><h2 id="h-diff">앱과 사파리, 무엇이 다른가</h2>
<div class="tbl"><table><thead><tr><th scope="col">항목</th><th scope="col">앱</th><th scope="col">사파리</th></tr></thead><tbody>
<tr><th scope="row">스트리밍 재생</th><td>앱 안 플레이어</td><td>대부분 가능</td></tr>
<tr><th scope="row">파일 저장</th><td>앱 보관함에 저장</td><td>‘파일’ 앱 다운로드 폴더로, 형식에 따라 제한</td></tr>
<tr><th scope="row">이어 받기</th><td>앱마다 다름</td><td>화면을 끄면 끊길 수 있음</td></tr>
<tr><th scope="row">결제</th><td>사이트와 같거나 앱 전용 상품</td><td>사이트 결제 수단 그대로</td></tr>
<tr><th scope="row">알림</th><td>푸시 가능</td><td>대체로 없음</td></tr>
</tbody></table></div>
<p class="note">위 내용은 일반적인 차이입니다. 업체마다 다르니 결제 전에 무료 콘텐츠로 재생을 먼저 시험해 보세요.</p></section>
<section aria-labelledby="h-pay"><h2 id="h-pay">결제 전 확인할 것</h2>
<ul class="tips">
<li>정액제 상품이 모바일 재생에도 적용되는지 상품 설명에서 확인하세요.</li>
<li>휴대폰 결제는 자동 연장되는 경우가 많습니다. 해지 메뉴 위치를 먼저 찾아 두세요.</li>
<li>제휴(저작권 계약) 표시가 있는 콘텐츠를 이용하세요.</li>
</ul></section>`,
});

// ---------- 업데이트 기록 ----------
const allLog = ranked.flatMap((v) => (versions[v.id] || []).map((x) => ({ ...x, v })))
  .sort((a, b) => b.date.localeCompare(a.date));
const updates = page({
  path: '/updates/',
  title: `아이폰 웹하드 앱 업데이트 기록 - 최근 버전과 출시일 (${Y}.${M})`,
  desc: `웹하드 아이폰 앱 ${ranked.length}곳의 최신 버전과 출시일을 날짜순으로 모았습니다. 오래 방치된 앱과 최근 손본 앱을 한 번에 확인하세요.`,
  crumbs: [[null, '업데이트 기록']],
  body: `<section class="hero"><h1>아이폰 웹하드 앱 업데이트 기록</h1>
<p class="lead">업데이트가 오래 끊긴 앱은 새 iOS에서 오류가 날 가능성이 큽니다. 앱스토어에서 확인한 버전을 날짜순으로 쌓아 둡니다.</p></section>
<section aria-labelledby="h-tl"><h2 id="h-tl" class="sr">버전 목록</h2>
<ol class="timeline">${allLog.map((x) => `<li><time datetime="${x.date}">${dot(x.date)}</time> <a href="/app/${x.v.id}/">${esc(x.v.name)}</a> v${esc(x.version)} <span class="${daysSince(x.date) > 365 ? 'warn' : ''}">${daysSince(x.date)}일 전</span></li>`).join('')}</ol></section>`,
});

// ---------- 산정 방법 ----------
const method = page({
  path: '/method/',
  title: '아이폰 웹하드 순위 산정 방법 - 평점 보정·업데이트·iOS 지원',
  desc: '아이폰 웹하드 순위는 앱스토어 공개 정보 세 가지로만 계산합니다. 평점 보정 방식, 업데이트 점수 구간, iOS 지원 점수와 갱신 주기를 공개합니다.',
  crumbs: [[null, '산정 방법']],
  body: `<section class="hero"><h1>순위 산정 방법</h1>
<p class="lead">누구나 앱스토어에서 다시 확인할 수 있는 값만 씁니다. 가입 혜택, 광고, 제휴 여부는 점수에 들어가지 않습니다.</p></section>
<section><h2>1. 보정 평점 (50점)</h2>
<p>평가 수가 적은 앱의 평점은 전체 평균 3.5점 쪽으로 당깁니다. 평가 20개를 3.5점으로 미리 넣어 두고 계산한 값(베이즈 평균)을 5점 만점에서 50점 만점으로 바꿉니다.</p>
<p class="note">예: 평가 2개 ★5.0 → 보정 3.64, 평가 5,980개 ★4.20 → 보정 4.20</p></section>
<section><h2>2. 업데이트 (30점)</h2>
<div class="tbl"><table><thead><tr><th scope="col">마지막 업데이트</th><th scope="col">점수</th></tr></thead><tbody>
<tr><td>60일 이내</td><td>30</td></tr><tr><td>180일 이내</td><td>22</td></tr><tr><td>1년 이내</td><td>12</td></tr><tr><td>1년 초과</td><td>0</td></tr></tbody></table></div></section>
<section><h2>3. iOS 지원 범위 (20점)</h2>
<p>낮은 iOS 버전부터 설치되면 오래된 아이폰 사용자도 쓸 수 있습니다. 최소 iOS 15 이하 20점, 16~17 14점, 18 이상 8점.</p></section>
<section><h2>수집과 갱신</h2>
<p>매주 월요일 한국 앱스토어 공개 조회로 정보를 다시 받습니다. 조회에 실패한 앱은 지난 값을 그대로 씁니다. 마지막 수집: ${dot(ref)}.</p></section>`,
});

// ---------- 출력 ----------
await rm(OUT, { recursive: true, force: true });
const files = { 'index.html': home, 'safari/index.html': safari, 'updates/index.html': updates, 'method/index.html': method };
for (const v of ranked) files[`app/${v.id}/index.html`] = detail(v);
files['404.html'] = page({ path: '/404.html', title: '페이지를 찾을 수 없습니다', desc: '요청한 페이지가 없습니다.', body: '<section class="hero"><h1>페이지를 찾을 수 없습니다</h1><p><a href="/">아이폰 웹하드 순위로 가기</a></p></section>' });
for (const [f, html] of Object.entries(files)) {
  const out = `${OUT}/${f}`;
  await mkdir(out.slice(0, out.lastIndexOf('/')), { recursive: true });
  for (const bad of EXCLUDED_NAMES()) if (html.includes(bad)) throw new Error(`${f}: 제외 업체 노출 (${bad})`);
  await writeFile(out, html.replaceAll('href="/', `href="${ROOT}/`).replaceAll('src="/', `src="${ROOT}/`));
}
await cp('src', OUT, { recursive: true });
const urls = Object.keys(files).filter((f) => f !== '404.html').map((f) => `${BASE}/${f.replace(/index\.html$/, '')}`);
await writeFile(`${OUT}/sitemap.xml`, `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `<url><loc>${u}</loc><lastmod>${ref}</lastmod></url>`).join('\n')}\n</urlset>\n`);
await writeFile(`${OUT}/robots.txt`, `User-agent: *\nAllow: /\nSitemap: ${BASE}/sitemap.xml\n`);
await writeFile(`${OUT}/.nojekyll`, '');
console.log(`페이지 ${Object.keys(files).length}개 생성 → ${OUT}/ (${BASE})`);

function EXCLUDED_NAMES() { return ['미투디스크', '파일캐스트', '파일이즈', '애플파일', '스마트파일', '피디팝', '꿀파일']; }
