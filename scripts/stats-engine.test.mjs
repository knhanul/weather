// 날씨 통계 공통 계산(stats-engine.mjs)·API(stats-api.mjs)·캐시(stats-data.mjs) 단위 테스트 — DB 없이 합성 자료로
import test from "node:test";
import assert from "node:assert/strict";
import {
  parsePeriod, resolvePeriod, truncatedPeriod, periodLabel, buildDailyStore, aggregate, yearRow, yearRows, yearlyCompare,
  decadeDelta, rankOf, ongoingCompare, overlay, regionYearly, regionMonthly, regionPeriod, commonYears, toCsv, getMetric,
  ymdToDn, dnToYmd, StatsError, weekdayOf, missingLabel, missingOk, decadeMeans,
} from "../stats-engine.mjs";
import { createStatsApi } from "../stats-api.mjs";
import { createStatsData } from "../stats-data.mjs";

// 합성 일자료: from~to 매일 한 행. fn(ymd) 가 행 값을 돌려준다(null 이면 그날 행 없음)
function rowsFor(from, to, fn) {
  const out = [];
  for (let dn = ymdToDn(from); dn <= ymdToDn(to); dn++) {
    const d = dnToYmd(dn);
    const r = fn(d);
    if (r) out.push({ observation_date: d, ...r });
  }
  return out;
}
const flat = (over = {}) => (d) => ({ avg_temperature: 10, max_temperature: 15, min_temperature: 5, precipitation: null, avg_humidity: 60, avg_wind_speed: 2, ...(typeof over === "function" ? over(d) : over) });

// ---------------------------------------------------------------- 기간 해석
test("월 전체: 실제 일수(윤년 2월 29일, 평년 28일, 4월 30일)", () => {
  assert.deepEqual(resolvePeriod(parsePeriod("month:2"), 2024), { year: 2024, start: "2024-02-01", end: "2024-02-29", days: 29, crossYear: false });
  assert.equal(resolvePeriod(parsePeriod("month:2"), 2023).days, 28);
  assert.equal(resolvePeriod(parsePeriod("month:2"), 1900).days, 28); // 100으로 나눠지는 해는 평년
  assert.equal(resolvePeriod(parsePeriod("month:2"), 2000).days, 29); // 400으로 나눠지는 해는 윤년
  assert.equal(resolvePeriod(parsePeriod("month:4"), 2025).end, "2025-04-30");
  assert.equal(resolvePeriod(parsePeriod("month:5"), 2025).days, 31);
});

test("주차는 날짜 고정(1~7, 8~14 …, 29~말일) — 요일이 달라도 같은 날짜", () => {
  const w1 = parsePeriod("week:5:1");
  const a = resolvePeriod(w1, 2024);
  const b = resolvePeriod(w1, 2025);
  assert.equal(a.start, "2024-05-01");
  assert.equal(a.end, "2024-05-07");
  assert.equal(b.start, "2025-05-01");
  assert.equal(b.end, "2025-05-07");
  assert.notEqual(weekdayOf(a.start), weekdayOf(b.start)); // 요일은 다르지만 날짜는 같다
  assert.deepEqual([2, 3, 4].map((w) => resolvePeriod(parsePeriod(`week:5:${w}`), 2025).start), ["2025-05-08", "2025-05-15", "2025-05-22"]);
  assert.equal(periodLabel(w1), "5월 1주차 · 5/1~5/7");
  // 5주차 = 29일~말일: 31일 달 3일, 30일 달 2일, 평년 2월은 없음, 윤년 2월은 2/29 하루
  assert.equal(resolvePeriod(parsePeriod("week:5:5"), 2025).days, 3);
  assert.equal(resolvePeriod(parsePeriod("week:4:5"), 2025).days, 2);
  assert.equal(resolvePeriod(parsePeriod("week:2:5"), 2025), null);
  assert.deepEqual(resolvePeriod(parsePeriod("week:2:5"), 2024), { year: 2024, start: "2024-02-29", end: "2024-02-29", days: 1, crossYear: false });
  assert.equal(periodLabel(parsePeriod("week:4:5")), "4월 5주차 · 4/29~4/30");
});

test("계절: 겨울은 전년 12월~그해 2월, 1·2월이 속한 해로 셈", () => {
  const w = parsePeriod("season:winter");
  assert.deepEqual(resolvePeriod(w, 2024), { year: 2024, start: "2023-12-01", end: "2024-02-29", days: 91, crossYear: true });
  assert.deepEqual(resolvePeriod(w, 2025), { year: 2025, start: "2024-12-01", end: "2025-02-28", days: 90, crossYear: true });
  assert.equal(resolvePeriod(parsePeriod("season:summer"), 2025).days, 92);
  assert.equal(resolvePeriod(parsePeriod("season:spring"), 2025).start, "2025-03-01");
  assert.equal(resolvePeriod(parsePeriod("season:autumn"), 2025).end, "2025-11-30");
});

test("직접 지정: 해를 넘는 구간은 끝 날짜의 해로, 2/29 규칙", () => {
  assert.deepEqual(resolvePeriod(parsePeriod("range:12-20:01-10"), 2025), { year: 2025, start: "2024-12-20", end: "2025-01-10", days: 22, crossYear: true });
  assert.deepEqual(resolvePeriod(parsePeriod("range:04-25:05-05"), 2025), { year: 2025, start: "2025-04-25", end: "2025-05-05", days: 11, crossYear: false });
  // 2/29 로 끝나면 평년은 2/28, 2/29 에 시작하면 평년은 3/1, 2/29 하루는 윤년만
  assert.equal(resolvePeriod(parsePeriod("range:02-20:02-29"), 2025).end, "2025-02-28");
  assert.equal(resolvePeriod(parsePeriod("range:02-20:02-29"), 2024).end, "2024-02-29");
  assert.equal(resolvePeriod(parsePeriod("range:02-29:03-05"), 2025).start, "2025-03-01");
  assert.equal(resolvePeriod(parsePeriod("range:02-29:02-29"), 2025), null);
  assert.equal(resolvePeriod(parsePeriod("range:02-29:02-29"), 2024).days, 1);
  // 해를 넘는 구간 중 2/29: 끝 해 기준
  assert.equal(resolvePeriod(parsePeriod("range:12-01:02-29"), 2024).end, "2024-02-29");
  assert.equal(resolvePeriod(parsePeriod("range:12-01:02-29"), 2025).end, "2025-02-28");
});

test("잘못된 기간은 거부", () => {
  for (const bad of ["", "month:13", "month:0", "week:5:6", "week:13:1", "season:rainy", "range:02-30:03-01", "range:13-01:01-01", "range:04-25", "year:2025", "month:5:1"]) {
    assert.throws(() => parsePeriod(bad), StatsError, bad);
  }
});

test("진행 중 구간 자르기: 다른 해도 같은 월·일까지(윤일·해 넘김 포함)", () => {
  const oct = parsePeriod("month:10");
  assert.deepEqual(truncatedPeriod(oct, 2000, 2026, "2026-10-09"), { year: 2000, start: "2000-10-01", end: "2000-10-09", days: 9, crossYear: false });
  const w = parsePeriod("season:winter");
  // 2028년 겨울(2027-12~2028-02)이 2028-02-29 까지 진행 → 평년은 2/28 까지
  assert.equal(truncatedPeriod(w, 2027, 2028, "2028-02-29").end, "2027-02-28");
  // 2026년 겨울이 2025-12-15 까지 진행 → 다른 해도 전년 12/15 까지
  assert.deepEqual(truncatedPeriod(w, 2010, 2026, "2025-12-15"), { year: 2010, start: "2009-12-01", end: "2009-12-15", days: 15, crossYear: true });
});

// ---------------------------------------------------------------- 지표·결측
test("최고기온 평균과 기간 최고기온은 다른 지표(날짜 포함)", () => {
  const store = buildDailyStore("1", rowsFor("2025-05-01", "2025-05-31", flat((d) => ({ max_temperature: d === "2025-05-20" ? 31.4 : 20 }))));
  const r = resolvePeriod(parsePeriod("month:5"), 2025);
  const avgMax = aggregate(store, "avg_max", r);
  const pMax = aggregate(store, "period_max", r);
  assert.equal(avgMax.value, 20.4); // (30*20 + 31.4)/31 = 20.37
  assert.equal(pMax.value, 31.4);
  assert.equal(pMax.date, "2025-05-20");
  assert.equal(avgMax.date, null);
  assert.equal(aggregate(store, "hot30_days", r).value, 1);
  assert.equal(aggregate(store, "heatwave_days", r).value, 0);
  assert.notEqual(getMetric("avg_max").label, getMetric("period_max").label);
});

test("무강수(공란)와 자료 없음은 다르다", () => {
  // 5/1~5/31 중 5/10 은 행이 없음(자료 없음), 5/3 은 12.5mm, 5/4 는 0.0(흔적), 나머지는 공란(무강수)
  const rows = rowsFor("2025-05-01", "2025-05-31", (d) => (d === "2025-05-10" ? null : flat({ precipitation: d === "2025-05-03" ? 12.5 : d === "2025-05-04" ? 0 : null })(d)));
  const store = buildDailyStore("1", rows);
  const may = resolvePeriod(parsePeriod("month:5"), 2025);
  const total = aggregate(store, "rain_total", may);
  // 1일 결측: 비교에 넣되 빠진 날은 채우지 않고 남은 30일의 합만(5/10 은 0으로 채우지 않음)
  assert.equal(total.complete, true);
  assert.equal(total.value, 12.5);
  assert.equal(total.obs, 30);
  assert.equal(total.missing, 1);
  assert.deepEqual(total.missingDates, ["2025-05-10"]);
  // 2일 결측이면 합계를 내지 않는다
  const two = buildDailyStore("1b", rows.filter((r) => r.observation_date !== "2025-05-11"));
  const total2 = aggregate(two, "rain_total", may);
  assert.equal(total2.complete, false);
  assert.equal(total2.value, null);
  assert.equal(total2.partial, null); // 합계·일수는 부분 값도 내지 않는다
  assert.deepEqual(total2.missingDates, []);
  assert.equal(total2.obs, 29);
  const first9 = { start: "2025-05-01", end: "2025-05-09" };
  assert.equal(aggregate(store, "rain_total", first9).value, 12.5); // 공란은 0으로 합산
  assert.equal(aggregate(store, "rain_days", first9).value, 1); // 0.0 은 강수일(0.1mm 이상)이 아님
  assert.equal(store.rainBlank[0], 1);
  // 행은 있는데 기온·강수가 모두 비면 강수도 자료 없음
  const empty = buildDailyStore("2", [{ observation_date: "2025-05-01", avg_temperature: null, max_temperature: null, min_temperature: null, precipitation: null }]);
  assert.equal(aggregate(empty, "rain_total", { start: "2025-05-01", end: "2025-05-01" }).obs, 0);
  // 기온 하나만 빈 날은 그 항목만 결측
  const oneNull = buildDailyStore("3", rowsFor("2025-05-01", "2025-05-03", (d) => flat({ max_temperature: d === "2025-05-02" ? null : 20 })(d)));
  const r3 = { start: "2025-05-01", end: "2025-05-03" };
  assert.equal(aggregate(oneNull, "avg_max", r3).value, 20); // 1일 결측 → 남은 2일 평균
  assert.equal(aggregate(oneNull, "avg_max", r3).missing, 1);
  const twoNull = buildDailyStore("3b", rowsFor("2025-05-01", "2025-05-03", (d) => flat({ max_temperature: d === "2025-05-01" ? 20 : null })(d)));
  assert.equal(aggregate(twoNull, "avg_max", r3).value, null);
  assert.equal(aggregate(twoNull, "avg_max", r3).partial, 20);
  // 하루짜리 구간이 빠지면 값이 없음(결측 허용은 2일 이상 구간만)
  assert.equal(aggregate(oneNull, "avg_max", { start: "2025-05-02", end: "2025-05-02" }).complete, false);
  assert.equal(aggregate(oneNull, "avg_temp", r3).value, 10);
});

test("연도 상태: 온전·자료 부족·진행 중·미래·보유 밖·없는 날짜", () => {
  const store = buildDailyStore("1", rowsFor("1990-03-01", "2026-10-09", (d) => (d >= "2001-05-10" && d <= "2001-05-11" ? null : flat()(d))));
  const asOf = "2026-10-09";
  const may = parsePeriod("month:5");
  assert.equal(yearRow(store, "avg_temp", may, 2000, asOf).status, "complete");
  const y2001 = yearRow(store, "avg_temp", may, 2001, asOf);
  assert.equal(y2001.status, "partial");
  assert.equal(y2001.obs, 29);
  assert.equal(y2001.value, null);
  assert.equal(yearRow(store, "avg_temp", parsePeriod("month:10"), 2026, asOf).status, "ongoing");
  assert.equal(yearRow(store, "avg_temp", parsePeriod("month:11"), 2026, asOf).status, "future");
  assert.equal(yearRow(store, "avg_temp", parsePeriod("month:1"), 1989, asOf).status, "none");
  assert.equal(yearRow(store, "avg_temp", parsePeriod("month:2"), 1990, asOf).status, "none"); // 자료가 1990-03-01 부터
  // 1990년 겨울(1989-12~1990-02)은 자료 없음, 1991년 겨울은 온전
  assert.equal(yearRow(store, "avg_temp", parsePeriod("season:winter"), 1991, asOf).status, "complete");
  assert.equal(yearRow(store, "avg_temp", parsePeriod("week:2:5"), 2025, asOf).status, "nodate");
  // 자료가 시작되는 날이 구간 중간이면 자료 부족
  assert.equal(yearRow(store, "avg_temp", parsePeriod("range:02-20:03-10"), 1990, asOf).status, "partial");
});

test("순위: 같은 값은 같은 순위", () => {
  assert.deepEqual(rankOf([5, 7, 7, 3], 7), { high: 1, low: 3, of: 4 });
  assert.deepEqual(rankOf([5, 7, 7, 3], 5), { high: 3, low: 2, of: 4 });
  assert.deepEqual(rankOf([5, NaN, 3], 3), { high: 2, low: 1, of: 2 });
});

test("1990년대 대비 변화: 온전한 해 8개 미만이면 비교하지 않음, 기준 0이면 증감률 없음", () => {
  // 1990~1999: 1995~1997 의 5월이 자료 없음 → 온전한 해 7개 → 비교 안 함
  const gap = buildDailyStore("1", rowsFor("1990-01-01", "2026-10-09", (d) => (d.slice(0, 4) >= "1995" && d.slice(0, 4) <= "1997" && d.slice(5, 7) === "05" && (d.slice(8) === "15" || d.slice(8) === "16") ? null : flat()(d))));
  const may = parsePeriod("month:5");
  const asOf = "2026-10-09";
  const d1 = decadeDelta(getMetric("avg_temp"), yearRows(gap, "avg_temp", may, 1990, 2026, asOf));
  assert.equal(d1.available, false);
  assert.equal(d1.baseline.n, 7);
  assert.match(d1.reason, /7개뿐/);
  // 평균 비교: 1990년대 10℃, 2017~2026 은 12℃ → +2℃ (5월은 2026년에 끝났으므로 최근 10년 = 2017~2026)
  const warm = buildDailyStore("2", rowsFor("1990-01-01", "2026-10-09", flat((d) => ({ avg_temperature: d >= "2017" ? 12 : 10 }))));
  const d2 = decadeDelta(getMetric("avg_temp"), yearRows(warm, "avg_temp", may, 1990, 2026, asOf));
  assert.equal(d2.available, true);
  assert.deepEqual([d2.recent.from, d2.recent.to], [2017, 2026]);
  assert.equal(d2.delta, 2);
  assert.equal(d2.pct, null); // 기온은 증감률을 내지 않음
  // 10월은 2026년이 진행 중 → 최근 10년 = 2016~2025
  const d3 = decadeDelta(getMetric("avg_temp"), yearRows(warm, "avg_temp", parsePeriod("month:10"), 1990, 2026, asOf));
  assert.deepEqual([d3.recent.from, d3.recent.to], [2016, 2025]);
  // 1990년대 폭염일 0 → 증감률 계산 안 함
  const hot = buildDailyStore("3", rowsFor("1990-01-01", "2026-10-09", flat((d) => ({ max_temperature: d >= "2017" && d.slice(5) === "08-01" ? 34 : 20 }))));
  const d4 = decadeDelta(getMetric("heatwave_days"), yearRows(hot, "heatwave_days", parsePeriod("month:8"), 1990, 2026, asOf));
  assert.equal(d4.available, true);
  assert.equal(d4.delta, 1);
  assert.equal(d4.pct, null);
  assert.match(d4.pctNote, /0이라/);
});

test("진행 중인 해는 같은 월·일까지만 비교", () => {
  const store = buildDailyStore("1", rowsFor("1990-01-01", "2026-10-09", flat((d) => ({ precipitation: d.slice(8) === "05" ? 10 : d.slice(8) === "20" ? 30 : null }))));
  const r = ongoingCompare(store, getMetric("rain_total"), parsePeriod("month:10"), 2026, "2026-10-09", 1990);
  assert.equal(r.end, "2026-10-09");
  assert.equal(r.value, 10); // 10/20 비는 아직 없음
  assert.ok(r.past.every((x) => x.end.slice(5) === "10-09" && x.value === 10)); // 과거도 10/9 까지만(10/20 의 30mm 제외)
  assert.equal(r.rank.of, 37);
  assert.equal(r.rank.high, 1);
  const y = yearlyCompare(store, "rain_total", parsePeriod("month:10"), { fromYear: 1990, toYear: 2026, asOf: "2026-10-09" });
  assert.equal(y.rows.at(-1).status, "ongoing");
  assert.equal(y.rows.at(-1).value, null); // 그래프의 연도 값으로는 쓰지 않는다
  assert.equal(y.summary.latest.year, 2025);
  assert.equal(y.summary.latest.value, 40);
  assert.ok(y.ongoing && y.ongoing.value === 10);
});

test("요약: 최고·최저 연도, 최근 연도 순위, 자료 부족 연도 별도 표시", () => {
  const store = buildDailyStore("1", rowsFor("1990-01-01", "2025-12-31", (d) => (d === "1993-05-03" || d === "1993-05-04" ? null : flat({ avg_temperature: +d.slice(0, 4) === 1998 ? 20 : +d.slice(0, 4) === 1991 ? 5 : 10 })(d))));
  const y = yearlyCompare(store, "avg_temp", parsePeriod("month:5"), { fromYear: 1990, toYear: 2025, asOf: "2025-12-31" });
  assert.deepEqual(y.summary.highest, { value: 20, years: [1998] });
  assert.deepEqual(y.summary.lowest, { value: 5, years: [1991] });
  assert.equal(y.summary.completeYears, 35);
  assert.deepEqual(y.summary.incomplete, [{ year: 1993, status: "partial", obs: 29, days: 31 }]);
  assert.deepEqual(y.summary.missing1, []);
  assert.deepEqual(y.summary.latest.rank, { high: 2, low: 2, of: 35 });
  assert.ok(y.text.length >= 2 && y.text.every((t) => typeof t === "string"));
});

test("1일 결측: 그해도 비교·순위·증감에 넣고(유효일만 집계) '1일 결측'과 날짜를 표시, 2일 이상은 자료 부족", () => {
  // 1993-05-03 하나만 빠짐(일평균 10, 1993년 5월은 나머지 날 12) → 1993년 5월 = 12(빠진 날을 채우지 않음)
  const store = buildDailyStore("1", rowsFor("1990-01-01", "2025-12-31", (d) => (d === "1993-05-03" ? null : flat({ avg_temperature: d.startsWith("1993-05") ? 12 : 10 })(d))));
  const y = yearlyCompare(store, "avg_temp", parsePeriod("month:5"), { fromYear: 1990, toYear: 2025, asOf: "2025-12-31" });
  const r93 = y.rows.find((r) => r.year === 1993);
  assert.equal(r93.status, "complete");
  assert.equal(r93.value, 12);
  assert.equal(r93.obs, 30);
  assert.equal(r93.missing, 1);
  assert.deepEqual(r93.missingDates, ["1993-05-03"]);
  assert.equal(missingLabel(r93), "1일 결측(1993-05-03)");
  assert.equal(y.summary.completeYears, 36);
  assert.deepEqual(y.summary.incomplete, []);
  assert.deepEqual(y.summary.missing1, [{ year: 1993, obs: 30, days: 31, missing: 1, dates: ["1993-05-03"] }]);
  assert.deepEqual(y.summary.highest, { value: 12, years: [1993] }); // 순위·최고에도 들어감
  assert.ok(y.text.some((t) => /1일 결측을 포함해 계산한 연도: 1993년\(1993-05-03 빠짐, 30\/31일\)/.test(t)));
  assert.ok(y.delta.baseline.years.includes(1993)); // 1990년대 평균에도 들어감
  // 온전한 해에는 결측 표시가 없다
  const r94 = y.rows.find((r) => r.year === 1994);
  assert.equal(r94.missing, 0);
  assert.equal(r94.missingDates, undefined);
  assert.equal(missingLabel(r94), "");
  // 일수 지표도 같은 규칙(빠진 날은 세지 않음)
  const hot = buildDailyStore("2", rowsFor("2020-08-01", "2020-08-31", (d) => (d === "2020-08-02" ? null : flat({ max_temperature: 34 })(d))));
  const h = yearRow(hot, "heatwave_days", parsePeriod("month:8"), 2020, "2020-12-31");
  assert.equal(h.status, "complete");
  assert.equal(h.value, 30);
  assert.deepEqual(h.missingDates, ["2020-08-02"]);
  assert.equal(missingOk(31, 1), true);
  assert.equal(missingOk(31, 2), false);
  assert.equal(missingOk(1, 1), false);
  assert.equal(missingOk(31, 0), true);
});

// ---------------------------------------------------------------- 겹쳐보기
test("날짜별 겹쳐보기: 월·일 축, 평년의 2/29 는 빈 값, 누적 강수는 결측 뒤로 끊김", () => {
  const store = buildDailyStore("1", rowsFor("2023-01-01", "2024-12-31", (d) => (d === "2023-02-10" ? null : flat({ precipitation: 1 })(d))));
  const r = overlay(store, "rain_total", parsePeriod("month:2"), [2023, 2024], "2024-12-31");
  assert.equal(r.keys.length, 29);
  assert.equal(r.keys.at(-1), "02-29");
  const [a, b] = r.series;
  assert.equal(a.values[28], null); // 2023-02-29 없음
  assert.equal(b.values[28], 29); // 2024 누적
  assert.equal(a.values[8], 9);
  assert.equal(a.values[9], null); // 2/10 결측
  assert.equal(a.values[10], null); // 결측 뒤 누적은 끊김(0으로 채우지 않음)
  assert.equal(a.status, "complete"); // 1일 결측(값은 채우지 않고 점만 비움)
  assert.equal(a.missing, 1);
  assert.deepEqual(a.missingDates, ["2023-02-10"]);
  const two = buildDailyStore("1b", rowsFor("2023-02-01", "2023-02-28", (d) => (d === "2023-02-10" || d === "2023-02-11" ? null : flat({ precipitation: 1 })(d))));
  assert.equal(overlay(two, "rain_total", parsePeriod("month:2"), [2023], "2024-12-31").series[0].status, "partial");
  assert.throws(() => overlay(store, "avg_temp", parsePeriod("month:2"), [2019, 2020, 2021, 2022, 2023], "2024-12-31"), StatsError);
  const t = overlay(store, "avg_max", parsePeriod("month:2"), [2024], "2024-12-31");
  assert.equal(t.value.label, "일최고기온");
  assert.equal(t.series[0].values[0], 15);
});

// ---------------------------------------------------------------- 지역별 비교
test("지역 비교는 공통 연도만 쓰고 지점마다 같은 분모", () => {
  const a = buildDailyStore("A", rowsFor("1990-01-01", "2025-12-31", flat({ avg_temperature: 10 })));
  // B 는 2000년 7월 이틀이 없고(자료 부족), 2005년 7월 하루가 없음(1일 결측 → 공통 연도에 들어감), 1995년 여름은 더움
  const b = buildDailyStore("B", rowsFor("1990-01-01", "2025-12-31", (d) => (d === "2000-07-15" || d === "2000-07-16" || d === "2005-07-01" ? null : flat({ avg_temperature: d.startsWith("1995-0") ? 30 : 20 })(d))));
  const summer = parsePeriod("season:summer");
  const r = regionYearly([a, b], "avg_temp", summer, { fromYear: 1990, toYear: 2025, asOf: "2025-12-31" });
  assert.equal(r.commonYears.length, 35);
  assert.ok(!r.commonYears.includes(2000));
  const [sa, sb] = r.stations;
  assert.equal(sa.years, 35); // A 는 2000년도 온전하지만 공통이 아니라 뺀다
  assert.equal(sb.years, 35);
  assert.equal(sa.rows.find((x) => x.year === 2000).value, null);
  assert.equal(sa.rows.find((x) => x.year === 2000).status, "complete");
  assert.ok(r.commonYears.includes(2005));
  assert.deepEqual(sb.rows.find((x) => x.year === 2005).missingDates, ["2005-07-01"]);
  assert.deepEqual(sb.missing1.map((x) => x.year), [2005]);
  assert.equal(sb.mean, Math.round(((34 * 20 + 30) / 35) * 10) / 10);
  assert.equal(commonYears([[{ year: 1, status: "complete" }], [{ year: 1, status: "partial" }]]).length, 0);
  // 월별: 모든 지점·12개월이 온전한 해만(2000년 제외)
  const m = regionMonthly([a, b], "avg_temp", { fromYear: 1990, toYear: 2025, asOf: "2025-12-31" });
  assert.equal(m.commonYears.length, 35);
  assert.ok(m.months.every((x) => x.values.every((v) => v.years === 35)));
  const p = regionPeriod([a, b], summer, { fromYear: 1990, toYear: 2025, asOf: "2025-12-31", metrics: ["avg_temp", "rain_total"] });
  assert.equal(p.metrics[0].stations[0].years, p.metrics[0].stations[1].years);
});

test("지역 비교 변화량: 선택 범위 안 가장 이른 연대(1970년대)를 큰 숫자로, 1990년대 대비는 그대로(deltaLong)", () => {
  const warm = (d) => flat({ avg_temperature: 10 + (+d.slice(0, 4) - 1970) / 10 })(d);
  const a = buildDailyStore("A", rowsFor("1970-01-01", "2025-12-31", warm));
  const b = buildDailyStore("B", rowsFor("1970-01-01", "2025-12-31", warm));
  const ann = parsePeriod("year");
  const long = regionYearly([a, b], "avg_temp", ann, { fromYear: 1970, toYear: 2025, asOf: "2025-12-31" });
  const sl = long.stations[0];
  assert.ok(sl.delta && sl.deltaLong);
  assert.match(String(sl.deltaLong.baseline?.label ?? sl.deltaLong.baselineLabel ?? JSON.stringify(sl.deltaLong)), /1970/);
  assert.ok(sl.deltaLong.delta > sl.delta.delta); // 1970년대보다 1990년대가 더 따뜻 → 1970년대 대비 변화가 더 큼
  // 범위를 1990년부터로 좁히면 가장 이른 연대 = 1990년대, 두 값이 같다
  const short = regionYearly([a, b], "avg_temp", ann, { fromYear: 1990, toYear: 2025, asOf: "2025-12-31" });
  assert.equal(short.stations[0].deltaLong.delta, short.stations[0].delta.delta);
});

// ---------------------------------------------------------------- API: 그래프 값 = 표 = CSV
function fakeRes() {
  return {
    status: 0, headers: null, body: "",
    writeHead(s, h) { this.status = s; this.headers = h; },
    end(b) { this.body = String(b ?? ""); },
  };
}
const jsonFn = (res, data, status = 200) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(data)); };
function apiWith(stores) {
  const statsData = { get: async (id) => stores[id], version: () => 7 };
  const stations = async () => Object.keys(stores).map((id) => ({ station_id: id, station_name: `지점${id}`, region: "테스트", enabled: true }));
  return createStatsApi({ statsData, stations, officialDate: () => "2026-10-09", json: jsonFn });
}
function parseCsv(text) {
  const lines = text.replace(/^\uFEFF/, "").trim().split("\n").filter((l) => !l.startsWith("#"));
  return lines.map((l) => l.split(","));
}
test("API: 연도별 비교의 그래프 값·표·CSV 가 같다", async () => {
  const s = buildDailyStore("108", rowsFor("1990-01-01", "2026-10-09", flat((d) => ({ avg_temperature: 10 + (+d.slice(0, 4) % 7) / 10, precipitation: d.slice(8) === "07" ? 3.3 : null }))));
  const api = apiWith({ 108: s });
  for (const metric of ["avg_temp", "rain_total", "period_max"]) {
    const q = `/api/stats/yearly?station=108&period=month:5&metric=${metric}&from=1990&to=2026`;
    const r1 = fakeRes();
    assert.equal(await api({ method: "GET" }, r1, new URL(q, "http://x")), true);
    const j = JSON.parse(r1.body);
    assert.equal(r1.status, 200);
    const r2 = fakeRes();
    await api({ method: "GET" }, r2, new URL(q + "&format=csv", "http://x"));
    assert.match(r2.headers["content-type"], /text\/csv/);
    assert.match(r2.headers["content-disposition"], /weather-stats-yearly-108/);
    const csv = parseCsv(r2.body);
    assert.deepEqual(csv[0], j.table.columns.map((c) => c.label));
    const vi = j.table.columns.findIndex((c) => c.key === "value");
    j.rows.forEach((row, i) => {
      assert.equal(j.table.rows[i].value, row.value); // 표 = 그래프 점
      assert.equal(csv[i + 1][vi], row.value == null ? "" : String(row.value)); // CSV = 표
    });
  }
});
test("API: 지역 비교 CSV 와 표가 같고, 잘못된 입력은 400", async () => {
  const mk = (id, t) => buildDailyStore(id, rowsFor("1990-01-01", "2026-10-09", flat({ avg_temperature: t })));
  const api = apiWith({ 108: mk("108", 12), 159: mk("159", 15) });
  for (const view of ["period", "monthly", "yearly"]) {
    const q = `/api/stats/region?stations=108,159&view=${view}&period=season:summer&metric=avg_temp`;
    const r1 = fakeRes();
    await api({ method: "GET" }, r1, new URL(q, "http://x"));
    assert.equal(r1.status, 200, view);
    const j = JSON.parse(r1.body);
    const r2 = fakeRes();
    await api({ method: "GET" }, r2, new URL(q + "&format=csv", "http://x"));
    const csv = parseCsv(r2.body);
    assert.equal(csv.length - 1, j.table.rows.length);
    j.table.rows.forEach((row, i) => j.table.columns.forEach((c, k) => assert.equal(csv[i + 1][k], row[c.key] == null ? "" : String(row[c.key]))));
  }
  for (const q of ["/api/stats/region?stations=108", "/api/stats/region?stations=108,159,1,2,3", "/api/stats/yearly?station=999", "/api/stats/yearly?station=108&period=month:13", "/api/stats/yearly?station=108&from=2030", "/api/stats/region?stations=108,159&view=x"]) {
    const r = fakeRes();
    await api({ method: "GET" }, r, new URL(q, "http://x"));
    assert.equal(r.status, 400, q);
  }
  const r = fakeRes();
  await api({ method: "POST" }, r, new URL("/api/stats/yearly", "http://x"));
  assert.equal(r.status, 405);
  assert.equal(await api({ method: "GET" }, fakeRes(), new URL("/api/stats/nope", "http://x")), false);
});

test("CSV: 쉼표·따옴표는 감싸고 BOM·설명 줄을 붙인다", () => {
  const t = toCsv({ columns: [{ key: "a", label: "가,나" }, { key: "b", label: "b" }], rows: [{ a: 'x"y', b: null }] }, ["설명"]);
  assert.equal(t, '\uFEFF# 설명\n"가,나",b\n"x""y",\n');
});

test("캐시: 저장(invalidate)하면 그 지점을 다시 읽고 version 이 오른다", async () => {
  let calls = 0;
  let temp = 10;
  const data = createStatsData({ loadRows: async () => { calls++; return rowsFor("2025-01-01", "2025-01-31", flat({ avg_temperature: temp })); } });
  const s1 = await data.get("108");
  await data.get("108");
  assert.equal(calls, 1);
  const v = data.version();
  temp = 20;
  data.invalidate(["108"]);
  assert.ok(data.version() > v);
  const s2 = await data.get("108");
  assert.equal(calls, 2);
  assert.equal(aggregate(s1, "avg_temp", { start: "2025-01-01", end: "2025-01-31" }).value, 10);
  assert.equal(aggregate(s2, "avg_temp", { start: "2025-01-01", end: "2025-01-31" }).value, 20);
  // 동시에 여러 요청이 와도 한 번만 읽는다
  data.invalidate();
  await Promise.all([data.get("108"), data.get("108"), data.get("108")]);
  assert.equal(calls, 3);
});

// ---------------------------------------------------------------- 연도별 비교: 기준 연대·연대별 평균(1970~ 자료 확대 반영)
// 합성 자료: 연대마다 5월 평균기온이 다르다(1970s 8℃, 1980s 9℃, 1990s 10℃, 2000s 11℃, 2010s 12℃, 2020s 13℃)
const decadeTemp = (y) => 8 + Math.floor((y - 1970) / 10);
const store70 = (gapYears = []) => buildDailyStore("1", rowsFor("1970-01-01", "2026-10-09", (d) => (gapYears.includes(+d.slice(0, 4)) && d.slice(5, 7) === "05" && (d.slice(8) === "10" || d.slice(8) === "11") ? null : flat({ avg_temperature: decadeTemp(+d.slice(0, 4)) })(d))));
const AS_OF = "2026-10-09";
const MAY = parsePeriod("month:5");

test("연도별 비교: 1970~2026 이면 기준은 1970년대, 연대별 평균은 1970s~2020s(2020s 진행 중)", () => {
  const y = yearlyCompare(store70(), "avg_temp", MAY, { fromYear: 1970, toYear: 2026, asOf: AS_OF });
  assert.equal(y.delta.available, true);
  assert.deepEqual([y.delta.baseline.from, y.delta.baseline.to, y.delta.baseline.label, y.delta.baseline.n], [1970, 1979, "1970년대", 10]);
  assert.equal(y.delta.baseline.mean, 8);
  assert.deepEqual([y.delta.recent.from, y.delta.recent.to], [2017, 2026]); // 5월은 2026년에 끝남
  assert.equal(y.delta.recent.mean, 12.7); // 2017~2019 12℃ ×3, 2020~2026 13℃ ×7
  assert.equal(y.delta.delta, 4.7);
  assert.deepEqual(y.decadeMeans.map((d) => [d.decade, d.mean, d.n, d.status]), [
    [1970, 8, 10, "complete"], [1980, 9, 10, "complete"], [1990, 10, 10, "complete"], [2000, 11, 10, "complete"], [2010, 12, 10, "complete"], [2020, 13, 7, "ongoing"],
  ]);
  // 5월은 2026년에 끝났으므로 2020s 는 7개 해(2020~2026) — 연대가 아직 안 끝났으므로 진행 중
  assert.match(y.text.join(" "), /1970~1979년 평균\(8℃\)/);
});

test("연도별 비교: 진행 중인 달이면 마지막 연대는 '진행 중'", () => {
  const y = yearlyCompare(store70(), "avg_temp", parsePeriod("month:10"), { fromYear: 1970, toYear: 2026, asOf: AS_OF });
  const last = y.decadeMeans[y.decadeMeans.length - 1];
  assert.deepEqual([last.decade, last.status, last.n, last.rangeTo], [2020, "ongoing", 6, 2026]); // 2020~2025 의 6개 해(2026 은 10월이 진행 중이라 값 없음)
});

test("연도별 비교: 시작 연도를 1990 으로 고르면 기준은 1990년대(예전과 같은 값)", () => {
  const y = yearlyCompare(store70(), "avg_temp", MAY, { fromYear: 1990, toYear: 2026, asOf: AS_OF });
  assert.deepEqual([y.delta.baseline.from, y.delta.baseline.to], [1990, 1999]);
  assert.equal(y.delta.baseline.mean, 10);
  assert.deepEqual(y.decadeMeans.map((d) => d.decade), [1990, 2000, 2010, 2020]);
  // 예전 호출(range 없음: 지역별·질문 카드)은 1990~1999 고정 그대로
  const legacy = decadeDelta(getMetric("avg_temp"), yearRows(store70(), "avg_temp", MAY, 1970, 2026, AS_OF));
  assert.deepEqual([legacy.baseline.from, legacy.baseline.to, legacy.baseline.mean], [1990, 1999, 10]);
});

test("연도별 비교: 1970년대에 온전한 해가 8개 미만이면 다음 연대(1980년대)를 기준으로", () => {
  // 1972~1974 의 5월에 2일 결측 → 1970s 온전한 해 7개
  const y = yearlyCompare(store70([1972, 1973, 1974]), "avg_temp", MAY, { fromYear: 1970, toYear: 2026, asOf: AS_OF });
  assert.deepEqual([y.delta.baseline.from, y.delta.baseline.n, y.delta.baseline.mean], [1980, 10, 9]);
  const d70 = y.decadeMeans.find((d) => d.decade === 1970);
  assert.deepEqual([d70.n, d70.status, d70.mean], [7, "partial", 8]); // 자료 부족 연대는 평균을 내되 partial 로 표시
});

test("연도별 비교: 조회 범위가 연대 일부만 덮으면 그 연대는 기준이 아니고 partial", () => {
  const y = yearlyCompare(store70(), "avg_temp", MAY, { fromYear: 1995, toYear: 2026, asOf: AS_OF });
  assert.deepEqual([y.delta.baseline.from, y.delta.baseline.to], [2000, 2009]); // 1990s 는 범위 안 5개 해뿐(<8)
  assert.deepEqual([y.decadeMeans[0].decade, y.decadeMeans[0].n, y.decadeMeans[0].status], [1990, 5, "partial"]);
  // 기준 연대가 최근 10개 연도와 겹치면 비교하지 않음
  const o = yearlyCompare(store70(), "avg_temp", MAY, { fromYear: 2015, toYear: 2026, asOf: AS_OF });
  assert.equal(o.delta.available, false);
  assert.equal(o.delta.baseline.from, 2010); // 8개 이상인 연대가 없으면 범위의 가장 이른 연대를 이유 표시용으로 씀
  assert.match(o.delta.reason, /겹쳐/);
});

test("decadeMeans: 온전한 해가 없는 연대는 mean=null", () => {
  const s = buildDailyStore("9", rowsFor("1980-01-01", "2026-10-09", flat()));
  const rows = yearRows(s, "avg_temp", MAY, 1970, 2026, AS_OF);
  const dm = decadeMeans(getMetric("avg_temp"), rows, { lastEnded: 2026 });
  assert.deepEqual([dm[0].decade, dm[0].mean, dm[0].n], [1970, null, 0]);
});

test("API: 연도별 비교 응답에 decadeMeans 추가, 기존 필드(rows·summary·delta·table) 유지, 겹쳐보기는 영향 없음", async () => {
  const api = apiWith({ 108: store70() });
  const r = fakeRes();
  await api({ method: "GET" }, r, new URL("/api/stats/yearly?station=108&period=month:5&metric=avg_temp&from=1970&to=2026", "http://x"));
  const j = JSON.parse(r.body);
  for (const k of ["rows", "summary", "delta", "ongoing", "text", "table", "metric", "period"]) assert.ok(k in j, k);
  assert.equal(j.delta.baseline.from, 1970);
  assert.equal(j.decadeMeans.length, 6);
  // 시작 연도를 안 주면 예전처럼 1990 (inal 프록시 호환)
  const r2 = fakeRes();
  await api({ method: "GET" }, r2, new URL("/api/stats/yearly?station=108&period=month:5&metric=avg_temp", "http://x"));
  assert.equal(JSON.parse(r2.body).fromYear, 1990);
  assert.equal(JSON.parse(r2.body).delta.baseline.from, 1990);
  const r3 = fakeRes();
  await api({ method: "GET" }, r3, new URL("/api/stats/overlay?station=108&period=month:5&metric=avg_temp&years=1975,2020", "http://x"));
  assert.equal(r3.status, 200);
  assert.ok(!("decadeMeans" in JSON.parse(r3.body)));
});
