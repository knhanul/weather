// 권역(허브) 묶음(2026-12-12): 지점이 95곳으로 늘어도 이야기·지역 비교는 처음 8곳(권역 대표)끼리 한다.
// 나머지 지점은 한 권역에 속한다: 같은 광역 지역(아래 PROVINCE) 안에서 좌표가 가장 가까운 대표 지점. 강원은 대표 지점이 없어 서울권.
// 쓰는 곳: /api/stations 응답의 새 칸(hub_station_id·hub_name·area_name·is_hub — 기존 칸은 그대로), 지역 비교(rt regions·nation-hours)는 대표 8곳만.
// 사람이 고칠 곳: HUB_OVERRIDE 에 { 지점번호: 대표 지점번호 } 를 넣으면 계산보다 먼저 쓴다.
import { STATION_COORDS } from "./station-coords.mjs";

export const HUBS = [
  { id: "108", name: "서울", area: "서울권" },
  { id: "112", name: "인천", area: "인천권" },
  { id: "119", name: "수원", area: "수원권" },
  { id: "133", name: "대전", area: "대전권" },
  { id: "143", name: "대구", area: "대구권" },
  { id: "156", name: "광주", area: "광주권" },
  { id: "159", name: "부산", area: "부산권" },
  { id: "184", name: "제주", area: "제주권" },
];
export const HUB_IDS = new Set(HUBS.map((h) => h.id));
const HUB_BY_ID = new Map(HUBS.map((h) => [h.id, h]));

// 광역 지역 → 고를 수 있는 대표 지점(이 안에서 가장 가까운 곳)
const PROVINCE_HUBS = {
  capital: ["108", "112", "119"], // 서울·인천·경기
  gangwon: ["108"], // 강원: 대표 지점 없음 → 서울권
  chungcheong: ["133"],
  jeolla: ["156"],
  gyeongsang: ["143", "159"],
  jeju: ["184"],
};
// 지점 → 광역 지역(기상청 ASOS 지점 소재지 기준)
const P = (prov, ids) => Object.fromEntries(ids.split(" ").map((id) => [id, prov]));
export const PROVINCE = {
  ...P("capital", "108 112 119 98 99 102 201 202 203"),
  ...P("gangwon", "90 93 95 100 101 104 105 106 114 121 211 212 216 217"),
  ...P("chungcheong", "127 129 131 133 135 177 221 226 232 235 236 238 239"),
  ...P("jeolla", "140 146 156 165 168 169 170 172 174 243 244 245 247 248 251 252 254 258 259 260 261 262 266 268"),
  ...P("gyeongsang", "115 130 136 137 138 143 152 155 159 162 192 253 255 257 263 264 271 272 273 276 277 278 279 281 283 284 285 288 289 294 295"),
  ...P("jeju", "184 185 188 189"),
};
export const HUB_OVERRIDE = {};

const rad = (d) => (d * Math.PI) / 180;
export function distKm(a, b) {
  const dLat = rad(b.latitude - a.latitude), dLon = rad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}
// 지점번호(+좌표) → 대표 지점번호. 좌표를 모르면 null
export function hubOf(stationId, coords = STATION_COORDS[String(stationId)]) {
  const id = String(stationId);
  if (HUB_IDS.has(id)) return id;
  if (HUB_OVERRIDE[id]) return String(HUB_OVERRIDE[id]);
  if (!coords || coords.latitude == null) return null;
  const cands = PROVINCE_HUBS[PROVINCE[id]] || HUBS.map((h) => h.id);
  let best = null;
  for (const h of cands) {
    const km = distKm(coords, STATION_COORDS[h]);
    if (!best || km < best.km) best = { id: h, km };
  }
  return best.id;
}
export const isHub = (id) => HUB_IDS.has(String(id));
// /api/stations 행에 권역 칸을 덧붙임(기존 칸은 그대로)
export function withHubs(list) {
  return list.map((s) => {
    const hub = hubOf(s.station_id, s.latitude != null ? { latitude: +s.latitude, longitude: +s.longitude } : undefined);
    const h = hub ? HUB_BY_ID.get(hub) : null;
    return { ...s, is_hub: isHub(s.station_id), hub_station_id: h ? h.id : null, hub_name: h ? h.name : null, area_name: h ? h.area : null };
  });
}
// 지역 비교·지역 이야기에 쓰는 지점: 켜진 대표 지점만(대표가 하나도 안 켜져 있으면 예전처럼 켜진 지점 전부)
export function compareStations(list) {
  const on = list.filter((s) => s.enabled !== false && s.enabled !== 0);
  const hubs = on.filter((s) => isHub(s.station_id));
  return hubs.length ? hubs : on;
}
