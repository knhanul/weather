// 권역(public/geo.js NWArea): 지점 선택 묶음·대표 지점 찾기·안내 문장
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { withCoords } from "../station-coords.mjs";
import { withHubs } from "../station-hubs.mjs";

const ctx = { Intl, Math, Number, String, Set, Object, Array, Map };
vm.runInNewContext(fs.readFileSync(new URL("../public/geo.js", import.meta.url), "utf8"), ctx);
const A = ctx.NWArea;
const ids = ["108", "112", "119", "133", "143", "156", "159", "184", "98", "105", "129", "146", "152", "189"];
const names = { 108: "서울", 112: "인천", 119: "수원", 133: "대전", 143: "대구", 156: "광주", 159: "부산", 184: "제주" };
const raw = withCoords(ids.map((id) => ({ station_id: id, station_name: names[id], enabled: true }))).map((s) => ({ ...s, station_name: s.station_name || s.name }));
const server = withHubs(raw);

test("서버 권역 칸을 그대로 씀", () => {
  assert.equal(A.hubOf("129", server), "133"); // 서산 → 대전권(수원이 더 가깝지만)
  assert.equal(A.hubOf("108", server), "108");
  assert.equal(A.areaName("105", server), "서울권");
});
test("예전 서버(권역 칸 없음)면 좌표로 가장 가까운 대표", () => {
  assert.equal(A.hubOf("152", raw), "159");
  assert.equal(A.hubOf("999", raw), "999");
});
test("지점 선택은 8개 권역 묶음, 대표 지점이 맨 앞", () => {
  const g = A.groups(server);
  assert.equal(g.length, 8);
  assert.equal(g[0].name, "서울권");
  assert.equal(String(g[0].items[0].station_id), "108");
  assert.equal(g.reduce((n, x) => n + x.items.length, 0), ids.length);
  const html = A.optionsHtml(server, "98");
  assert.match(html, /<optgroup label="서울권 \(3곳\)">/);
  assert.match(html, /value="98" selected/);
});
test("대표가 아닌 지점에만 안내 문장", () => {
  assert.equal(A.noteHtml("108", server), "");
  assert.match(A.noteHtml("105", server), /강릉은 서울권에 속해요\. 이야기와 지난 기록은 서울 관측으로 만든 서울권 이야기예요/);
  assert.match(A.noteHtml("98", server), /동두천은 서울권/);
});
