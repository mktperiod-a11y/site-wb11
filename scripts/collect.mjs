// App Store(한국) 공개 조회 API에서 웹하드 아이폰 앱 정보를 모은다.
// 실패한 항목은 지난 값을 유지하고, 버전이 바뀌면 data/versions.json에 기록한다.
import { readFile, writeFile } from 'node:fs/promises';

const read = async (f, d) => { try { return JSON.parse(await readFile(f, 'utf8')); } catch { return d; } };
const vendors = await read('data/vendors.json', []);
const prev = await read('data/appstore.json', { apps: {} });
const versions = await read('data/versions.json', {});
const today = new Date().toISOString().slice(0, 10);
const apps = { ...prev.apps };
let ok = 0, fail = 0;

for (const v of vendors.filter((x) => x.iosAppId)) {
  try {
    const res = await fetch(`https://itunes.apple.com/lookup?id=${v.iosAppId}&country=kr`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const a = (await res.json()).results?.[0];
    if (!a) throw new Error('결과 없음');
    apps[v.id] = {
      trackName: a.trackName,
      rating: Math.round((a.averageUserRating ?? 0) * 100) / 100,
      ratingCount: a.userRatingCount ?? 0,
      version: a.version,
      updated: a.currentVersionReleaseDate?.slice(0, 10),
      released: a.releaseDate?.slice(0, 10),
      sizeMB: Math.round((Number(a.fileSizeBytes) || 0) / 1048576),
      minOs: a.minimumOsVersion,
      age: a.contentAdvisoryRating,
      seller: a.sellerName,
      ipad: (a.supportedDevices || []).some((d) => d.startsWith('iPad')),
      collectedAt: today,
    };
    const log = (versions[v.id] ||= []);
    if (!log.some((x) => x.version === a.version)) log.push({ version: a.version, date: apps[v.id].updated, seenAt: today });
    ok++;
  } catch (e) {
    fail++;
    console.warn(`${v.id}: 수집 실패, 지난 값 유지 (${e.message})`);
  }
}

const prevPlay = await read('data/play.json', { apps: {} });
const play = { ...prevPlay.apps };
for (const v of vendors.filter((x) => x.playId)) {
  try {
    const res = await fetch(`https://play.google.com/store/apps/details?id=${v.playId}&hl=ko&gl=KR`, { headers: { 'accept-language': 'ko-KR' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const h = await res.text();
    const rating = Number(h.match(/"ratingValue":"([\d.]+)"/)?.[1] ?? NaN);
    const ratingCount = Number(h.match(/"ratingCount":"(\d+)"/)?.[1] ?? 0);
    const installs = Number((h.match(/"([\d,]+)\+"/)?.[1] ?? '0').replaceAll(',', ''));
    const up = h.match(/업데이트 날짜<\/div><div[^>]*>(\d{4})\. (\d{1,2})\. (\d{1,2})\./);
    if (!installs && Number.isNaN(rating)) throw new Error('값 없음');
    play[v.id] = { rating: Number.isNaN(rating) ? null : Math.round(rating * 100) / 100, ratingCount, installs,
      updated: up ? `${up[1]}-${up[2].padStart(2, '0')}-${up[3].padStart(2, '0')}` : play[v.id]?.updated ?? null, collectedAt: today };
    ok++;
  } catch (e) { fail++; console.warn(`${v.id} play: 수집 실패, 지난 값 유지 (${e.message})`); }
}
await writeFile('data/play.json', JSON.stringify({ collectedAt: today, source: 'Google Play 공개 페이지 (KR)', apps: play }, null, 1) + '\n');
await writeFile('data/appstore.json', JSON.stringify({ collectedAt: today, source: 'App Store 조회 API (KR)', apps }, null, 1) + '\n');
await writeFile('data/versions.json', JSON.stringify(versions, null, 1) + '\n');
console.log(`수집 ${ok}곳, 실패 ${fail}곳`);
