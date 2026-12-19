import { describe, expect, it } from 'vitest'
import type { BackupStop, ChargePlan, PlanStop } from '@/data/chargePlan'
import { planShareText } from '@/data/planShare'
import type { AlongRoute } from '@/data/routeCorridor'
import type { Station } from '@/data/types'

const item = (id: string, atKm: number, lat: number): AlongRoute => ({
  station: { entityId: id, name: `Trạm ${id}`, lat, lng: 106 } as Station,
  atKm,
  offsetKm: 0,
  viaExit: false,
})
const backup = (it: AlongRoute, deltaKm: number): BackupStop => ({
  item: it,
  kw: 120,
  fastPorts: 4,
  portCount: 6,
  arrive: { low: 20, high: 25 },
  deltaKm,
  fromPrimaryKm: Math.abs(deltaKm),
  detourKm: 0,
})
const stop = (it: AlongRoute, backups: BackupStop[]): PlanStop => ({
  item: it,
  arrive: { low: 15, high: 20 },
  kw: 150,
  toPct: 80,
  chargeMin: 30,
  detourKm: 0,
  backups,
})

describe('planShareText', () => {
  const plan: ChargePlan = {
    ok: true,
    stops: [stop(item('A', 120.4, 11), [backup(item('B', 124, 11.04), 4), backup(item('C', 110, 10.9), -10)]), stop(item('D', 300, 12), [])],
    arriveDest: { low: 15, high: 20 },
    chargeMin: 60,
    totalSeconds: 0,
  }
  const text = planShareText(plan, 'Hà Nội → Vinh', 'https://www.google.com/maps/dir/?api=1&x', () => 2)

  it('tiêu đề, link chỉ đường qua trạm chính, từng điểm dừng theo thứ tự', () => {
    expect(text.startsWith('Kế hoạch sạc: Hà Nội → Vinh\n2 điểm dừng sạc')).toBe(true)
    expect(text).toContain('https://www.google.com/maps/dir/?api=1&x')
    expect(text.indexOf('Dừng 1 · km 120 — Trạm A')).toBeLessThan(text.indexOf('Dừng 2 · km 300 — Trạm D'))
    expect(text).toContain('150 kW · 2 cổng DC · sạc lên 80%')
  })

  it('trạm dự phòng ngay dưới điểm dừng của nó, kèm vị trí, cổng và link chỉ đường', () => {
    const a = text.indexOf('Trạm A')
    const b = text.indexOf('Dự phòng: Trạm B (km 124, sau 4 km)')
    const c = text.indexOf('Dự phòng: Trạm C (km 110, trước 10 km)')
    expect(a).toBeLessThan(b)
    expect(b).toBeLessThan(c)
    expect(c).toBeLessThan(text.indexOf('Trạm D'))
    expect(text).toContain('120 kW · 4 cổng DC')
    expect(text).toContain('destination=11.040000%2C106.000000')
  })

  it('không có link chỉ đường / kế hoạch kẹt', () => {
    const stuck: ChargePlan = { ok: false, stops: plan.stops.slice(0, 1), stuckAtKm: 120.4 }
    const t = planShareText(stuck, 'A → B', null, () => 0)
    expect(t).toContain('Thiếu trạm sạc nhanh sau km 120')
    expect(t).not.toContain('Chỉ đường qua các trạm chính')
  })
})
