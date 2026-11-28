import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDailyStore } from "../stats-engine.mjs";
import { seasonStory } from "../weather-context-engine.mjs";
import { seasonMeaning, meaningHistory, doyLabel, dayOfYear, MEANING_KIND } from "../season-meaning.mjs";
import { seasonDates, shiftDate } from "../season-calendar.mjs";

const span = (a, b) => {
  const out = [];
  for (let d = a; d <= b; d = shiftDate(d, 1)) out.push(d);
  return out;
};
// f(date) → { avg, max?, min?, snow? }
const store = (from, to, f) =>
  buildDailyStore(
    "108",
    span(from, to).map((d) => {
      const v = f(d);
      return {
        observation_date: d,
        avg_temperature: v.avg,
        max_temperature: v.max ?? v.avg + 5,
        min_temperature: v.min ?? v.avg - 5,
        precipitation: 0,
        max_new_snow: v.snow ?? null,
        max_snow_depth: null,
      };
    }),
  );
const today = "2026-11-28";

test("meteorological winter start: last day the 9-day mean is ≥5℃, +1, compared with 입동", () => {
  const ipdong = seasonDates(2024)["입동"];
  const cross = "2024-11-25";
  const d = store("2024-09-01", "2025-03-31", (x) => ({ avg: x < cross ? 12 : 0 }));
  const m = seasonMeaning({ daily: d, today, year: 2024, name: "입동" });
  // 9일 이동평균(±4일)이 5℃ 아래로 내려가는 첫날: 교차일 −4일 전후에서 평균 계산
  assert.equal(m.kind, "season");
  assert.equal(m.status, "fails");
  assert.ok(m.start > ipdong);
  assert.equal(m.lag, (Date.parse(m.start) - Date.parse(ipdong)) / 864e5);
  assert.match(m.headline, /입동보다 \d+일 늦게/);
  assert.equal(m.start, "2024-11-26"); // 9일 중 6일이 0℃가 되는 첫날(평균 4℃)
  const early = store("2024-09-01", "2025-03-31", (x) => ({ avg: x < "2024-10-20" ? 12 : 0 }));
  assert.equal(seasonMeaning({ daily: early, today, year: 2024, name: "입동" }).status, "holds");
});

test("current year season check is pending until the window closes; a relapse after the term fails at once", () => {
  const d = store("2026-09-01", "2026-11-27", (x) => ({ avg: x < "2026-10-25" ? 12 : 0 }));
  const m = seasonMeaning({ daily: d, today, year: 2026, name: "입동" });
  assert.equal(m.status, "pending");
  assert.match(m.headline, /아직 판정 전/);
  const relapse = store("2026-09-01", "2026-11-27", (x) => ({
    avg: x < "2026-10-25" || (x >= "2026-11-12" && x < "2026-11-18") ? 12 : 0,
  }));
  const r = seasonMeaning({ daily: relapse, today, year: 2026, name: "입동" });
  assert.equal(r.status, "fails");
  assert.equal(r.provisional, true);
});

test("소한·대한 compares ±3-day means; the name holds only when 대한 is colder", () => {
  const t = seasonDates(2023);
  const d = store("2022-12-01", "2023-02-28", (x) => ({
    avg: Math.abs(Date.parse(x) - Date.parse(t["대한"])) <= 3 * 864e5 ? -6 : -2,
  }));
  const big = seasonMeaning({ daily: d, today, year: 2023, name: "대한" });
  assert.equal(big.status, "holds");
  assert.equal(big.diff, -4);
  assert.match(big.headline, /대한\(-6\.0℃\)이 소한\(-2\.0℃\)보다 4\.0℃ 더 추웠어요/);
  assert.deepEqual(seasonMeaning({ daily: d, today, year: 2023, name: "소한" }).diff, -4);
  const warm = store("2022-12-01", "2023-02-28", () => ({ avg: 0 }));
  assert.equal(seasonMeaning({ daily: warm, today, year: 2023, name: "대한" }).status, "fails");
});

test("처서 counts ≥30℃ days after the term to Sep 30; missing days are not zero", () => {
  const t = seasonDates(2022)["처서"];
  const hot = store("2022-07-01", "2022-10-31", (x) => ({ avg: 25, max: x === "2022-09-03" || x === "2022-09-04" ? 31 : 28 }));
  const m = seasonMeaning({ daily: hot, today, year: 2022, name: "처서" });
  assert.equal(m.status, "fails");
  assert.equal(m.after.hot, 2);
  const cool = store("2022-07-01", "2022-10-31", (x) => ({ avg: 25, max: x < t ? 32 : 28 }));
  const c = seasonMeaning({ daily: cool, today, year: 2022, name: "처서" });
  assert.equal(c.status, "holds");
  assert.equal(c.before.hot, 15);
  const gappy = store("2022-07-01", "2022-10-31", (x) =>
    x > t && x < "2022-09-20" ? { avg: null, max: NaN, min: NaN } : { avg: 25, max: 28 },
  );
  assert.equal(seasonMeaning({ daily: gappy, today, year: 2022, name: "처서" }).status, "unavailable");
});

test("한로 uses first min ≤3℃, 상강 first min ≤0℃; holds when it comes by term + 7 days", () => {
  const t = seasonDates(2021);
  const d = store("2021-09-01", "2022-02-28", (x) => ({ avg: 10, min: x >= "2021-10-12" ? (x >= "2021-11-20" ? -1 : 2) : 8 }));
  const h = seasonMeaning({ daily: d, today, year: 2021, name: "한로" });
  assert.equal(h.first, "2021-10-12");
  assert.equal(h.status, t["한로"] >= "2021-10-05" ? "holds" : "fails");
  const s = seasonMeaning({ daily: d, today, year: 2021, name: "상강" });
  assert.equal(s.first, "2021-11-20");
  assert.equal(s.status, "fails");
  assert.equal(s.other.first, "2021-10-12");
});

test("소설 snow within ±7 days; 경칩 thaw = day after the last ≤0℃ daily mean; 복날 rank", () => {
  const t = seasonDates(2020);
  const snow = store("2020-10-01", "2021-03-31", (x) => ({ avg: 2, snow: x === shiftDate(t["소설"], 3) ? 1.2 : null }));
  const s = seasonMeaning({ daily: snow, today, year: 2020, name: "소설" });
  assert.equal(s.status, "holds");
  assert.equal(s.firstSnow, shiftDate(t["소설"], 3));
  const thaw = store("2019-12-01", "2020-04-30", (x) => ({ avg: x <= "2020-02-20" ? -1 : 3 }));
  const k = seasonMeaning({ daily: thaw, today, year: 2020, name: "경칩" });
  assert.equal(k.settle, "2020-02-21");
  assert.equal(k.status, "holds");
  const late = store("2019-12-01", "2020-04-30", (x) => ({ avg: x === "2020-03-20" ? -0.5 : 3 }));
  assert.equal(seasonMeaning({ daily: late, today, year: 2020, name: "경칩" }).status, "fails");
  const summer = store("2020-06-01", "2020-09-30", (x) => ({ avg: 25, max: x === t["중복"] ? 35 : 29 }));
  const b = seasonMeaning({ daily: summer, today, year: 2020, name: "중복" });
  assert.equal(b.rank, 1);
  assert.equal(b.status, "holds");
  const c = seasonMeaning({ daily: summer, today, year: 2020, name: "초복" });
  assert.equal(c.rank, 2); // 같은 29℃ 여러 날은 같은 순위
  assert.equal(c.status, "holds");
});

test("terms without a testable claim keep the generic view; history counts 1970s vs recent 10 years", () => {
  assert.equal(MEANING_KIND["춘분"], undefined);
  const d = store("1970-01-01", "2025-12-31", () => ({ avg: 0, max: 29 }));
  const none = seasonStory({ daily: d, today, year: 2025, name: "춘분" });
  assert.equal(none.meaningHistory, null);
  assert.equal(none.selected.meaning.kind, null);
  const s = seasonStory({ daily: d, today, year: 2025, name: "대한" });
  assert.equal(s.meaningHistory.years, 56);
  assert.equal(s.meaningHistory.holds, 0); // 소한=대한 → 무승부는 맞음 아님
  assert.equal(s.meaningHistory.early.from, 1970);
  assert.equal(s.meaningHistory.early.to, 1979);
  assert.equal(s.meaningHistory.recent.from, 2016);
  assert.equal(s.points.length, 56);
  assert.ok(s.points.every((p) => p.meaning.status === "fails"));
  // 기존 필드 유지
  assert.ok("meanDiff" in s.history && "adjacent" in s.selected);
});

test("date helpers", () => {
  assert.equal(doyLabel(0), "1월 1일");
  assert.equal(doyLabel(365), "다음 해 1월 1일");
  assert.equal(doyLabel(-1), "전년 12월 31일");
  assert.equal(dayOfYear("2025-01-20", 2024), 385);
  assert.equal(meaningHistory("춘분", [], 1970, 2025), null);
});
