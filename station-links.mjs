// 유사 지역 연결(2026-12-12): 자기 지점 과거 자료가 비거나 너무 짧을 때만, weather_station_links 순위대로 유사 지점의 과거 기록을 '통째로' 빌려 쓴다.
// 원칙: 실황·예보는 절대 대체하지 않는다(항상 자기 지점 격자). 한 계열 안에서 두 지점 자료를 섞지 않는다.
//       실제 관측 기록(최고·최저 기록, 원자료 표)에는 쓰지 않는다. 대체했으면 응답에 usedProxy { station, name, reason } 를 붙인다.
export const MIN_OWN_YEARS = 10; // 자기 일자료가 이만큼(년) 이상이면 대체하지 않는다
export const PURPOSES = ["all", "stories", "history"];

export function ownYears(store) {
  if (!store || !store.present || !store.n) return 0;
  let c = 0;
  for (let i = 0; i < store.n; i++) if (store.present[i]) c++;
  return c / 365.25;
}
export function proxyReason(meName, proxyName, ownYrs) {
  const me = meName || "이 지역";
  return ownYrs > 0 ? me + " 자료가 짧아 " + proxyName + " 기록을 함께 봤어요" : me + " 자료가 없어 " + proxyName + " 기록으로 봤어요";
}
// links: [{ station_id, proxy_station_id, priority, purpose }] 에서 purpose 에 맞는 순위 목록
export function pickLinks(links, stationId, purpose = "history") {
  return (links || [])
    .filter((l) => String(l.station_id) === String(stationId) && (l.purpose === "all" || l.purpose === purpose))
    .sort((a, b) => Number(a.priority) - Number(b.priority));
}

export function createStationLinks({ loadLinks, stations, statsData, minYears = MIN_OWN_YEARS, ttlMs = 10 * 60 * 1000, now = () => Date.now(), log = () => {} }) {
  let cache = null, at = 0;
  async function all() {
    if (!cache || now() - at > ttlMs) {
      try { cache = (await loadLinks()) || []; } catch (e) { log("station links load failed " + (e?.code || e?.message)); cache = cache || []; }
      at = now();
    }
    return cache;
  }
  async function linksFor(stationId, purpose = "history") { return pickLinks(await all(), stationId, purpose); }
  // 과거 일자료 출처 정하기: { id, daily, usedProxy }
  async function resolveDaily(stationId, { purpose = "history" } = {}) {
    const id = String(stationId);
    const own = await statsData.get(id);
    const yrs = ownYears(own);
    if (yrs >= minYears) return { id, daily: own, usedProxy: null };
    const list = await stations();
    const me = list.find((s) => String(s.station_id) === id);
    for (const l of await linksFor(id, purpose)) {
      const pid = String(l.proxy_station_id);
      if (pid === id) continue;
      const p = list.find((s) => String(s.station_id) === pid);
      if (!p) continue;
      const d = await statsData.get(pid);
      if (ownYears(d) < minYears) continue;
      return { id: pid, daily: d, usedProxy: { station: pid, name: p.station_name, reason: proxyReason(me?.station_name, p.station_name, yrs) } };
    }
    return { id, daily: own, usedProxy: null };
  }
  return { linksFor, resolveDaily, invalidate: () => { cache = null; } };
}
