// 공개 산식(100점): 통합 평점 45 + 이용자 규모 25 + 앱 관리 15 + 기기 지원 15
export const EXCLUDED = ['metoodisk', 'filecast', 'fileis', 'applefile', 'smartfile', 'pdpop', 'ggulfile'];
const PRIOR_N = 50, PRIOR_R = 3.5;
const days = (a, b) => (Date.parse(a) - Date.parse(b)) / 864e5;

export function parts(v, play, ios, ref) {
  const stores = [play, ios].filter((s) => s && s.rating != null && s.ratingCount);
  const cnt = stores.reduce((t, s) => t + s.ratingCount, 0);
  const sum = stores.reduce((t, s) => t + s.rating * s.ratingCount, 0);
  const raw = cnt ? sum / cnt : null;
  const bayes = (sum + PRIOR_R * PRIOR_N) / (cnt + PRIOR_N);
  const rating = Math.round((bayes / 5) * 450) / 10;
  const inst = play?.installs || 0; // 구간 하한: 1만=0 … 100만=25
  const users = inst ? Math.max(0, Math.min(25, Math.round(((Math.log10(inst) - 3.5) / 2.5) * 250) / 10)) : 0;
  const ups = [play?.updated, ios?.updated].filter(Boolean).map((d) => days(ref, d));
  const last = ups.length ? Math.min(...ups) : Infinity;
  const care = last <= 60 ? 15 : last <= 180 ? 11 : last <= 365 ? 6 : 0;
  const devices = { pc: true, web: !!v.mobileUrl, android: !!play, ios: !!ios };
  const dev = (devices.web ? 3 : 0) + (devices.android ? 6 : 0) + (devices.ios ? 6 : 0);
  const total = Math.round(rating + users + care + dev);
  return { raw, cnt, bayes, rating, users, care, last, dev, devices, total };
}
