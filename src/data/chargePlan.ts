/**
 * Tự lên kế hoạch dừng sạc cho một hành trình. Tính hoàn toàn ở client trên danh sách trạm dọc
 * đường đã có (routeCorridor) — không gọi thêm HERE / EVCS.
 *
 * Thứ tự ưu tiên: ít lần sạc nhất → tổng thời gian sạc ngắn nhất → gần lộ trình gốc nhất (xem
 * planCharging). Trạm sát cao tốc phải ra nút giao (`viaExit`) mang quãng vòng ước tính
 * EXIT_ACCESS_KM mỗi chiều — vào pin, vào tiêu chí (3) và vào tổng thời gian chuyến.
 */
import { TARGET_PCT, arrivalPct, avgKmh, chargeMinutes, type ArrivalEstimate } from './battery'
import type { AlongRoute } from './routeCorridor'
import type { StationPower } from './types'
import type { Vehicle } from './vehicles'
import { dcMaxKw } from './stations'

/** Chỉ ghé trạm có cổng DC từ mức này — AC hay DC chậm thì một lần dừng mất hàng giờ. */
export const PLAN_MIN_DC_KW = 50

export interface PlanStop {
  item: AlongRoute
  /** % pin khi tới trạm. */
  arrive: ArrivalEstimate
  /** Cổng DC mạnh nhất của trạm. */
  kw: number
  /** Sạc tới mức này: 80%, hoặc vừa đủ tới đích ở điểm dừng cuối. */
  toPct: number
  /** Phút sạc; null = tới nơi đã đủ. */
  chargeMin: number | null
  /** Quãng vòng khỏi tuyến, cả đi lẫn về (km) — 2 × accessKm. */
  detourKm: number
  /**
   * Trạm dự phòng phòng khi tới nơi hết cổng trống (tối đa BACKUPS_PER_STOP, xem planBackups.ts).
   * planCharging để rỗng; withBackups điền sau.
   */
  backups: BackupStop[]
}

/** Một trạm dự phòng cho một điểm dừng (planBackups.ts). */
export interface BackupStop {
  item: AlongRoute
  /** Cổng DC mạnh nhất (kW). */
  kw: number
  /** Số cổng DC ≥ PLAN_MIN_DC_KW — cổng hợp với kế hoạch (sạc nhanh được). */
  fastPorts: number
  /** Tổng số cổng của trạm (cả AC). */
  portCount: number
  /** % pin khi tới, lái thẳng từ điểm dừng trước (hoặc điểm xuất phát) như kế hoạch. */
  arrive: ArrivalEstimate
  /** km trên tuyến so với trạm chính: dương = sau trạm chính, âm = trước. */
  deltaKm: number
  /** Đường chim bay từ trạm chính (km). */
  fromPrimaryKm: number
  /** Quãng vòng khỏi tuyến, cả đi lẫn về (km) — 2 × accessKm. */
  detourKm: number
}

export type ChargePlan =
  | { ok: true; stops: PlanStop[]; arriveDest: ArrivalEstimate; chargeMin: number; totalSeconds: number }
  | { ok: false; stops: PlanStop[]; stuckAtKm: number }

/**
 * Trạm sát cao tốc phải ra nút giao (`viaExit`): mỗi chiều cộng thêm chừng này km ngoài độ lệch —
 * ước tính chạy tới nút giao rồi quay lại (nút giao cao tốc VN thường cách nhau 10–20 km). Chỉ là
 * quy tắc, không hỏi HERE quãng vòng thật.
 */
export const EXIT_ACCESS_KM = 2.5

/** Km từ tuyến vào tới trạm (một chiều): độ lệch, cộng quãng ra nút giao nếu phải ra cao tốc. */
export function accessKm(item: Pick<AlongRoute, 'offsetKm' | 'viaExit'>): number {
  return item.offsetKm + (item.viaExit ? EXIT_ACCESS_KM : 0)
}

/**
 * Km đã lái khi NGANG QUA một trạm dọc tuyến: rẽ vào rồi quay ra tuyến (2 × accessKm). Bảng Dọc
 * đường dùng số này cho "% khi ngang qua" và vạch "Trạm cuối còn kịp" — bi quan hơn kế hoạch sạc,
 * vốn tính tới trạm (`atKm + accessKm`) rồi cộng đoạn quay ra vào chặng sau.
 */
export const passByKm = (item: Pick<AlongRoute, 'atKm' | 'offsetKm' | 'viaExit'>): number => item.atKm + 2 * accessKm(item)

/** Trạm sau phải xa hơn trạm trước ít nhất chừng này — tránh "ghé" lại trạm cạnh nhau. */
export const MIN_HOP_KM = 1
const MAX_STOPS = 30
/** Ngoài mức "vừa đủ tới trạm kế", mỗi lần dừng thử sạc thêm lên các mức này (≤ TARGET_PCT). */
const CHARGE_LEVELS = [50, 60, 70, TARGET_PCT]

/**
 * Mô hình chặng dùng chung cho planCharging / planWithFixed / planBackups: cùng tốc độ trung bình
 * cả tuyến, cùng ước tính pin, cùng độ dốc.
 */
export function legModel(
  route: { meters: number; seconds: number },
  v: Vehicle,
  climate: boolean,
  reservePct: number,
  climb: (fromKm: number, toKm: number) => number = () => 0,
) {
  const speed = avgKmh(route.meters, route.seconds)
  /** Đi `km` (gồm quãng rẽ vào / ra) trên đoạn tuyến `a`→`b` (km), xuất phát với `from`%. */
  const arrive = (from: number, km: number, a: number, b: number) => arrivalPct(from, km, speed, v, climate, climb(a, b))
  /** % pin cần lúc rời đi để đi `km` trên đoạn `a`→`b` mà còn ≥ reservePct theo ước tính bi quan. */
  const need = (km: number, a: number, b: number) => reservePct + (100 - arrive(100, km, a, b).low)
  return { totalKm: route.meters / 1000, speed, arrive, need }
}

/** % pin lúc rời một điểm dừng: mức sạc tới, hoặc % khi tới nếu không cần sạc. */
export const leavePct = (s: Pick<PlanStop, 'arrive' | 'toPct' | 'chargeMin'>): number =>
  s.chargeMin === null ? Math.max(s.toPct, (s.arrive.low + s.arrive.high) / 2) : s.toPct

/** Tổng giây cả chuyến: giờ lái tuyến + quãng vòng ra nút giao + phút sạc. */
function totalSecondsOf(stops: PlanStop[], route: { meters: number; seconds: number }, chargeMin: number): number {
  const speed = avgKmh(route.meters, route.seconds)
  const detourSeconds = stops.reduce((t, s) => (s.item.viaExit ? t + (s.detourKm / speed) * 3600 : t), 0)
  return route.seconds + detourSeconds + chargeMin * 60
}

/** Nhãn so sánh theo thứ tự từ điển trong cùng một lớp (cùng số lần sạc). */
interface Cost {
  chargeMin: number
  detourKm: number
}
const EPS = 1e-9
/**
 * Phút sạc chênh dưới chừng này coi như bằng nhau (vd. chênh do biên ước tính bi quan) — không đáng
 * để chọn trạm phải vòng xa hơn; khi đó xét tiêu chí (3) quãng vòng, rồi mới tới phút sạc.
 */
const CHARGE_TIE_MIN = 1
const better = (a: Cost, b: Cost) => {
  const d = a.chargeMin - b.chargeMin
  if (Math.abs(d) >= CHARGE_TIE_MIN) return d < 0
  if (Math.abs(a.detourKm - b.detourKm) > EPS) return a.detourKm < b.detourKm
  return d < -EPS
}

/** Đã tới trạm `i` (chỉ số trong danh sách ứng viên; -1 = điểm xuất phát) với ước tính pin `arrive`. */
interface Label extends Cost {
  i: number
  arrive: ArrivalEstimate
  /** % pin (giữa khoảng ước tính) khi tới — điểm bắt đầu sạc. */
  mid: number
  /** Các điểm dừng TRƯỚC trạm này (đã chốt mức sạc). */
  stops: PlanStop[]
}

/**
 * `items` phải xếp theo `atKm` (như alongRoute trả). Chọn kế hoạch theo thứ tự ưu tiên:
 *   (1) ít lần sạc nhất → (2) tổng phút sạc ngắn nhất → (3) tổng km vòng khỏi tuyến ít nhất.
 *
 * Duyệt theo LỚP số lần sạc: lớp k = mọi trạng thái (trạm, % pin khi tới làm tròn 1%) tới được với
 * đúng k lần sạc; lớp nhỏ nhất tới được đích là lời giải, nên (1) được bảo đảm. Trong lớp, mỗi trạng
 * thái giữ nhãn tốt nhất theo (2) rồi (3); trạng thái đã gặp ở lớp ít lần sạc hơn thì bỏ (luôn tốt
 * hơn). Mỗi lần dừng thử sạc lên "vừa đủ tới trạm kế" và các mức CHARGE_LEVELS — tối đa 80%; lần
 * cuối sạc vừa đủ tới đích còn ≥ `reservePct`. An toàn: ước tính BI QUAN khi tới phải ≥ `reservePct`;
 * phút sạc tính từ % giữa khoảng ước tính, theo đường cong sạc của xe.
 *
 * Quãng tới một trạm = đoạn trên tuyến + accessKm (rẽ vào; cộng quãng ra nút giao nếu `viaExit`);
 * rời trạm thì chặng sau cộng accessKm đó (quay ra). Tốc độ trung bình = cả tuyến.
 */
export function planCharging(
  items: AlongRoute[],
  power: Map<string, StationPower> | null,
  route: { meters: number; seconds: number },
  startPct: number,
  v: Vehicle,
  climate: boolean,
  /** Pin dự phòng tối thiểu (%) — Settings.reservePct. */
  reservePct: number,
  /** kWh thêm do độ dốc giữa hai km trên tuyến (elevation.ts); thiếu = đường bằng. */
  climb: (fromKm: number, toKm: number) => number = () => 0,
): ChargePlan {
  const { totalKm, arrive, need } = legModel(route, v, climate, reservePct, climb)
  const cands = items
    .map((item) => ({ item, kw: dcMaxKw(power?.get(item.station.entityId)), access: accessKm(item) }))
    .filter((c) => c.kw >= PLAN_MIN_DC_KW)

  const done = (stops: PlanStop[], arriveDest: ArrivalEstimate, chargeMin: number): ChargePlan => ({
    ok: true,
    stops,
    arriveDest,
    chargeMin,
    totalSeconds: totalSecondsOf(stops, route, chargeMin),
  })

  /** Điểm dừng ở trạm của nhãn `l`, sạc lên `toPct`. */
  const stopAt = (l: Label, toPct: number): PlanStop => {
    const c = cands[l.i]
    return {
      item: c.item,
      arrive: l.arrive,
      kw: c.kw,
      toPct: Math.round(toPct),
      chargeMin: chargeMinutes(l.mid, { kw: c.kw, dc: true }, v, toPct),
      detourKm: 2 * c.access,
      backups: [],
    }
  }

  // Không cần dừng.
  const direct = arrive(startPct, totalKm, 0, totalKm)
  if (direct.low >= reservePct) return done([], direct, 0)

  const seen = new Set<number>()
  const keyOf = (i: number, mid: number) => i * 1000 + Math.round(mid)

  /** Rời nhãn `from` với `leave`% pin (sau khi dừng `stopHere` nếu có) → nhãn ở các trạm phía sau. */
  const expand = (from: Label, leave: number, stopHere: PlanStop | null, next: Map<number, Label>) => {
    const pos = from.i < 0 ? 0 : cands[from.i].item.atKm
    const rejoin = from.i < 0 ? 0 : cands[from.i].access
    const stops = stopHere ? [...from.stops, stopHere] : from.stops
    const cost: Cost = {
      chargeMin: from.chargeMin + (stopHere?.chargeMin ?? 0),
      detourKm: from.detourKm + (stopHere?.detourKm ?? 0),
    }
    for (let j = from.i + 1; j < cands.length; j++) {
      const c = cands[j]
      if (c.item.atKm < pos + MIN_HOP_KM) continue
      // Xa hơn nữa trên tuyến cũng không tới được — dừng quét.
      if (arrive(leave, rejoin + c.item.atKm - pos, pos, c.item.atKm).low < reservePct) break
      const a = arrive(leave, rejoin + c.item.atKm - pos + c.access, pos, c.item.atKm)
      if (a.low < reservePct) continue
      const mid = (a.low + a.high) / 2
      const key = keyOf(j, mid)
      if (seen.has(key)) continue
      const label: Label = { i: j, arrive: a, mid, stops, ...cost }
      const cur = next.get(key)
      if (!cur || better(label, cur)) next.set(key, label)
    }
  }

  let layer = new Map<number, Label>()
  expand({ i: -1, arrive: direct, mid: startPct, stops: [], chargeMin: 0, detourKm: 0 }, startPct, null, layer)
  /** Nhãn ở trạm xa nhất từng tới — báo kẹt kèm các điểm dừng đi được tới đó. */
  let farthest: Label | null = null

  for (let k = 1; k <= MAX_STOPS && layer.size > 0; k++) {
    for (const key of layer.keys()) seen.add(key)

    // Lớp k tới được đích? Lấy kế hoạch tốt nhất theo (phút sạc, km vòng).
    let best: { stops: PlanStop[]; arriveDest: ArrivalEstimate; cost: Cost } | null = null
    for (const l of layer.values()) {
      const c = cands[l.i]
      if (!farthest || c.item.atKm > cands[farthest.i].item.atKm) farthest = l
      const toDest = c.access + Math.max(0, totalKm - c.item.atKm)
      // Làm tròn lên: tới đích còn ≥ mức dự phòng một chút, không sát đúng.
      const leave = Math.max(l.mid, Math.ceil(need(toDest, c.item.atKm, totalKm)))
      if (leave > TARGET_PCT + EPS) continue
      const stop = stopAt(l, leave)
      const cost: Cost = { chargeMin: l.chargeMin + (stop.chargeMin ?? 0), detourKm: l.detourKm + stop.detourKm }
      if (!best || better(cost, best.cost)) best = { stops: [...l.stops, stop], arriveDest: arrive(leave, toDest, c.item.atKm, totalKm), cost }
    }
    if (best) return done(best.stops, best.arriveDest, best.cost.chargeMin)

    // Chưa tới được: dừng thêm một lần ở mỗi trạng thái của lớp này.
    const next = new Map<number, Label>()
    for (const l of layer.values()) {
      const c = cands[l.i]
      const levels = new Set<number>()
      for (let j = l.i + 1; j < cands.length; j++) {
        const n = cands[j]
        if (n.item.atKm < c.item.atKm + MIN_HOP_KM) continue
        const lv = Math.ceil(need(c.access + n.item.atKm - c.item.atKm + n.access, c.item.atKm, n.item.atKm))
        if (lv > TARGET_PCT) break
        if (lv > l.mid + 0.5) levels.add(lv)
      }
      for (const lv of CHARGE_LEVELS) if (lv > l.mid + 0.5) levels.add(lv)
      for (const lv of levels) expand(l, lv, stopAt(l, lv), next)
    }
    layer = next
  }
  if (!farthest) return { ok: false, stops: [], stuckAtKm: 0 }
  // Kẹt: các điểm dừng tới trạm xa nhất với được, ở đó sạc đầy 80% vẫn không đi tiếp được.
  const last = farthest.mid < TARGET_PCT ? [stopAt(farthest, TARGET_PCT)] : []
  return { ok: false, stops: [...farthest.stops, ...last], stuckAtKm: cands[farthest.i].item.atKm }
}

/**
 * Một điểm dừng người dùng đã chốt (đổi trạm dự phòng thành trạm chính). `toPct` null = điểm dừng
 * vừa chốt — mức sạc ở đó còn tự chọn; các điểm chốt trước giữ nguyên mức sạc lúc chốt.
 */
export interface FixedStop {
  id: string
  toPct: number | null
}

/**
 * Kế hoạch BẮT BUỘC đi qua các điểm dừng `fixed` (theo thứ tự), phần còn lại tính lại bằng
 * planCharging. Dùng khi người dùng đổi một trạm dự phòng thành trạm chính: giữ các điểm dừng trước
 * nó, ghé trạm đó, tính lại phần sau.
 *
 * Điểm chốt cuối (`toPct` null) thử sạc lên: vừa đủ tới đích (nếu ≤ 80%) và các mức CHARGE_LEVELS,
 * mỗi mức chạy planCharging cho đoạn tuyến còn lại (xuất phát tại trạm, cộng quãng quay ra tuyến);
 * chọn theo cùng thứ tự ưu tiên: tới được đích → ít lần sạc → phút sạc → km vòng.
 *
 * Trả null khi `fixed` không còn khớp (trạm không còn trong hành lang, sai thứ tự trên tuyến) —
 * nơi gọi quay về kế hoạch tự động.
 */
export function planWithFixed(
  items: AlongRoute[],
  power: Map<string, StationPower> | null,
  route: { meters: number; seconds: number },
  startPct: number,
  v: Vehicle,
  climate: boolean,
  reservePct: number,
  climb: (fromKm: number, toKm: number) => number = () => 0,
  fixed: FixedStop[],
): ChargePlan | null {
  if (fixed.length === 0) return planCharging(items, power, route, startPct, v, climate, reservePct, climb)
  const { totalKm, arrive, need } = legModel(route, v, climate, reservePct, climb)
  const byId = new Map(items.map((it) => [it.station.entityId, it]))

  let pos = 0
  let rejoin = 0
  let leave = startPct
  const stops: PlanStop[] = []
  const stopOf = (item: AlongRoute, a: ArrivalEstimate, kw: number, toPct: number): PlanStop => ({
    item,
    arrive: a,
    kw,
    toPct: Math.round(toPct),
    chargeMin: chargeMinutes((a.low + a.high) / 2, { kw, dc: true }, v, toPct),
    detourKm: 2 * accessKm(item),
    backups: [],
  })

  for (let f = 0; f < fixed.length; f++) {
    const item = byId.get(fixed[f].id)
    const kw = dcMaxKw(power?.get(fixed[f].id))
    if (!item || kw <= 0 || item.atKm < pos + (f === 0 ? 0 : MIN_HOP_KM)) return null
    const access = accessKm(item)
    const a = arrive(leave, rejoin + item.atKm - pos + access, pos, item.atKm)
    const mid = (a.low + a.high) / 2
    const last = f === fixed.length - 1
    if (!last) {
      const s = stopOf(item, a, kw, Math.max(fixed[f].toPct ?? TARGET_PCT, 0))
      stops.push(s)
      leave = leavePct(s)
      pos = item.atKm
      rejoin = access
      continue
    }

    // Điểm chốt cuối: thử từng mức sạc, phần sau tính lại trên đoạn tuyến còn lại.
    const restKm = access + Math.max(0, totalKm - item.atKm)
    const toDest = Math.ceil(need(restKm, item.atKm, totalKm))
    const levels = new Set<number>(CHARGE_LEVELS.filter((lv) => lv > mid + 0.5))
    if (toDest <= TARGET_PCT) levels.add(Math.max(toDest, Math.ceil(mid)))
    if (levels.size === 0) levels.add(Math.max(Math.ceil(mid), TARGET_PCT))

    // Đoạn còn lại: gốc tại trạm; km trên tuyến dịch đi `off` để gồm cả quãng quay ra tuyến.
    const off = item.atKm - access
    const rest = items.filter((it) => it.atKm >= item.atKm + MIN_HOP_KM)
    const tailItems = rest.map((it) => ({ ...it, atKm: it.atKm - off }))
    const orig = new Map<AlongRoute, AlongRoute>(tailItems.map((t, i) => [t, rest[i]]))
    const sub = { meters: restKm * 1000, seconds: route.meters > 0 ? (route.seconds * restKm * 1000) / route.meters : 0 }
    const subClimb = (x: number, y: number) => climb(Math.max(item.atKm, x + off), Math.max(item.atKm, y + off))

    let best: { plan: ChargePlan; cost: Cost } | null = null
    for (const lv of levels) {
      const here = stopOf(item, a, kw, lv)
      const tail = planCharging(tailItems, power, sub, leavePct(here), v, climate, reservePct, subClimb)
      const tailStops = tail.stops.map((s) => ({ ...s, item: orig.get(s.item) ?? s.item }))
      const all = [...stops, here, ...tailStops]
      const chargeMin = all.reduce((t, s) => t + (s.chargeMin ?? 0), 0)
      const cost: Cost = { chargeMin, detourKm: all.reduce((t, s) => t + s.detourKm, 0) }
      const plan: ChargePlan = tail.ok
        ? { ok: true, stops: all, arriveDest: tail.arriveDest, chargeMin, totalSeconds: totalSecondsOf(all, route, chargeMin) }
        : { ok: false, stops: all, stuckAtKm: tail.stuckAtKm + off }
      if (!best) {
        best = { plan, cost }
        continue
      }
      const b: ChargePlan = best.plan
      if (plan.ok !== b.ok) {
        if (plan.ok) best = { plan, cost }
        continue
      }
      if (!plan.ok && !b.ok) {
        if (plan.stuckAtKm > b.stuckAtKm + EPS) best = { plan, cost }
        continue
      }
      if (plan.stops.length !== b.stops.length) {
        if (plan.stops.length < b.stops.length) best = { plan, cost }
        continue
      }
      if (better(cost, best.cost)) best = { plan, cost }
    }
    return best!.plan
  }
  return null
}
