// 순위 계산: 수집 직후 실행. 고정 순위(pinned) 다음 자리를 점수순으로 채워 상위 SHOW곳을 노출하고 나머지는 대기열로 둔다.
// 결과 data/ranking.json, 순위 변동은 data/rank-history.json에 쌓는다.
import { readFile, writeFile } from 'node:fs/promises';
import { parts, EXCLUDED } from './lib/score.mjs';

const read = async (f, d) => { try { return JSON.parse(await readFile(f, 'utf8')); } catch { return d; } };
const vendors = (await read('data/vendors.json', [])).filter((v) => !EXCLUDED.includes(v.id));
const play = (await read('data/play.json', { apps: {} })).apps;
const ios = (await read('data/appstore.json', { apps: {} })).apps;
const ref = (await read('data/play.json', {})).collectedAt || new Date().toISOString().slice(0, 10);
const ed = await read('data/editorial.json', {});
const prev = await read('data/ranking.json', null);
const hist = await read('data/rank-history.json', []);
const SHOW = ed.show ?? 12;

const scored = vendors.map((v) => ({ id: v.id, s: parts(v, play[v.id], ios[v.id], ref).total }))
  .sort((a, b) => b.s - a.s);
const pinned = (ed.pinned || []).filter((id) => scored.some((x) => x.id === id));
const rest = scored.filter((x) => !pinned.includes(x.id));
const order = [...pinned, ...rest.map((x) => x.id)];
const shown = order.slice(0, SHOW), waitlist = order.slice(SHOW);
const scores = Object.fromEntries(scored.map((x) => [x.id, x.s]));

// 집계마다 기록을 남긴다(주간 흐름용). 같은 날 다시 돌리면 그날 기록을 고쳐 쓰고, 변동은 직전 날짜 기록과 비교한다.
const base = [...hist].reverse().find((h) => h.date < ref) || (prev && prev.date !== ref ? prev : null);
const changes = [];
const before = base?.shown || [];
order.forEach((id, i) => {
  const was = before.indexOf(id);
  const now = i < SHOW ? i + 1 : null;
  const old = was > -1 ? was + 1 : null;
  if (base && now !== old) changes.push({ id, from: old, to: now });
});
if (hist.at(-1)?.date === ref) hist.pop();
hist.push({ date: ref, shown, changes });
await writeFile('data/ranking.json', JSON.stringify({ date: ref, show: SHOW, pinned, shown, waitlist, scores }, null, 1) + '\n');
await writeFile('data/rank-history.json', JSON.stringify(hist.slice(-52), null, 1) + '\n');
console.log(`노출 ${shown.length}곳, 대기 ${waitlist.length}곳, 변동 ${changes.length}건`);
for (const c of changes) console.log(` ${c.id}: ${c.from ?? '대기'} → ${c.to ?? '대기'}`);
