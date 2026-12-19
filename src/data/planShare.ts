/**
 * Kế hoạch sạc → đoạn chữ để chia sẻ (Zalo, Messenger, ghi chú): mỗi điểm dừng kèm trạm dự phòng,
 * mỗi trạm một link chỉ đường Google Maps. Link chỉ đường cả chuyến (planMapsLink) chỉ đi qua trạm
 * chính — Google Maps không có khái niệm "điểm dừng dự phòng".
 */
import { pick } from '../i18n'
import { fmtKw } from '../lib/format'
import { directionsLink } from '../lib/mapsLink'
import type { BackupStop, ChargePlan, PlanStop } from './chargePlan'

const L = pick({
  vi: {
    title: (route: string) => `Kế hoạch sạc: ${route}`,
    head: (n: number) => `${n} điểm dừng sạc`,
    noStop: 'Không cần dừng sạc',
    stuck: (km: number) => `Thiếu trạm sạc nhanh sau km ${km}`,
    allStops: 'Chỉ đường qua các trạm chính:',
    stop: (n: number, km: number, name: string) => `Dừng ${n} · km ${km} — ${name}`,
    ports: (kw: string, n: number) => `${kw} kW · ${n} cổng DC`,
    chargeTo: (p: number) => ` · sạc lên ${p}%`,
    backup: (name: string, km: number, delta: number) =>
      `Dự phòng: ${name} (km ${km}, ${delta === 0 ? 'ngang trạm chính' : delta > 0 ? `sau ${delta} km` : `trước ${-delta} km`})`,
  },
  en: {
    title: (route: string) => `Charging plan: ${route}`,
    head: (n: number) => `${n} charging ${n === 1 ? 'stop' : 'stops'}`,
    noStop: 'No charging stop needed',
    stuck: (km: number) => `Not enough fast chargers after km ${km}`,
    allStops: 'Directions through the main stops:',
    stop: (n: number, km: number, name: string) => `Stop ${n} · km ${km} — ${name}`,
    ports: (kw: string, n: number) => `${kw} kW · ${n} DC ${n === 1 ? 'port' : 'ports'}`,
    chargeTo: (p: number) => ` · charge to ${p}%`,
    backup: (name: string, km: number, delta: number) =>
      `Backup: ${name} (km ${km}, ${delta === 0 ? 'level with the main stop' : delta > 0 ? `${delta} km after` : `${-delta} km before`})`,
  },
})

/** Số cổng DC nhanh của một điểm dừng — nơi gọi tra từ dữ liệu cổng. */
type FastPorts = (stationId: string) => number

const link = (s: { station: { lat: number; lng: number } }) => directionsLink({ lat: s.station.lat, lng: s.station.lng })

function stopLines(s: PlanStop, i: number, fastPorts: FastPorts): string[] {
  const lines = [
    L.stop(i + 1, Math.round(s.item.atKm), s.item.station.name),
    L.ports(fmtKw(s.kw), fastPorts(s.item.station.entityId)) + (s.chargeMin !== null ? L.chargeTo(s.toPct) : ''),
    link(s.item),
  ]
  for (const b of s.backups) lines.push(...backupLines(b))
  return lines
}

function backupLines(b: BackupStop): string[] {
  return [
    `  ${L.backup(b.item.station.name, Math.round(b.item.atKm), Math.round(b.deltaKm))}`,
    `  ${L.ports(fmtKw(b.kw), b.fastPorts)}`,
    `  ${link(b.item)}`,
  ]
}

/**
 * `routeLabel` "Hà Nội → Vinh"; `mapsUrl` = link chỉ đường qua các trạm chính (null = không có).
 */
export function planShareText(plan: ChargePlan, routeLabel: string, mapsUrl: string | null, fastPorts: FastPorts): string {
  const head = !plan.ok ? L.stuck(Math.round(plan.stuckAtKm)) : plan.stops.length ? L.head(plan.stops.length) : L.noStop
  const parts = [[L.title(routeLabel), head].join('\n')]
  if (mapsUrl) parts.push(`${L.allStops}\n${mapsUrl}`)
  plan.stops.forEach((s, i) => parts.push(stopLines(s, i, fastPorts).join('\n')))
  return parts.join('\n\n')
}
