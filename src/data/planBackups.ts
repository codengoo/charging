/**
 * Trạm dự phòng cho từng điểm dừng của kế hoạch sạc: tới trạm chính mà hết cổng trống thì đi đâu.
 * Tính thuần ở client trên cùng danh sách trạm dọc đường (routeCorridor) như planCharging.
 *
 * Quy tắc chọn (giữ khớp app mobile — đặc tả trong mô tả PR "Trạm dự phòng"):
 *   1. Trạm DC ≥ PLAN_MIN_DC_KW trong hành lang, không phải trạm chính của BẤT KỲ điểm dừng nào.
 *   2. Cách trạm chính ≤ BACKUP_WINDOW_KM theo km trên tuyến, và nằm giữa điểm dừng trước / sau
 *      (cách mỗi bên ≥ MIN_HOP_KM).
 *   3. Tới được: lái thẳng từ điểm dừng trước (hoặc điểm xuất phát) với % pin lúc rời đó, ước tính
 *      BI QUAN khi tới ≥ mức dự phòng — cùng điều kiện planCharging dùng cho trạm chính.
 *   4. Xếp: số cổng DC ≥ 50 kW nhiều hơn → cổng DC mạnh hơn → quãng vòng khỏi tuyến ít hơn → gần
 *      trạm chính hơn theo km trên tuyến.
 *   5. Lấy BACKUPS_PER_STOP trạm đầu. Một trạm có thể làm dự phòng cho hai điểm dừng liền nhau (không
 *      loại trùng giữa các điểm dừng).
 */
import { distanceKm } from '../lib/geo'
import {
  MIN_HOP_KM,
  PLAN_MIN_DC_KW,
  accessKm,
  leavePct,
  legModel,
  type BackupStop,
  type ChargePlan,
  type PlanStop,
} from './chargePlan'
import type { AlongRoute } from './routeCorridor'
import { dcMaxKw } from './stations'
import type { StationPower } from './types'
import type { Vehicle } from './vehicles'

export const BACKUPS_PER_STOP = 2
/** Trạm dự phòng cách trạm chính tối đa chừng này km trên tuyến (trước hoặc sau). */
export const BACKUP_WINDOW_KM = 30

/** Số cổng DC đủ nhanh cho kế hoạch (≥ PLAN_MIN_DC_KW). */
export function fastPortsOf(p: StationPower | undefined): number {
  return p ? p.groups.reduce((n, g) => (g.dc && g.kw >= PLAN_MIN_DC_KW ? n + g.count : n), 0) : 0
}

/** Đường chim bay giữa hai trạm; thiếu toạ độ thì lấy chênh km trên tuyến. */
function crowKm(a: AlongRoute, b: AlongRoute): number {
  const d = distanceKm(a.station.lat, a.station.lng, b.station.lat, b.station.lng)
  return Number.isFinite(d) ? d : Math.abs(b.atKm - a.atKm)
}

/**
 * Điền `backups` cho mọi điểm dừng của `plan` (trả kế hoạch mới, không sửa bản cũ). Tham số giống
 * planCharging — phải cùng `items`, `startPct`, `climb`… thì ước tính mới khớp kế hoạch.
 */
export function withBackups(
  plan: ChargePlan,
  items: AlongRoute[],
  power: Map<string, StationPower> | null,
  route: { meters: number; seconds: number },
  startPct: number,
  v: Vehicle,
  climate: boolean,
  reservePct: number,
  climb: (fromKm: number, toKm: number) => number = () => 0,
): ChargePlan {
  if (plan.stops.length === 0) return plan
  const { arrive } = legModel(route, v, climate, reservePct, climb)
  const primaries = new Set(plan.stops.map((s) => s.item.station.entityId))
  const cands = items
    .map((item) => {
      const p = power?.get(item.station.entityId)
      return { item, kw: dcMaxKw(p), fastPorts: fastPortsOf(p), portCount: p?.portCount ?? 0, access: accessKm(item) }
    })
    .filter((c) => c.kw >= PLAN_MIN_DC_KW && c.fastPorts > 0)

  const stops: PlanStop[] = plan.stops.map((s, i) => {
    const prev = i > 0 ? plan.stops[i - 1] : null
    const next = i + 1 < plan.stops.length ? plan.stops[i + 1] : null
    const pos = prev ? prev.item.atKm : 0
    const rejoin = prev ? accessKm(prev.item) : 0
    const leave = prev ? leavePct(prev) : startPct

    const picked: BackupStop[] = []
    for (const c of cands) {
      const id = c.item.station.entityId
      if (primaries.has(id)) continue
      const at = c.item.atKm
      if (Math.abs(at - s.item.atKm) > BACKUP_WINDOW_KM) continue
      if (prev && at < pos + MIN_HOP_KM) continue
      if (next && at > next.item.atKm - MIN_HOP_KM) continue
      const a = arrive(leave, rejoin + at - pos + c.access, pos, at)
      if (a.low < reservePct) continue
      picked.push({
        item: c.item,
        kw: c.kw,
        fastPorts: c.fastPorts,
        portCount: c.portCount,
        arrive: a,
        deltaKm: at - s.item.atKm,
        fromPrimaryKm: crowKm(s.item, c.item),
        detourKm: 2 * c.access,
      })
    }
    picked.sort(
      (a, b) =>
        b.fastPorts - a.fastPorts ||
        b.kw - a.kw ||
        a.detourKm - b.detourKm ||
        Math.abs(a.deltaKm) - Math.abs(b.deltaKm) ||
        a.item.station.entityId.localeCompare(b.item.station.entityId),
    )
    return { ...s, backups: picked.slice(0, BACKUPS_PER_STOP) }
  })
  return { ...plan, stops }
}
