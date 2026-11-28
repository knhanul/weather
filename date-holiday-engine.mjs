// 명절·기념일 전용 질문(설날·추석·크리스마스 …) — '날짜로 보는 날씨 › 특정일 › 명절·기념일' 에서 쓴다.
// 왜 만들었나: 명절·기념일 화면이 수능일과 같은 '직전 7일보다 추웠나' 한 가지만 보여 줘서 명절과 상관없는 정보였다.
// 명절마다 사람들이 정말 궁금해하는 질문(설날 귀성길 눈·비/한파, 추석 보름달·늦더위, 크리스마스 눈)에 해마다 '예/아니오'로 답하고
// 'N/전체 해' · 눈에 띄는 해 · 해마다 그래프 값을 한 번에 준다. 계산은 이 파일 하나이고 화면·CSV 는 그대로 받아 쓴다.
//
// 지키는 규칙
//  - 서로 다른 명절을 한 묶음으로 섞지 않는다(seriesOf 가 이름별로 따로 부른다).
//  - 값 = 공식 일자료(ASOS 일자료) 뿐. 주변 날짜를 '연휴'로 묶을 때도 전날·당일·다음날 3일의 실제 행만 쓴다.
//  - 자료가 없으면 0 으로 세지 않는다: 예/아니오는 '확실할 때만' 센다(예: 하루라도 비가 온 게 확인되면 '비 옴',
//    3일이 모두 관측돼야 '비 안 옴'). 모르는 해는 표본(n)에서 빼고 unknownYears 로 남긴다.
//  - 일자료에는 구름양이 없다. 보름달은 '비 안 옴 + 그날 일조시간(낮 동안)' 으로 어림한다 — 한계를 화면에 그대로 적는다.
import { ymdToDn, dnToYmd } from "./stats-engine.mjs";
import { dailyYear } from "./date-weather-engine.mjs";

export const HOLIDAY_VERSION = "date-holiday.2026-11-28.v1";
export const HOLIDAY_RULES = { coldWave: -10, lateHeat: 30, rain: 0.1, clearSunHours: 6, holidayDays: [-1, 0, 1] };

const fin = (v) => (Number.isFinite(v) ? v : null);
const r1 = (v) => (v == null ? null : Math.round(v * 10) / 10);

// 이름으로 어떤 전용 질문을 쓸지 정한다. 모르는 이름은 generic(기본 질문) 이고 화면에 그렇게 밝힌다.
export function holidayProfileOf(label) {
  const s = String(label || "").replace(/\s+/g, "");
  if (/^(설날|설|구정|설연휴)$/.test(s)) return "seollal";
  if (/(추석|한가위)/.test(s)) return "chuseok";
  if (/(크리스마스|성탄)/.test(s)) return "christmas";
  return "generic";
}

const lunarShort = (p) => {
  const m = /(윤)?\s*(\d+)월\s*(\d+)일/.exec(p.lunarText || "");
  return m ? `음${m[1] ? "윤" : ""}${m[2]}.${m[3]}` : null;
};
const ymdMD = (ymd) => `${+ymd.slice(5, 7)}.${+ymd.slice(8, 10)}`;

// 한 해의 연휴(전날~다음날) 3일 값
function windowDays(store, ctx, solarDate, year) {
  const dn = ymdToDn(solarDate);
  return HOLIDAY_RULES.holidayDays.map((off) => {
    const ymd = dnToYmd(dn + off);
    const d = dailyYear(store, { referenceYear: year, solarDate: ymd, status: "ok", lunarDate: null, isLeapMonth: false, lunarText: null }, ctx);
    const ok = d.dateStatus === "ok" && d.rowPresent;
    return { off, ymd, ok, v: ok ? d.values : {} };
  });
}
const pick = (days, f) => days.map((d) => ({ off: d.off, ymd: d.ymd, value: d.ok ? fin(d.v[f]) : null }));
const wetOf = (v) => (fin(v.rain) != null && v.rain >= HOLIDAY_RULES.rain) || (fin(v.nsnow) != null && v.nsnow > 0);
const snowOf = (v) => fin(v.nsnow) != null && v.nsnow > 0;
// 3일 중 '확실한' 예/아니오: 하나라도 해당이 확인되면 true, 3일이 모두 확인된 아니오면 false, 나머지는 null(모름)
function anyOf(days, test, known) {
  let unknown = 0;
  for (const d of days) {
    if (!d.ok || !known(d.v)) { unknown++; continue; }
    if (test(d.v)) return true;
  }
  return unknown === 0 ? false : null;
}
const known = {
  precip: (v) => fin(v.rain) != null,
  snow: (v) => fin(v.nsnow) != null,
  min: (v) => fin(v.min) != null,
  max: (v) => fin(v.max) != null,
};

const MOON = {
  clear: { id: "clear", label: "맑음(비 없음·일조 6시간 이상)", color: "#d9a400" },
  cloudy: { id: "cloudy", label: "구름 많음(비 없음·일조 6시간 미만)", color: "#94a3b8" },
  rain: { id: "rain", label: "비 옴", color: "#1d4ed8" },
  dry: { id: "dry", label: "비 없음(일조 자료 없음)", color: "#cbd5e1" },
};

// 추석 보름달 어림: 비 → rain / 비 없음 + 일조 자료 → clear·cloudy / 비 없음 + 일조 없음 → dry(맑은지 모름 — 센다면 표본에서 뺀다)
export function moonClass(v) {
  if (fin(v.rain) == null) return null;
  if (v.rain >= HOLIDAY_RULES.rain) return "rain";
  if (fin(v.sun) == null) return "dry";
  return v.sun >= HOLIDAY_RULES.clearSunHours ? "clear" : "cloudy";
}

// 점 하나(그해 명절)에 대한 낱개 판정 — 질문마다 이 값을 센다
export function holidayPointFacts(p, store, ctx) {
  const days = windowDays(store, ctx, p.solarDate, p.year);
  const day = days.find((d) => d.off === 0);
  const dv = day.ok ? day.v : {};
  const mins = pick(days, "min").map((x) => x.value).filter((x) => x != null);
  const maxs = pick(days, "max").map((x) => x.value).filter((x) => x != null);
  const wetDays = days.filter((d) => d.ok && wetOf(d.v));
  const snowDays = days.filter((d) => d.ok && snowOf(d.v));
  const minMin = mins.length ? Math.min(...mins) : null;
  const maxMax = maxs.length ? Math.max(...maxs) : null;
  const coldWave = minMin != null && minMin <= HOLIDAY_RULES.coldWave ? true : anyOf(days, () => false, known.min);
  const lateHeat = maxMax != null && maxMax >= HOLIDAY_RULES.lateHeat ? true : anyOf(days, () => false, known.max);
  const travelWet = wetDays.length ? true : anyOf(days, () => false, known.precip);
  const travelSnow = snowDays.length ? true : anyOf(days, () => false, known.snow);
  return {
    year: p.year,
    solarDate: p.solarDate,
    lunarText: p.lunarText || null,
    lunarShort: lunarShort(p),
    from: days[0].ymd, to: days[days.length - 1].ymd,
    daysWithData: days.filter((d) => d.ok).length,
    minMin: r1(minMin), maxMax: r1(maxMax),
    day: { avg: r1(fin(dv.avg)), max: r1(fin(dv.max)), min: r1(fin(dv.min)), rain: r1(fin(dv.rain)), nsnow: r1(fin(dv.nsnow)), sun: r1(fin(dv.sun)) },
    dayOk: day.ok,
    snowDays: snowDays.map((d) => d.ymd),
    rainDays: days.filter((d) => d.ok && fin(d.v.rain) != null && d.v.rain >= HOLIDAY_RULES.rain && !snowOf(d.v)).map((d) => d.ymd),
    travelWet, travelSnow, coldWave, lateHeat,
    precipDay: day.ok && known.precip(dv) ? wetOf(dv) : day.ok && known.snow(dv) && snowOf(dv) ? true : null,
    whiteDay: day.ok && known.snow(dv) ? snowOf(dv) : null,
    coldDay: day.ok && known.min(dv) ? dv.min <= HOLIDAY_RULES.coldWave : null,
    moon: day.ok ? moonClass(dv) : null,
    coldVsRecent: p.vsRecent && p.vsRecent.delta_avg != null ? p.vsRecent.delta_avg < 0 : null,
  };
}

const share = (k, n) => (n ? (k / n) * 100 : null);
// 질문 하나: facts 에서 flag(f) 가 true/false/null 인 해를 센다
function question(id, text, facts, flag, { yes, extra = null, notable = [] } = {}, win) {
  const have = facts.filter((f) => flag(f) === true || flag(f) === false);
  const hit = have.filter((f) => flag(f) === true);
  const unknown = facts.filter((f) => flag(f) == null).map((f) => f.year);
  const recent = have.filter((f) => f.year >= win.recentFrom);
  const before = have.filter((f) => f.year < win.recentFrom);
  const cnt = (a) => ({ k: a.filter((f) => flag(f) === true).length, n: a.length });
  return {
    id, question: text, yes,
    k: hit.length, n: have.length, share: share(hit.length, have.length),
    years: hit.map((f) => f.year), unknownYears: unknown,
    trend: { recentFrom: win.recentFrom, recent: cnt(recent), before: cnt(before) },
    extra, notable,
  };
}

const PROFILES = {
  seollal: {
    title: "설 연휴, 귀성길에 눈·비가 왔을까? 한파는?",
    subtitle: "설날 전날~다음날 3일(연휴 중심)을 한 묶음으로 봅니다. 대체공휴일·앞뒤 연휴는 넣지 않습니다.",
    chart: { key: "minMin", label: "연휴(전날~다음날) 중 가장 낮은 최저기온", unit: "℃", threshold: { value: -10, label: "한파 −10℃" },
      classes: [{ id: "coldwave", label: "한파(−10℃ 이하)", color: "#1e3a8a" }, { id: "cold", label: "영하", color: "#3b82f6" }, { id: "mild", label: "영상", color: "#ea580c" }] },
  },
  chuseok: {
    title: "추석 보름달, 볼 수 있었을까? 늦더위는?",
    subtitle: "추석 당일의 비·일조시간으로 보름달을 볼 수 있었는지 어림하고, 전날~다음날 3일로 연휴 비·늦더위를 봅니다. 일자료에는 밤 구름양이 없어 어림값입니다.",
    chart: { key: "sun", label: "추석 당일 일조시간(낮)", unit: "시간", threshold: { value: HOLIDAY_RULES.clearSunHours, label: "맑음 기준 6시간" },
      classes: [MOON.clear, MOON.cloudy, MOON.rain, MOON.dry] },
  },
  christmas: {
    title: "화이트 크리스마스였을까?",
    subtitle: "크리스마스 당일 신적설(새로 쌓인 눈)이 있었는지 봅니다. 눈 관측 기록이 없는 해는 세지 않습니다.",
    chart: { key: "nsnow", label: "당일 신적설", unit: "cm", threshold: null,
      classes: [{ id: "white", label: "눈 옴", color: "#2563eb" }, { id: "wet", label: "비 옴", color: "#0e7490" }, { id: "dry", label: "눈·비 없음", color: "#cbd5e1" }] },
  },
  generic: {
    title: "그날 비나 눈이 왔을까? 그 즈음보다 추웠을까?",
    subtitle: "이 날에 맞는 전용 질문이 아직 없어 기본 질문(비·눈이 온 해, 직전 7일보다 추웠던 해)을 보여 줍니다.",
    chart: { key: "avg", label: "당일 평균기온", unit: "℃", threshold: null,
      classes: [{ id: "wet", label: "비·눈 옴", color: "#2563eb" }, { id: "dry", label: "비·눈 없음", color: "#ea580c" }] },
  },
};

const tipYear = (f) => `${f.year}년(${ymdMD(f.solarDate)})`;
const top = (arr, n = 4) => arr.slice(-n);
// 연도 목록 문구: 많으면 최근 n개만 '최근 …년 등' 으로
const yearsText = (arr, n = 6) => (arr.length > n ? `최근 ${top(arr, n).join("·")}년 등` : `${arr.join("·")}년`);

// points: seriesOf 의 점(한 이름만) → 전용 패널 자료
export function holidayAnalysis({ label, points, store, ctx, fromYear, toYear }) {
  const profile = holidayProfileOf(label);
  const P = PROFILES[profile];
  const win = { recentFrom: Math.max(fromYear, toYear - 9) };
  const all = points.filter((p) => p.dateStatus === "ok" && p.rowPresent).map((p) => holidayPointFacts(p, store, ctx));
  const questions = [];
  const Q = (id, text, flag, o) => questions.push(question(id, text, all, flag, o, win));

  if (profile === "seollal") {
    Q("travel", "귀성길(연휴)에 눈이나 비가 왔을까?", (f) => f.travelWet, { yes: "눈·비 온 해" });
    const q = questions[questions.length - 1];
    const snowYears = all.filter((f) => f.travelSnow === true).map((f) => f.year);
    const rainYears = all.filter((f) => f.travelWet === true && f.travelSnow !== true).map((f) => f.year);
    q.extra = { snowYears, rainYears };
    q.notable = [snowYears.length ? { text: `눈이 온 해 ${snowYears.length}번 — ${yearsText(snowYears)}` } : { text: "연휴에 눈이 온 해는 없습니다" }];
    Q("cold", "설 한파(연휴 최저 −10℃ 이하)가 있었을까?", (f) => f.coldWave, { yes: "한파가 있던 해" });
    const c = questions[questions.length - 1];
    const coldest = all.filter((f) => f.minMin != null).sort((a, b) => a.minMin - b.minMin)[0];
    c.notable = coldest ? [{ year: coldest.year, text: `가장 추웠던 설은 ${tipYear(coldest)} 연휴 최저 ${coldest.minMin.toFixed(1)}℃` }] : [];
    Q("vsrecent", "설날 당일은 직전 일주일보다 추웠을까?", (f) => f.coldVsRecent, { yes: "더 추웠던 해" });
  } else if (profile === "chuseok") {
    Q("moon", "추석 보름달을 볼 수 있었을까?(비 없음·일조 6시간 이상)", (f) => (f.moon == null || f.moon === "dry" ? null : f.moon === "clear"), { yes: "맑았던 해" });
    const m = questions[questions.length - 1];
    const cnt = (id) => all.filter((f) => f.moon === id).map((f) => f.year);
    m.extra = { clearYears: cnt("clear"), cloudyYears: cnt("cloudy"), rainYears: cnt("rain"), dryYears: cnt("dry") };
    m.notable = [{ text: `비가 와서 보기 어려웠던 해 ${m.extra.rainYears.length}번${m.extra.rainYears.length ? ` — ${yearsText(m.extra.rainYears)}` : ""}` }];
    Q("rain", "추석 연휴(전날~다음날)에 비가 왔을까?", (f) => f.travelWet, { yes: "비 온 해" });
    Q("heat", "추석 늦더위(연휴 최고 30℃ 이상)가 있었을까?", (f) => f.lateHeat, { yes: "늦더위가 있던 해" });
    const h = questions[questions.length - 1];
    const hottest = all.filter((f) => f.maxMax != null).sort((a, b) => b.maxMax - a.maxMax)[0];
    h.notable = hottest ? [{ year: hottest.year, text: `가장 더웠던 추석은 ${tipYear(hottest)} 연휴 최고 ${hottest.maxMax.toFixed(1)}℃` }] : [];
  } else if (profile === "christmas") {
    Q("white", "화이트 크리스마스였을까?(당일 신적설)", (f) => f.whiteDay, { yes: "눈이 온 해" });
    const w = questions[questions.length - 1];
    w.notable = [{ text: w.years.length ? `눈이 온 해 — ${yearsText(w.years, 8)}` : "눈이 온 해는 없습니다" }];
    Q("precip", "비나 눈이 왔을까?", (f) => f.precipDay, { yes: "비·눈 온 해" });
    Q("cold", "한파(최저 −10℃ 이하)였을까?", (f) => f.coldDay, { yes: "한파였던 해" });
  } else {
    Q("precip", "그날 비나 눈이 왔을까?", (f) => f.precipDay, { yes: "비·눈 온 해" });
    Q("vsrecent", "직전 일주일보다 추웠을까?", (f) => f.coldVsRecent, { yes: "더 추웠던 해" });
  }

  // 해마다 그래프 값·분류
  const rows = all.map((f) => {
    let value = null, cls = null;
    if (profile === "seollal") { value = f.minMin; cls = value == null ? null : value <= HOLIDAY_RULES.coldWave ? "coldwave" : value <= 0 ? "cold" : "mild"; }
    else if (profile === "chuseok") { value = f.day.sun; cls = f.moon; if (cls === "rain") value = value ?? 0; }
    else if (profile === "christmas") { value = f.day.nsnow; cls = f.whiteDay ? "white" : f.day.rain != null && f.day.rain >= HOLIDAY_RULES.rain ? "wet" : f.whiteDay === false ? "dry" : null; }
    else { value = f.day.avg; cls = f.precipDay == null ? null : f.precipDay ? "wet" : "dry"; }
    return { ...f, chartValue: value, chartClass: cls };
  });
  const labelOf = (cls) => P.chart.classes.find((c) => c.id === cls)?.label || null;
  for (const r of rows) r.chartClassLabel = labelOf(r.chartClass);

  const total = points.length;
  const noData = points.length - all.length;
  return {
    version: HOLIDAY_VERSION,
    label: label || null,
    profile,
    specific: profile !== "generic",
    title: P.title,
    subtitle: P.subtitle,
    rules: { ...HOLIDAY_RULES },
    window: { from: fromYear, to: toYear, recentFrom: win.recentFrom },
    years: { total, withData: all.length, noData },
    questions,
    chart: P.chart,
    rows,
    limits: profile === "chuseok"
      ? ["일자료에는 구름양(전운량)이 없어 보름달 가능성은 '비 안 옴 + 낮 일조시간 6시간 이상'으로 어림합니다(밤하늘을 직접 관측한 값이 아님).", "일조시간 기록이 없는 해는 '비 없음(맑은지 모름)'으로 두고 맑음 횟수에서 뺍니다."]
      : profile === "seollal" ? ["귀성길 = 설날 전날~다음날 3일의 비·눈. 하루라도 확인되면 '왔다', 3일이 모두 관측돼야 '안 왔다'로 셉니다.", "일자료에는 눈·비 시각이 없어 귀성 시간대별 날씨는 알 수 없습니다."]
        : profile === "christmas" ? ["눈 = 신적설(그날 새로 쌓인 눈) 관측이 있는 날. 진눈깨비·눈 비 구분은 일자료에 없습니다."] : ["전용 질문이 정해지지 않은 이름이라 기본 질문만 보여 줍니다."],
  };
}
