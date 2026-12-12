// 유사 지역 계산(2026-12-12): 지점마다 '과거 기록이 더 긴' 다른 지점 중 날씨가 가장 비슷한 1·2순위를 weather_station_links 에 저장.
// 점수 = 0.5×일평균기온 편차 상관(겹치는 날) + 0.25×강수 일치율(1mm 이상 여부) + 0.25×거리 점수(250km 이상 0) − 해안/내륙 다름 0.1 − 고도차 1000m당 0.1(최대 0.1).
// 읽기: weather_stations, observations_daily(OFFICIAL, 읽기만). 쓰기: weather_station_links 의 is_manual=0 행만(지우고 다시 넣음). is_manual=1 행은 건드리지 않는다.
// 실행: docker exec -i weather-hub node scripts/compute-station-links.mjs   (DRY_RUN=1 이면 저장하지 않고 출력만)
import mysql from "mysql2/promise";
import { STATION_COORDS } from "../station-coords.mjs";
import { poolOptions } from "../db-mysql.mjs";

const COASTAL = new Set("90 102 104 105 106 112 115 129 130 138 140 152 155 159 162 165 168 169 170 184 185 188 189 192 201 236 243 252 253 255 257 258 259 260 261 262 263 264 271 277 279 281 283 284 285 288 289 294 295".split(" "));
const DRY = process.env.DRY_RUN === "1";
const MIN_OVERLAP_DAYS = 1000;
// 대체 후보는 과거 기록이 긴 지점만(1990년 이전부터 일자료) — 짧은 지점끼리 사슬처럼 이어지지 않게(예: 파주→동두천 방지)
const LONG_FROM = process.env.LONG_FROM || "1990-12-31";
const rad = (d) => (d * Math.PI) / 180;
export function distKm(a, b) {
  const dLat = rad(b.latitude - a.latitude), dLon = rad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}
function anomalies(rows) {
  const sum = new Map(), cnt = new Map();
  for (const [d, t] of rows) if (t != null) { const md = d.slice(5); sum.set(md, (sum.get(md) || 0) + t); cnt.set(md, (cnt.get(md) || 0) + 1); }
  const out = new Map();
  for (const [d, t, r] of rows) out.set(d, { a: t == null ? null : t - sum.get(d.slice(5)) / cnt.get(d.slice(5)), r });
  return out;
}
function compare(A, B) {
  let n = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, rn = 0, rm = 0;
  for (const [d, x] of A) {
    const y = B.get(d);
    if (!y) continue;
    if (x.a != null && y.a != null) { n++; sx += x.a; sy += y.a; sxx += x.a * x.a; syy += y.a * y.a; sxy += x.a * y.a; }
    if (x.r != null && y.r != null) { rn++; if ((x.r >= 1) === (y.r >= 1)) rm++; }
  }
  if (n < MIN_OVERLAP_DAYS) return null;
  const cov = sxy / n - (sx / n) * (sy / n), vx = sxx / n - (sx / n) ** 2, vy = syy / n - (sy / n) ** 2;
  return { n, corr: cov / Math.sqrt(vx * vy), rain: rn ? rm / rn : 0 };
}
const pool = mysql.createPool({ ...poolOptions(process.env.MYSQL_URL), connectionLimit: 2 });
const [stations] = await pool.query("SELECT station_id, station_name, enabled, data_mode FROM weather_stations");
const data = new Map(), first = new Map();
for (const s of stations) {
  const [rows] = await pool.query("SELECT DATE_FORMAT(observation_date,'%Y-%m-%d') d, avg_temperature t, precipitation r FROM observations_daily WHERE station_id=? AND source_kind='OFFICIAL' ORDER BY observation_date", [s.station_id]);
  const arr = rows.map((x) => [x.d, x.t == null ? null : Number(x.t), x.r == null ? 0 : Number(x.r)]);
  data.set(s.station_id, anomalies(arr));
  first.set(s.station_id, arr.length ? arr[0][0] : "9999");
  console.log("loaded", s.station_id, s.station_name, arr.length, "from", first.get(s.station_id));
}
const result = [];
for (const s of stations) {
  const me = STATION_COORDS[s.station_id];
  if (!me) continue;
  const cands = [];
  for (const o of stations) {
    if (o.station_id === s.station_id || !(first.get(o.station_id) < first.get(s.station_id)) || first.get(o.station_id) > LONG_FROM || (o.data_mode || "full") !== "full") continue;
    const oc = STATION_COORDS[o.station_id];
    if (!oc) continue;
    const c = compare(data.get(s.station_id), data.get(o.station_id));
    if (!c) continue;
    const dist = distKm(me, oc);
    const coastPen = COASTAL.has(s.station_id) !== COASTAL.has(o.station_id) ? 0.1 : 0;
    const altPen = me.altitude != null && oc.altitude != null ? Math.min(0.1, Math.abs(me.altitude - oc.altitude) / 10000) : 0;
    const score = 0.5 * c.corr + 0.25 * c.rain + 0.25 * Math.max(0, 1 - dist / 250) - coastPen - altPen;
    cands.push({ proxy: o.station_id, name: o.station_name, dist, score, ...c });
  }
  cands.sort((a, b) => b.score - a.score);
  const top = cands.slice(0, 2);
  result.push({ s, top });
  console.log(s.station_id, s.station_name, "→", top.map((t) => t.proxy + " " + t.name + " 점수" + t.score.toFixed(3) + " 상관" + t.corr.toFixed(3) + " 강수" + t.rain.toFixed(3) + " " + t.dist.toFixed(0) + "km").join(" / ") || "(후보 없음 — 자기 기록이 가장 김)");
}
if (!DRY) {
  for (const { s, top } of result) {
    const [man] = await pool.query("SELECT priority FROM weather_station_links WHERE station_id=? AND is_manual=1", [s.station_id]);
    const used = new Set(man.map((m) => Number(m.priority)));
    await pool.query("DELETE FROM weather_station_links WHERE station_id=? AND is_manual=0", [s.station_id]);
    let p = 1;
    for (const t of top) {
      while (used.has(p)) p++;
      await pool.query("INSERT INTO weather_station_links (station_id, proxy_station_id, priority, purpose, distance_km, similarity_score, note, is_manual, updated_at) VALUES (?,?,?,?,?,?,?,0,NOW())",
        [s.station_id, t.proxy, p++, "all", t.dist.toFixed(1), t.score.toFixed(4), "auto 상관" + t.corr.toFixed(3) + " 강수" + t.rain.toFixed(3) + " 겹친날" + t.n]);
    }
  }
  console.log("saved", result.length);
}
await pool.end();
