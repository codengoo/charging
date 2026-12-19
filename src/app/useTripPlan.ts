import { useCallback, useEffect, useMemo, useState } from 'react'
import { DEFAULT_PCT, type BatteryReading } from '../data/battery'
import { planCharging, planWithFixed, type FixedStop } from '../data/chargePlan'
import { LOAD_KG, climbKwh, elevationProfile } from '../data/elevation'
import { withBackups } from '../data/planBackups'
import { pinKey, readPins, savePins } from '../data/planPins'
import { routeBounds, type RouteHits } from '../data/routeCorridor'
import { firstUrl } from '../lib/mapsLink'
import type { StationPower } from '../data/types'
import { prefetchStationDetails } from '../data/useStationDetail'
import type { TripState } from '../data/useTrip'
import type { Vehicle } from '../data/vehicles'
import type { TripLayer } from '../map/MapView'

/** Kế hoạch sạc tóm tắt của một tuyến (thẻ chọn tuyến). */
export interface RouteSummary {
  ok: boolean
  /** Số lần dừng sạc (kẹt: số lần dừng tới chỗ kẹt). */
  stops: number
  chargeMin: number
}

interface Args {
  trip: TripState
  hits: RouteHits
  /** Trạm dọc TỪNG tuyến (rỗng khi chỉ có một tuyến) — so sánh kế hoạch sạc trên thẻ chọn tuyến. */
  routeHits: RouteHits[]
  power: Map<string, StationPower> | null
  vehicle: Vehicle | null
  battery: BatteryReading | null
  climate: boolean
  reservePct: number
  isMobile: boolean
}

/** Chờ kế hoạch đứng yên chừng này rồi mới tải trước chi tiết trạm (kéo thanh pin đổi kế hoạch liên tục). */
const PREFETCH_DELAY_MS = 2000

/**
 * Kế hoạch dừng sạc + lớp tuyến vẽ lên bản đồ cho hành trình đang mở. Kế hoạch chỉ tính khi bật,
 * có xe và tuyến đã sẵn sàng; đóng hành trình thì tự tắt.
 *
 * Mỗi điểm dừng kèm trạm dự phòng (withBackups). Đổi một trạm dự phòng thành trạm chính = chốt các
 * điểm dừng tới đó (planWithFixed) và tính lại phần sau; điểm chốt nhớ theo hành trình (planPins).
 */
export function useTripPlan({ trip, hits, routeHits, power, vehicle, battery, climate, reservePct, isMobile }: Args) {
  const [planOn, setPlanOn] = useState(false)
  useEffect(() => {
    if (trip.status === 'closed') setPlanOn(false)
  }, [trip.status])

  // Điểm dừng đã chốt của hành trình đang mở — đọc lại khi đổi hành trình / tuyến.
  const key = trip.link ? pinKey(firstUrl(trip.link) ?? trip.link, trip.routeIdx) : null
  const [pins, setPins] = useState<{ key: string | null; fixed: FixedStop[] }>({ key: null, fixed: [] })
  const fixed = useMemo(() => (pins.key === key ? pins.fixed : key ? readPins(key) : []), [pins, key])
  const setFixed = useCallback(
    (next: FixedStop[]) => {
      setPins({ key, fixed: next })
      if (key) savePins(key, next)
    },
    [key],
  )

  // Độ dốc: hồ sơ độ cao của tuyến (một lần mỗi tuyến) → kWh thêm giữa hai km, theo khối lượng xe.
  const profile = useMemo(() => (trip.route ? elevationProfile(trip.route.points, trip.route.elev) : null), [trip.route])
  const climb = useMemo(() => {
    if (!profile || !vehicle) return undefined
    const mass = vehicle.massKg + LOAD_KG
    return (fromKm: number, toKm: number) => climbKwh(profile, fromKm, toKm, mass)
  }, [profile, vehicle])

  const plan = useMemo(() => {
    if (!planOn || !vehicle || !trip.route || trip.status !== 'ready') return null
    const start = battery?.pct ?? DEFAULT_PCT
    const args = [hits.items, power, trip.route, start, vehicle, climate, reservePct, climb] as const
    // Điểm chốt không còn khớp (đổi bán kính, lọc công suất…) → về kế hoạch tự động.
    const base = (fixed.length ? planWithFixed(...args, fixed) : null) ?? planCharging(...args)
    return withBackups(base, ...args)
  }, [planOn, vehicle, trip.route, trip.status, hits, power, battery, climate, reservePct, climb, fixed])
  /** Kế hoạch đang theo điểm chốt của người dùng (hiện nút "Về kế hoạch đề xuất"). */
  const pinned = !!plan && fixed.length > 0 && fixed.every((f) => plan.stops.some((s) => s.item.station.entityId === f.id))

  /** Đổi trạm dự phòng `stationId` của điểm dừng thứ `stopIdx` thành trạm chính, tính lại phần sau. */
  const promote = useCallback(
    (stopIdx: number, stationId: string) => {
      if (!plan || stopIdx < 0 || stopIdx >= plan.stops.length) return
      const kept = plan.stops.slice(0, stopIdx).map((s) => ({ id: s.item.station.entityId, toPct: s.toPct }))
      setFixed([...kept, { id: stationId, toPct: null }])
    },
    [plan, setFixed],
  )
  const resetPins = useCallback(() => setFixed([]), [setFixed])

  // Mất sóng dọc đường: tải trước chi tiết điểm dừng + trạm dự phòng khi kế hoạch đứng yên.
  const planIds = plan ? plan.stops.flatMap((s) => [s.item, ...s.backups.map((b) => b.item)]).map((i) => i.station.entityId) : []
  const planSig = planIds.join(',')
  useEffect(() => {
    if (!planSig || (typeof navigator !== 'undefined' && navigator.onLine === false)) return
    const ctrl = new AbortController()
    const t = setTimeout(() => void prefetchStationDetails(planSig.split(','), ctrl.signal), PREFETCH_DELAY_MS)
    return () => {
      clearTimeout(t)
      ctrl.abort()
    }
  }, [planSig])

  // Chừa chỗ cho bảng hành trình: điện thoại là dải dưới (~55% màn), màn rộng là thẻ trái — khớp
  // bề rộng `sm:w-[380px]` của TripPanel (+ lề). Đổi bố cục TripPanel thì sửa cả đây.
  const layer = useMemo<TripLayer | null>(() => {
    if (!trip.route) return null
    return {
      path: trip.route.points,
      alts: trip.routes.map((r, idx) => ({ idx, path: r.points })).filter((a) => a.idx !== trip.routeIdx),
      // Đang bật kế hoạch sạc: chỉ vẽ ghim các điểm dừng (+ trạm dự phòng, mờ hơn).
      stationIds: new Set((plan ? plan.stops.map((s) => s.item) : hits.items).map((h) => h.station.entityId)),
      backupIds: plan ? new Set(plan.stops.flatMap((s) => s.backups.map((b) => b.item.station.entityId))) : undefined,
      // Gộp mọi tuyến: chọn tuyến khác thì khung nhìn đứng yên.
      bounds: routeBounds(trip.routes.flatMap((r) => r.points)),
      padding: isMobile
        ? { top: 130, bottom: Math.round(window.innerHeight * 0.55), left: 30, right: 30 }
        : { top: 130, bottom: 60, left: 420, right: 60 },
    }
  }, [trip.route, trip.routes, trip.routeIdx, hits, plan, isMobile])

  // So sánh tuyến: kế hoạch sạc tóm tắt cho mỗi tuyến (có độ dốc riêng của tuyến đó). ≤ 3 tuyến × ~20 ms.
  const routeSummaries = useMemo<(RouteSummary | null)[]>(() => {
    if (!vehicle || trip.status !== 'ready' || routeHits.length < 2) return []
    const mass = vehicle.massKg + LOAD_KG
    return trip.routes.map((r, i) => {
      const h = routeHits[i]
      if (!h) return null
      const prof = elevationProfile(r.points, r.elev)
      const climbOf = prof ? (a: number, b: number) => climbKwh(prof, a, b, mass) : undefined
      const p = planCharging(h.items, power, r, battery?.pct ?? DEFAULT_PCT, vehicle, climate, reservePct, climbOf)
      return p.ok ? { ok: true, stops: p.stops.length, chargeMin: p.chargeMin } : { ok: false, stops: p.stops.length, chargeMin: 0 }
    })
  }, [vehicle, trip.status, trip.routes, routeHits, power, battery, climate, reservePct])

  /** Tổng mét leo / xuống cả tuyến (null = HERE không trả độ cao). */
  const elevation = profile ? { up: profile.totalUp, down: profile.totalDown } : null
  return { planOn, togglePlan: () => setPlanOn((v) => !v), plan, pinned, promote, resetPins, layer, climb, elevation, routeSummaries }
}
