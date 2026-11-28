// 명절·기념일 전용 질문 + 수능일(학력고사) 합친 계열 시험 — 손으로 확인할 수 있는 작은 합성 자료(운영 관측값 아님).
import test from "node:test";
import assert from "node:assert/strict";
import { buildDailyStore } from "../stats-engine.mjs";
import { seriesOf, seriesName } from "../date-series-api.mjs";
import { holidayProfileOf, moonClass, holidayAnalysis } from "../date-holiday-engine.mjs";
import { seedRows } from "../calendar-events.mjs";

const ctx = (o = {}) => ({ today: "2026-11-28", dailyFrom: "1970-01-01", dailyLast: "2026-11-27", hourlyFrom: "1990-01-01", hourlyLast: null, ...o });
const day = (date, { max = 5, min = -3, avg = 1, rain = 0, snow = 0, sun = 6 } = {}) => ({
  observation_date: date, avg_temperature: avg, max_temperature: max, min_temperature: min, precipitation: rain, max_new_snow: snow, sunshine: sun, avg_humidity: 60, avg_wind_speed: 2,
});

test("이름으로 전용 질문을 고른다(모르면 generic)", () => {
  assert.equal(holidayProfileOf("설날"), "seollal");
  assert.equal(holidayProfileOf("추석"), "chuseok");
  assert.equal(holidayProfileOf("크리스마스"), "christmas");
  assert.equal(holidayProfileOf("어버이날"), "generic");
});

test("추석 보름달 어림: 비 → rain, 비 없음+일조 6시간 이상 → clear, 미만 → cloudy, 일조 없음 → dry", () => {
  assert.equal(moonClass({ rain: 3, sun: 9 }), "rain");
  assert.equal(moonClass({ rain: 0, sun: 6 }), "clear");
  assert.equal(moonClass({ rain: 0, sun: 5.9 }), "cloudy");
  assert.equal(moonClass({ rain: 0, sun: null }), "dry");
  assert.equal(moonClass({ rain: null, sun: 8 }), null);
});

// 설날: 2022-02-01, 2023-01-22, 2024-02-10 (음력 1/1)
function seollalStore() {
  const rows = [
    // 2022 설(2.1): 전날 눈, 연휴 최저 -12 → 눈·한파
    day("2022-01-31", { min: -12, snow: 4, rain: 2 }), day("2022-02-01", { min: -8 }), day("2022-02-02", { min: -5 }),
    // 2023 설(1.22): 비, 최저 -3
    day("2023-01-21", { min: -3, rain: 5 }), day("2023-01-22", { min: -2 }), day("2023-01-23", { min: -1 }),
    // 2024 설(2.10): 맑음, 영상
    day("2024-02-09", { min: 1 }), day("2024-02-10", { min: 2 }), day("2024-02-11", { min: 3 }),
  ];
  return buildDailyStore("108", rows);
}
test("설날: 연휴(전날~다음날) 눈·비와 한파를 해마다 세고, 설날 이름의 점만 쓴다", () => {
  const store = seollalStore();
  const r = seriesOf({ events: seedRows(), store, ctx: ctx(), kind: "holiday", label: "설날", fromYear: 2022, toYear: 2024 });
  assert.equal(r.points.every((p) => p.label === "설날"), true);
  const h = r.holiday;
  assert.equal(h.profile, "seollal");
  const q = Object.fromEntries(h.questions.map((x) => [x.id, x]));
  assert.deepEqual([q.travel.k, q.travel.n], [2, 3]); // 2022 눈·비, 2023 비
  assert.deepEqual(q.travel.extra.snowYears, [2022]);
  assert.deepEqual(q.travel.extra.rainYears, [2023]);
  assert.deepEqual([q.cold.k, q.cold.n], [1, 3]);
  assert.deepEqual(q.cold.years, [2022]);
  assert.match(q.cold.notable[0].text, /2022년.*-12\.0℃/);
  assert.equal(h.rows[0].lunarShort, "음1.1");
  assert.deepEqual(h.rows.map((x) => x.chartClass), ["coldwave", "cold", "mild"]);
  assert.deepEqual(h.rows.map((x) => x.chartValue), [-12, -3, 1]);
  assert.equal(h.rows[0].from, "2022-01-31");
  assert.equal(h.rows[0].to, "2022-02-02");
});

test("명절 전체(이름 없음)도 설날·추석을 한 계열로 섞어 계산하지 않고 이름별 패널을 준다", () => {
  const store = seollalStore();
  const r = seriesOf({ events: seedRows(), store, ctx: ctx(), kind: "holiday", fromYear: 2022, toYear: 2024 });
  assert.equal(r.holiday, null); // 이름이 둘 이상이면 단일 패널 없음
  assert.deepEqual(r.holidays.map((x) => x.label).sort(), ["설날", "추석"]);
  const seol = r.holidays.find((x) => x.label === "설날");
  assert.equal(seol.years.total, 3);
});

test("연휴 중 하루가 관측 없음이면 '안 왔다'로 세지 않고 모름(표본에서 제외)", () => {
  const rows = [day("2024-02-09", { min: 1 }), day("2024-02-10", { min: 2 })]; // 다음날 행 없음
  const store = buildDailyStore("108", rows);
  const r = seriesOf({ events: seedRows(), store, ctx: ctx(), kind: "holiday", label: "설날", fromYear: 2024, toYear: 2024 });
  const q = r.holiday.questions.find((x) => x.id === "travel");
  assert.deepEqual([q.k, q.n], [0, 0]);
  assert.deepEqual(q.unknownYears, [2024]);
});

test("추석: 보름달 어림·연휴 비·늦더위", () => {
  // 추석: 2022-09-10, 2023-09-29, 2024-09-17
  const rows = [
    day("2022-09-09", { max: 28 }), day("2022-09-10", { max: 31, sun: 10 }), day("2022-09-11", { max: 29 }),
    day("2023-09-28", { max: 25 }), day("2023-09-29", { max: 24, sun: 3 }), day("2023-09-30", { max: 24 }),
    day("2024-09-16", { max: 27 }), day("2024-09-17", { max: 26, rain: 12, sun: 1 }), day("2024-09-18", { max: 26 }),
  ];
  const store = buildDailyStore("108", rows);
  const r = seriesOf({ events: seedRows(), store, ctx: ctx(), kind: "holiday", label: "추석", fromYear: 2022, toYear: 2024 });
  const h = r.holiday;
  const q = Object.fromEntries(h.questions.map((x) => [x.id, x]));
  assert.deepEqual(h.rows.map((x) => x.chartClass), ["clear", "cloudy", "rain"]);
  assert.deepEqual([q.moon.k, q.moon.n], [1, 3]);
  assert.deepEqual(q.rain.years, [2024]);
  assert.deepEqual(q.heat.years, [2022]);
  assert.match(q.heat.notable[0].text, /2022년.*31\.0℃/);
  assert.ok(h.limits.some((t) => t.includes("구름양")));
});

test("수능일(학력고사): 두 시험을 한 계열로 잇고 시험 구분(exam)을 점마다 단다", () => {
  const rows = [day("1992-12-22", { avg: 0 }), day("1993-11-16", { avg: 4 }), day("1994-11-23", { avg: 5 })];
  const store = buildDailyStore("108", rows);
  const r = seriesOf({ events: seedRows(), store, ctx: ctx(), kind: "suneung", fromYear: 1990, toYear: 1994 });
  const ex = r.points.map((p) => [p.solarDate, p.exam]);
  assert.deepEqual(ex.filter(([d]) => ["1992-12-22", "1993-11-16", "1994-11-23"].includes(d)), [["1992-12-22", "학력고사"], ["1993-11-16", "수능"], ["1994-11-23", "수능"]]);
  assert.equal(r.series.name, "수능일(학력고사)");
  assert.equal(r.series.kindLabel, "수능일(학력고사)");
  assert.ok(r.series.exams.hakryeok >= 2 && r.series.exams.suneung >= 2);
  // 날짜 오름차순으로 이어진다
  const dates = r.points.map((p) => p.solarDate);
  assert.deepEqual(dates, dates.slice().sort());
  // 기존 종류 요청은 그대로(학력고사만)
  const hk = seriesOf({ events: seedRows(), store, ctx: ctx(), kind: "hakryeok", fromYear: 1990, toYear: 1994 });
  assert.equal(hk.points.every((p) => p.exam === "학력고사"), true);
  assert.equal(hk.series.exams, undefined);
});

test("generic(전용 질문 없는 이름): 기본 질문과 안내 문구", () => {
  const store = seollalStore();
  const pts = [{ year: 2023, solarDate: "2023-01-22", dateStatus: "ok", rowPresent: true, lunarText: null, values: {}, vsRecent: { delta_avg: -1 }, label: "어버이날" }];
  const h = holidayAnalysis({ label: "어버이날", points: pts, store, ctx: ctx(), fromYear: 2023, toYear: 2023 });
  assert.equal(h.specific, false);
  assert.match(h.subtitle, /전용 질문이 아직 없어/);
  assert.deepEqual(h.questions.map((x) => x.id), ["precip", "vsrecent"]);
  assert.equal(seriesName("holiday", null), "명절·기념일");
});
