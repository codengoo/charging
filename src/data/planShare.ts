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
  zh: {
    title: (route: string) => `充电计划：${route}`,
    head: (n: number) => `${n} 次充电停靠`,
    noStop: '无需中途充电',
    stuck: (km: number) => `第 ${km} 公里后快充站不足`,
    allStops: '途经主要停靠点的导航：',
    stop: (n: number, km: number, name: string) => `停靠点 ${n} · 第 ${km} 公里 — ${name}`,
    ports: (kw: string, n: number) => `${kw} kW · ${n} 个直流充电口`,
    chargeTo: (p: number) => ` · 充至 ${p}%`,
    backup: (name: string, km: number, delta: number) =>
      `备选：${name}（第 ${km} 公里，${delta === 0 ? '与主停靠点同处' : delta > 0 ? `之后 ${delta} 公里` : `之前 ${-delta} 公里`}）`,
  },
  ja: {
    title: (route: string) => `充電計画：${route}`,
    head: (n: number) => `充電 ${n} 回`,
    noStop: '途中の充電は不要です',
    stuck: (km: number) => `${km} km地点以降は急速充電器が足りません`,
    allStops: '主な充電地点を経由するルート：',
    stop: (n: number, km: number, name: string) => `充電地点 ${n} · ${km} km地点 — ${name}`,
    ports: (kw: string, n: number) => `${kw} kW · 急速充電口 ${n} 口`,
    chargeTo: (p: number) => ` · ${p}% まで充電`,
    backup: (name: string, km: number, delta: number) =>
      `予備：${name}（${km} km地点、${delta === 0 ? 'メインの充電地点と同じ位置' : delta > 0 ? `${delta} km 先` : `${-delta} km 手前`}）`,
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
