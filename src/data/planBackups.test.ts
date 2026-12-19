import { describe, expect, it } from 'vitest'
import { planCharging, type ChargePlan, type PlanStop } from '@/data/chargePlan'
import { BACKUPS_PER_STOP, BACKUP_WINDOW_KM, fastPortsOf, withBackups } from '@/data/planBackups'
import type { AlongRoute } from '@/data/routeCorridor'
import type { PortGroup, Station, StationPower } from '@/data/types'
import type { Vehicle } from '@/data/vehicles'

/** Như chargePlan.test: 0,216%/km bi quan, 0,184%/km lạc quan ở 60 km/h. */
const V: Vehicle = { id: 'test', name: 'Test', kwh: 100, kwhPer100: 20, dcKw: 150, acKw: 11, massKg: 2000 }
const RESERVE = 10
const route = (km: number) => ({ meters: km * 1000, seconds: km * 60 })

/** Trạm đặt trên đường thẳng theo kinh tuyến: 1 km ≈ 0,009° vĩ độ. */
function item(id: string, atKm: number, opts: { offsetKm?: number; viaExit?: boolean } = {}): AlongRoute {
  const station = { entityId: id, name: id, lat: 10 + atKm / 111.2, lng: 106 } as Station
  return { station, atKm, offsetKm: opts.offsetKm ?? 0, viaExit: opts.viaExit ?? false }
}
const pw = (groups: PortGroup[]): StationPower => ({
  portCount: groups.reduce((n, g) => n + g.count, 0),
  maxKw: Math.max(...groups.map((g) => g.kw)),
  dcCount: groups.filter((g) => g.dc).reduce((n, g) => n + g.count, 0),
  groups,
})
const dc = (kw: number, count = 2): PortGroup[] => [{ kw, count, dc: true }]

/** Điểm dừng dựng tay — withBackups chỉ đọc item / arrive / toPct / chargeMin. */
function stop(it: AlongRoute, toPct: number, arrive = { low: 20, high: 25 }): PlanStop {
  return { item: it, arrive, kw: 150, toPct, chargeMin: 10, detourKm: 0, backups: [] }
}
const okPlan = (stops: PlanStop[]): ChargePlan => ({ ok: true, stops, arriveDest: { low: 15, high: 20 }, chargeMin: 0, totalSeconds: 0 })
const ids = (p: ChargePlan, i: number) => p.stops[i].backups.map((b) => b.item.station.entityId)

describe('fastPortsOf', () => {
  it('chỉ đếm cổng DC ≥ 50 kW', () => {
    expect(fastPortsOf(pw([{ kw: 150, count: 2, dc: true }, { kw: 30, count: 4, dc: true }, { kw: 11, count: 6, dc: false }]))).toBe(2)
    expect(fastPortsOf(undefined)).toBe(0)
  })
})

describe('withBackups', () => {
  // Tuyến 500 km, một điểm dừng ở km 300 (tới còn 80 − 0,216 × 300 ≈ 15,2%).
  const primary = item('p300', 300)
  const cands: Array<[AlongRoute, PortGroup[]]> = [
    [primary, dc(150)],
    [item('b290', 290), dc(120, 4)], // 4 cổng nhanh
    [item('b280', 280), dc(150, 2)],
    [item('b285', 285), dc(60, 2)],
    [item('b310', 310), dc(150, 2)], // tới còn 80 − 67 = 13% — tới được
    [item('b325', 325), dc(150, 6)], // tới còn 9,8% < 10 — không tới được
    [item('b265', 265), dc(150, 8)], // cách 35 km > cửa sổ 30 km
    [item('ac295', 295), [{ kw: 22, count: 8, dc: false }]], // AC
    [item('slow305', 305), dc(30, 8)], // DC chậm
  ]
  const items = cands.map(([it]) => it).sort((a, b) => a.atKm - b.atKm)
  const power = new Map(cands.map(([it, g]) => [it.station.entityId, pw(g)]))
  const run = (plan: ChargePlan, its = items, pwr = power, r = route(500)) => withBackups(plan, its, pwr, r, 80, V, false, RESERVE)

  it('chọn 2 trạm: nhiều cổng DC nhanh trước, rồi cổng mạnh hơn; bỏ trạm không tới được, ngoài cửa sổ, AC, DC chậm', () => {
    expect(BACKUPS_PER_STOP).toBe(2)
    expect(BACKUP_WINDOW_KM).toBe(30)
    const p = run(okPlan([stop(primary, 60)]))
    // b290 (4 cổng) → b280 / b310 cùng 2 cổng 150 kW, cùng quãng vòng 0 → gần trạm chính hơn: b280 (20 km) vs b310 (10 km) → b310.
    expect(ids(p, 0)).toEqual(['b290', 'b310'])
  })

  it('điền đủ dữ liệu hiển thị: cổng, kW, vị trí so với trạm chính, % khi tới', () => {
    const p = run(okPlan([stop(primary, 60)]))
    const b = p.stops[0].backups[0]
    expect(b.fastPorts).toBe(4)
    expect(b.portCount).toBe(4)
    expect(b.kw).toBe(120)
    expect(b.deltaKm).toBe(-10)
    expect(b.fromPrimaryKm).toBeCloseTo(10, 0)
    expect(b.detourKm).toBe(0)
    // Từ điểm xuất phát 80%, 290 km: 80 − 0,216 × 290.
    expect(b.arrive.low).toBeCloseTo(80 - 0.216 * 290, 6)
    expect(p.stops[0].backups[1].deltaKm).toBe(10)
  })

  it('không bao giờ chọn trạm chính của bất kỳ điểm dừng nào', () => {
    const p = run(okPlan([stop(primary, 60), stop(item('b310', 310), 60)]))
    expect(ids(p, 0)).not.toContain('b310')
    expect(ids(p, 0)).not.toContain('p300')
  })

  it('cùng cổng, cùng kW → quãng vòng ít hơn; rồi gần trạm chính hơn', () => {
    const its = [primary, item('far', 295, { offsetKm: 3 }), item('near', 290)]
    const pwr = new Map(its.map((it) => [it.station.entityId, pw(dc(150))]))
    const p = run(okPlan([stop(primary, 60)]), its, pwr)
    expect(ids(p, 0)).toEqual(['near', 'far'])
  })

  it('không kiểm phần sau: đổi trạm thì kế hoạch tự tính lại (có thể thêm điểm dừng)', () => {
    // Đích km 550. Từ km 215 sạc 80% không tới thẳng đích (335 km) — vẫn là trạm dự phòng.
    const p200 = item('p200', 200)
    const its = [item('b215', 215), item('b230', 230), p200]
    const pwr = new Map(its.map((it) => [it.station.entityId, pw(dc(150))]))
    const p = run(okPlan([stop(p200, 80)]), its.sort((a, b) => a.atKm - b.atKm), pwr, route(550))
    expect(ids(p, 0)).toEqual(['b215', 'b230'])
  })

  it('kế hoạch kẹt: điểm dừng cuối vẫn có trạm dự phòng', () => {
    const p200 = item('p200', 200)
    const its = [item('b215', 215), p200]
    const pwr = new Map(its.map((it) => [it.station.entityId, pw(dc(150))]))
    const stuck: ChargePlan = { ok: false, stops: [stop(p200, 80)], stuckAtKm: 200 }
    expect(ids(run(stuck, its.sort((a, b) => a.atKm - b.atKm), pwr, route(900)), 0)).toEqual(['b215'])
  })

  it('nằm giữa điểm dừng trước và sau; một trạm được làm dự phòng cho hai điểm dừng', () => {
    // Hai điểm dừng km 200 và 240; trạm km 220 ở giữa — dự phòng cho cả hai. Trạm km 245 sau điểm dừng 2
    // không làm dự phòng cho điểm dừng 1 được (phải trước điểm dừng kế).
    const a = item('a200', 200)
    const b = item('b240', 240)
    const its = [a, item('m220', 220), b, item('n245', 245)]
    const pwr = new Map(its.map((it) => [it.station.entityId, pw(dc(150))]))
    const p = run(okPlan([stop(a, 80), stop(b, 80)]), its, pwr, route(500))
    expect(ids(p, 0)).toEqual(['m220'])
    // Cùng cổng, cùng kW, cùng quãng vòng → gần trạm chính hơn trước (n245 cách 5 km, m220 cách 20 km).
    expect(ids(p, 1)).toEqual(['n245', 'm220'])
  })

  it('tới được tính từ % lúc rời điểm dừng trước', () => {
    const a = item('a200', 200)
    const b = item('b400', 400)
    const its = [a, item('x380', 380), b]
    const pwr = new Map(its.map((it) => [it.station.entityId, pw(dc(150))]))
    // Rời km 200 với 50%: tới km 380 còn 50 − 0,216 × 180 ≈ 11,1% → tới được.
    const p = run(okPlan([stop(a, 50), stop(b, 80)]), its, pwr, route(600))
    expect(p.stops[1].backups[0].arrive.low).toBeCloseTo(50 - 0.216 * 180, 6)
    // Rời với 45%: còn 6,1% → không tới được.
    const q = run(okPlan([stop(a, 45), stop(b, 80)]), its, pwr, route(600))
    expect(ids(q, 1)).toEqual([])
  })

  it('kế hoạch thật: mọi điểm dừng có trạm dự phòng khi hành lang dày', () => {
    const its: AlongRoute[] = []
    for (let km = 10; km < 900; km += 10) its.push(item(`s${km}`, km))
    const pwr = new Map(its.map((it) => [it.station.entityId, pw(dc(150))]))
    const r = route(900)
    const plan = planCharging(its, pwr, r, 80, V, false, RESERVE)
    expect(plan.ok).toBe(true)
    const p = withBackups(plan, its, pwr, r, 80, V, false, RESERVE)
    expect(p.stops.length).toBeGreaterThan(1)
    for (const s of p.stops) {
      expect(s.backups.length).toBe(2)
      for (const b of s.backups) {
        expect(Math.abs(b.deltaKm)).toBeLessThanOrEqual(BACKUP_WINDOW_KM)
        expect(b.arrive.low).toBeGreaterThanOrEqual(RESERVE)
      }
    }
    // Không sửa kế hoạch gốc.
    expect(plan.stops.every((s) => s.backups.length === 0)).toBe(true)
  })
})
