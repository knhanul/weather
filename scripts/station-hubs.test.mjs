import test from "node:test";
import assert from "node:assert/strict";
import { HUBS, hubOf, withHubs, compareStations, PROVINCE } from "../station-hubs.mjs";
import { STATION_COORDS } from "../station-coords.mjs";

test("모든 카탈로그 지점이 권역 하나에 속함", () => {
  for (const id of Object.keys(STATION_COORDS)) {
    assert.ok(PROVINCE[id], `광역 지역 없음 ${id}`);
    assert.ok(HUBS.some((h) => h.id === hubOf(id)), `권역 없음 ${id}`);
  }
});
test("대표 지점은 자기 자신, 광역 경계를 넘지 않음", () => {
  for (const h of HUBS) assert.equal(hubOf(h.id), h.id);
  assert.equal(hubOf("129"), "133"); // 서산: 수원이 더 가깝지만 충청 → 대전권
  assert.equal(hubOf("146"), "156"); // 전주: 대전이 더 가깝지만 전라 → 광주권
  assert.equal(hubOf("105"), "108"); // 강릉: 강원 → 서울권
  assert.equal(hubOf("152"), "159"); // 울산 → 부산권
  assert.equal(hubOf("189"), "184");
});
test("좌표를 모르는 지점은 권역 없음", () => assert.equal(hubOf("999"), null));
test("withHubs 는 새 칸만 덧붙임", () => {
  const [r] = withHubs([{ station_id: "98", station_name: "동두천", enabled: true }]);
  assert.equal(r.station_name, "동두천");
  assert.equal(r.hub_station_id, "108");
  assert.equal(r.area_name, "서울권");
  assert.equal(r.is_hub, false);
});
test("지역 비교는 켜진 대표 지점만, 대표가 없으면 켜진 지점 전부", () => {
  const list = [{ station_id: "108", enabled: true }, { station_id: "98", enabled: true }, { station_id: "159", enabled: 0 }, { station_id: "184", enabled: 1 }];
  assert.deepEqual(compareStations(list).map((s) => s.station_id), ["108", "184"]);
  assert.deepEqual(compareStations([{ station_id: "98", enabled: true }]).map((s) => s.station_id), ["98"]);
});
