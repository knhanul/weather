// 이야기 선별 전후 비교(읽기 전용, DB 에 쓰지 않음): 고른 날짜 × 지점 × 세 시각(8·13·18시)에 규칙을 돌려 뽑힌 이야기를 JSON 으로 낸다.
// 실행(서버와 같은 DB 환경): node scripts/rt-story-compare.mjs 108,159 2026-11-28,2026-11-15 > out.json
// 같은 파일을 옛 이미지·새 이미지에서 각각 돌려 diff 한다(2026-11-29 일자료 1970 기준 전환 점검).
import { initDb, statsDailyRows, statsHourlyStream, statsHourlyRows, listStationsPg } from "../db.mjs";
import { buildDailyStore } from "../stats-engine.mjs";
import { createStatsHourly } from "../stats-hourly.mjs";
import { runCatalog } from "../rt-story-catalog.mjs";
import { selectV2 } from "../rt-story-select.mjs";
import { backtestCtx } from "./rt-story-backtest.mjs";

async function main() {
  const ids = (process.argv[2] || "108,159").split(",");
  const dates = (process.argv[3] || "").split(",").filter(Boolean);
  if (!(await initDb())) throw new Error("DB 없음");
  const list = (await listStationsPg()).filter((s) => ids.includes(String(s.station_id)));
  const hsMaker = createStatsHourly({ loadStream: (id, from, onRows) => statsHourlyStream(id, from, onRows), loadRange: (id, f, t) => statsHourlyRows(id, f, t) });
  const out = [];
  for (const s of list) {
    const sid = String(s.station_id);
    const store = buildDailyStore(sid, await statsDailyRows(sid));
    const hs = await hsMaker.get(sid);
    for (const D of dates) for (const H of [8, 13, 18]) {
      const { ctx } = backtestCtx({ sid, nm: s.station_name, D, H, hs, store });
      if (!ctx.current) continue;
      const r = runCatalog(ctx);
      const v = selectV2(r.cands, { history: [], slot: D, nowW: ctx.nowW });
      out.push({ sid, name: s.station_name, D, H, cands: r.cands.map((c) => c.ruleId).sort(), picks: v.stories.map((c) => ({ ruleId: c.ruleId, U: c.U == null ? null : Math.round(c.U * 1000) / 1000, title: c.title, text: c.text })) });
    }
  }
  console.log(JSON.stringify(out));
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
