import test from "node:test";
import assert from "node:assert/strict";
import { createStationLinks, pickLinks, ownYears, proxyReason } from "../station-links.mjs";
const store = (years) => { const n = Math.round(years * 365.25); return { n, present: new Uint8Array(n).fill(1), base: 0 }; };
test("pickLinks: 목적·순위", () => {
  const L = [{ station_id: "98", proxy_station_id: "95", priority: 2, purpose: "all" }, { station_id: "98", proxy_station_id: "108", priority: 1, purpose: "history" }, { station_id: "98", proxy_station_id: "101", priority: 1, purpose: "stories" }];
  assert.deepEqual(pickLinks(L, "98", "history").map((l) => l.proxy_station_id), ["108", "95"]);
});
test("자기 자료가 충분하면 대체하지 않음", async () => {
  const sl = createStationLinks({ loadLinks: async () => [{ station_id: "98", proxy_station_id: "95", priority: 1, purpose: "all" }], stations: async () => [{ station_id: "98", station_name: "동두천" }, { station_id: "95", station_name: "철원" }], statsData: { get: async (id) => (id === "98" ? store(29) : store(50)) } });
  const r = await sl.resolveDaily("98");
  assert.equal(r.id, "98"); assert.equal(r.usedProxy, null);
});
test("자료가 짧으면 순위대로 유사 지점 통째로", async () => {
  const sl = createStationLinks({ loadLinks: async () => [{ station_id: "77", proxy_station_id: "1", priority: 1, purpose: "all" }, { station_id: "77", proxy_station_id: "95", priority: 2, purpose: "all" }], stations: async () => [{ station_id: "77", station_name: "가상" }, { station_id: "95", station_name: "철원" }], statsData: { get: async (id) => (id === "77" ? store(3) : store(40)) } });
  const r = await sl.resolveDaily("77");
  assert.equal(r.id, "95"); assert.equal(r.usedProxy.station, "95"); assert.match(r.usedProxy.reason, /가상 자료가 짧아 철원/);
});
test("연결이 없거나 DB 오류면 자기 자료", async () => {
  const sl = createStationLinks({ loadLinks: async () => { throw new Error("x"); }, stations: async () => [], statsData: { get: async () => store(1) } });
  const r = await sl.resolveDaily("77"); assert.equal(r.id, "77"); assert.equal(r.usedProxy, null);
  assert.equal(ownYears(null), 0); assert.match(proxyReason("A", "B", 0), /없어/);
});
