// 공개 산식: 보정 평점 50 + 업데이트 30 + iOS 지원 20
export const EXCLUDED = ['metoodisk', 'filecast', 'fileis', 'applefile', 'smartfile', 'pdpop', 'ggulfile'];
const PRIOR_N = 20, PRIOR_R = 3.5;
export function scoreParts(app, ref) {
  const bayes = (app.rating * app.ratingCount + PRIOR_R * PRIOR_N) / (app.ratingCount + PRIOR_N);
  const days = (Date.parse(ref) - Date.parse(app.updated)) / 864e5;
  const fresh = days <= 60 ? 30 : days <= 180 ? 22 : days <= 365 ? 12 : 0;
  const os = Number.parseFloat(app.minOs);
  return { bayes: Math.round(bayes * 100) / 100, rating: Math.round((bayes / 5) * 500) / 10, fresh, os: os <= 15 ? 20 : os < 18 ? 14 : 8 };
}
export function score(app, ref) {
  const p = scoreParts(app, ref);
  return Math.round(p.rating + p.fresh + p.os);
}
