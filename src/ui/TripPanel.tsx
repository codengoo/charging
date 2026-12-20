import { Fragment, useEffect, useRef, useState, type FormEvent } from 'react'
import { Drawer as DrawerPrimitive } from 'vaul'
import { Check, ChevronDown, ChevronUp, ClipboardPaste, ExternalLink, History, Loader2, Navigation, RotateCcw, Route, Share2, X, Zap } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/chip'
import { Input } from '@/components/ui/input'
import { fmtDistance, fmtKw, fmtMinutes } from '@/lib/format'
import type { RouteHits } from '../data/routeCorridor'
import type { TripState } from '../data/useTrip'
import { TRIP_RADII, type TripRadius } from '../data/tripTypes'
import type { Station, StationPower } from '../data/types'
import { FAST_KW, KW_BANDS, KW_BAND_LABEL, kwActive, tierOf, type KwBand } from '../data/stations'
import { TIER_COLORS } from '../map/pins'
import { pick } from '../i18n'
import { arrivalPct, avgKmh, driveKwh, type ArrivalEstimate, type BatteryReading } from '../data/battery'
import type { Vehicle } from '../data/vehicles'
import { BatteryControl, DANGER_PCT, fmtRange, pctOf, pctTone } from './BatteryControl'
import { PLAN_MIN_DC_KW, passByKm, type ChargePlan, type PlanStop } from '../data/chargePlan'
import { chargeCost, fmtVnd, tripCosts } from '../data/cost'
import { planMapsLink } from '../data/planLink'
import { fastPortsOf } from '../data/planBackups'
import { planShareText } from '../data/planShare'
import { directionsLink } from '../lib/mapsLink'
import { useFlash } from './useQrCanvas'
import { nextFiveMinutes, planTimeline } from '../data/eta'
import type { RecentTrip } from '../data/recentTrips'
import type { RouteSummary } from '../app/useTripPlan'
import { useWeatherMany, weatherAt } from '../data/weather'
import { WeatherChip } from './WeatherBox'
import type { RoutePath } from '../data/tripTypes'
import type { TripPoint } from '../data/trip'
import { LOCALE } from '../i18n'
import type { Avoid } from '../lib/mapsLink'
import { useIsMobile } from '@/hooks/use-media-query'
import type { Place } from '../data/places'
import { PlaceChips, stopLabel } from './PlaceChips'
import { readStr, writeStr } from '@/lib/storage'

const L = pick({
  vi: {
    title: 'Trạm dọc đường',
    collapse: 'Thu bảng trạm dọc đường',
    expand: 'Mở bảng trạm dọc đường',
    openPanel: 'Mở bảng',
    closeTrip: 'Đóng hành trình',
    placeholder: 'Dán link chỉ đường Google Maps',
    linkAria: 'Link Google Maps',
    paste: 'Dán từ bộ nhớ tạm',
    find: 'Tìm',
    fromRoute: 'Cách tuyến',
    power: 'Công suất',
    listAria: 'Trạm theo thứ tự trên đường',
    offRoute: (d: string) => `cách tuyến ${d}`,
    viaExit: 'phải ra cao tốc',
    exitDetour: (km: number) => `phải ra cao tốc, vòng thêm ~${km} km`,
    maxKw: (kw: string) => ` · tối đa ${kw} kW`,
    resolving: 'Đang đọc liên kết…',
    routing: 'Đang tính đường và tìm trạm…',
    error: 'Có lỗi xảy ra.',
    via: (n: number) => `qua ${n} điểm dừng · `,
    count: (n: number, km: number) => `${n} trạm trong ${km} km`,
    cap: (n: number) => ` (hiện ${n} trạm sát tuyến nhất)`,
    idle: 'Mở Google Maps, chỉ đường rồi bấm Chia sẻ → Trạm sạc, hoặc dán link vào đây.',
    lastReachable: (r: number) => `Trạm cuối còn kịp (còn ≥ ${r}% pin)`,
    noneReachable: (p: number, r: number) => `Với ${p}% pin, không trạm nào chắc chắn tới được (còn ≥ ${r}%)`,
    pctAria: (p: number) => `còn khoảng ${p}% pin khi tới`,
    plan: 'Lên kế hoạch sạc',
    planAria: 'Các điểm dừng sạc theo kế hoạch',
    stop: (n: number) => `Dừng ${n}`,
    stopLine: (arrive: string, to: number, charge: string | null, kw: string) =>
      `tới ${arrive}` + (charge ? ` · sạc lên ${to}% ~${charge} (${kw} kW)` : ` · ${kw} kW`),
    noStop: (arrive: string) => `Không cần dừng sạc — tới nơi còn ${arrive}.`,
    planOk: (n: number, charge: string, total: string, arrive: string) =>
      `${n} điểm dừng · sạc ~${charge} · tới nơi sau ~${total}, còn ${arrive}.`,
    planFail: (km: number) =>
      `Không đủ trạm sạc nhanh (DC ≥ ${PLAN_MIN_DC_KW} kW) sau km ${km} — thử mở rộng hành lang, bỏ lọc công suất hoặc xuất phát với nhiều pin hơn.`,
    planNote: (r: number) => `Ước tính: ghé trạm xa nhất còn ≥ ${r}% pin, sạc lên 80% (điểm cuối sạc vừa đủ tới nơi). Ưu tiên trạm vào thẳng; chỉ ra cao tốc khi chặng đó không còn trạm nào khác. Đổi mức dự phòng trong Xe của bạn.`,
    routes: 'Tuyến đường',
    routeCard: (km: number, n: number) => `${km} km · ${n} trạm`,
    routePlan: (stops: number, min: string) => (stops ? `${stops} lần sạc · ${min}` : 'không cần sạc'),
    routeStuck: 'thiếu trạm sạc nhanh',
    googleHint: (n: number) => `Trên Google bạn chọn tuyến thứ ${n} — chạm tuyến khớp bên dưới hoặc trên bản đồ.`,
    avoid: 'Tránh',
    avoidOpt: { toll: 'Thu phí', highway: 'Cao tốc', ferry: 'Phà' },
    options: 'Tuỳ chọn',
    optsShow: 'Mở tuỳ chọn',
    optsHide: 'Thu tuỳ chọn',
    allPower: 'mọi công suất',
    noAvoid: 'không tránh',
    avoidSum: (s: string) => `tránh ${s.toLowerCase()}`,
    planOn: 'kế hoạch sạc',
    planCost: (c: string) => `Tiền sạc dọc đường ${c}`,
    tripCost: (ev: string | null, fuel: string) => `Cả chuyến: điện ${ev ?? 'miễn phí'} · xe xăng ${fuel}`,
    tripCostNote: 'Điện tính cả phần pin có sẵn lúc xuất phát.',
    elev: (up: string, down: string) => `Đã tính độ dốc: leo ~${up} m, đổ dốc ~${down} m.`,
    openMaps: 'Mở trong Google Maps',
    depart: 'Đi lúc',
    recentTrips: 'Hành trình gần đây',
    removeTrip: (t: string) => `Bỏ ${t} khỏi danh sách`,
    arriveAt: (t: string) => `tới nơi ~${t}`,
    nextDay: ' (hôm sau)',
    backups: (n: number) => `${n} trạm dự phòng`,
    backupsAria: (stop: number) => `Trạm dự phòng cho điểm dừng ${stop}`,
    backupsHide: 'Ẩn trạm dự phòng',
    noBackup: 'Không có trạm dự phòng trong tầm',
    backupWhere: (delta: number, crow: string) =>
      `${delta === 0 ? 'ngang trạm chính' : delta > 0 ? `sau ${delta} km` : `trước ${-delta} km`} · cách trạm chính ${crow}`,
    backupPorts: (n: number, kw: string) => `${n} cổng DC · ${kw} kW`,
    backupArrive: (r: string) => `tới ${r}`,
    promote: 'Đổi làm điểm dừng',
    promoteAria: (name: string) => `Đổi ${name} làm điểm dừng và tính lại kế hoạch`,
    directions: 'Chỉ đường',
    pinned: 'Kế hoạch theo trạm bạn đã đổi.',
    resetPlan: 'Về kế hoạch đề xuất',
    sharePlan: 'Chia sẻ kế hoạch',
    shareCopied: 'Đã chép kế hoạch',
  },
  en: {
    title: 'Along route',
    collapse: 'Collapse along-route panel',
    expand: 'Expand along-route panel',
    openPanel: 'Expand panel',
    closeTrip: 'Close trip',
    placeholder: 'Paste a Google Maps directions link',
    linkAria: 'Google Maps link',
    paste: 'Paste from clipboard',
    find: 'Find',
    fromRoute: 'From route',
    power: 'Power',
    listAria: 'Stations in order along the route',
    offRoute: (d: string) => `${d} from route`,
    viaExit: 'exit the highway',
    exitDetour: (km: number) => `exit the highway, ~${km} km detour`,
    maxKw: (kw: string) => ` · up to ${kw} kW`,
    resolving: 'Reading link…',
    routing: 'Calculating route and finding stations…',
    error: 'Something went wrong.',
    via: (n: number) => `via ${n} ${n === 1 ? 'stop' : 'stops'} · `,
    count: (n: number, km: number) => `${n} ${n === 1 ? 'station' : 'stations'} within ${km} km`,
    cap: (n: number) => ` (showing ${n} closest to the route)`,
    idle: 'In Google Maps, get directions and tap Share → Trạm Sạc, or paste the link here.',
    lastReachable: (r: number) => `Last station you can reach (≥ ${r}% battery left)`,
    noneReachable: (p: number, r: number) => `With ${p}% battery, no station is safely reachable (≥ ${r}% left)`,
    pctAria: (p: number) => `about ${p}% battery left on arrival`,
    plan: 'Plan charging stops',
    planAria: 'Planned charging stops',
    stop: (n: number) => `Stop ${n}`,
    stopLine: (arrive: string, to: number, charge: string | null, kw: string) =>
      `arrive ${arrive}` + (charge ? ` · charge to ${to}% ~${charge} (${kw} kW)` : ` · ${kw} kW`),
    noStop: (arrive: string) => `No charging stop needed — you'll arrive with ${arrive}.`,
    planOk: (n: number, charge: string, total: string, arrive: string) =>
      `${n} ${n === 1 ? 'stop' : 'stops'} · ~${charge} charging · arrive in ~${total} with ${arrive}.`,
    planFail: (km: number) =>
      `Not enough fast chargers (DC ≥ ${PLAN_MIN_DC_KW} kW) after km ${km} — try a wider corridor, fewer power filters or more starting battery.`,
    planNote: (r: number) => `Estimate: stop at the farthest station with ≥ ${r}% left, charge to 80% (just enough at the last stop). Prefers stations you can drive straight into; exits the highway only when a leg has no other option. Change the reserve in Your car.`,
    routes: 'Routes',
    routeCard: (km: number, n: number) => `${km} km · ${n} ${n === 1 ? 'station' : 'stations'}`,
    routePlan: (stops: number, min: string) => (stops ? `${stops} ${stops === 1 ? 'stop' : 'stops'} · ${min}` : 'no charging needed'),
    routeStuck: 'not enough fast chargers',
    googleHint: (n: number) => `In Google Maps you picked route ${n} — tap the matching one below or on the map.`,
    avoid: 'Avoid',
    avoidOpt: { toll: 'Tolls', highway: 'Highways', ferry: 'Ferries' },
    options: 'Options',
    optsShow: 'Show options',
    optsHide: 'Hide options',
    allPower: 'all power levels',
    noAvoid: 'no avoids',
    avoidSum: (s: string) => `avoid ${s.toLowerCase()}`,
    planOn: 'charging plan',
    planCost: (c: string) => `Charging cost on the way ${c}`,
    tripCost: (ev: string | null, fuel: string) => `Whole trip: electricity ${ev ?? 'free'} · petrol car ${fuel}`,
    tripCostNote: 'Electricity includes the battery you start with.',
    elev: (up: string, down: string) => `Includes elevation: ~${up} m up, ~${down} m down.`,
    openMaps: 'Open in Google Maps',
    depart: 'Leave at',
    recentTrips: 'Recent trips',
    removeTrip: (t: string) => `Remove ${t} from the list`,
    arriveAt: (t: string) => `arrive ~${t}`,
    nextDay: ' (next day)',
    backups: (n: number) => `${n} backup ${n === 1 ? 'station' : 'stations'}`,
    backupsAria: (stop: number) => `Backup stations for stop ${stop}`,
    backupsHide: 'Hide backup stations',
    noBackup: 'No backup station within range',
    backupWhere: (delta: number, crow: string) =>
      `${delta === 0 ? 'level with the main stop' : delta > 0 ? `${delta} km after` : `${-delta} km before`} · ${crow} from the main stop`,
    backupPorts: (n: number, kw: string) => `${n} DC ${n === 1 ? 'port' : 'ports'} · ${kw} kW`,
    backupArrive: (r: string) => `arrive ${r}`,
    promote: 'Make it the stop',
    promoteAria: (name: string) => `Make ${name} the stop and recompute the plan`,
    directions: 'Directions',
    pinned: 'Plan follows the stations you switched to.',
    resetPlan: 'Back to suggested plan',
    sharePlan: 'Share plan',
    shareCopied: 'Plan copied',
  },
  zh: {
    title: '沿途',
    collapse: '收起沿途面板',
    expand: '展开沿途面板',
    openPanel: '展开面板',
    closeTrip: '关闭行程',
    placeholder: '粘贴 Google 地图导航链接',
    linkAria: 'Google 地图链接',
    paste: '从剪贴板粘贴',
    find: '查找',
    fromRoute: '距路线',
    power: '功率',
    listAria: '沿路线依次排列的充电站',
    offRoute: (d: string) => `距路线 ${d}`,
    viaExit: '需下高速',
    exitDetour: (km: number) => `需下高速，绕行约 ${km} 公里`,
    maxKw: (kw: string) => ` · 最高 ${kw} kW`,
    resolving: '正在读取链接…',
    routing: '正在计算路线并查找充电站…',
    error: '出现错误。',
    via: (n: number) => `途经 ${n} 个地点 · `,
    count: (n: number, km: number) => `${km} 公里范围内 ${n} 个充电站`,
    cap: (n: number) => `（显示离路线最近的 ${n} 个）`,
    idle: '在 Google 地图中获取路线后，点按“分享”→ Trạm Sạc，或将链接粘贴到这里。',
    lastReachable: (r: number) => `可到达的最后一个充电站（剩余电量 ≥ ${r}%）`,
    noneReachable: (p: number, r: number) => `以 ${p}% 的电量，没有可安全到达的充电站（剩余 ≥ ${r}%）`,
    pctAria: (p: number) => `到达时约剩 ${p}% 电量`,
    plan: '规划充电停靠',
    planAria: '已规划的充电停靠点',
    stop: (n: number) => `停靠点 ${n}`,
    stopLine: (arrive: string, to: number, charge: string | null, kw: string) =>
      `到达时 ${arrive}` + (charge ? ` · 充至 ${to}% 约 ${charge}（${kw} kW）` : ` · ${kw} kW`),
    noStop: (arrive: string) => `无需中途充电 — 到达时剩余 ${arrive}。`,
    planOk: (n: number, charge: string, total: string, arrive: string) =>
      `${n} 次停靠 · 充电约 ${charge} · 约 ${total}后到达，剩余 ${arrive}。`,
    planFail: (km: number) =>
      `第 ${km} 公里后快充站（直流 ≥ ${PLAN_MIN_DC_KW} kW）不足 — 请尝试扩大沿途范围、减少功率筛选或提高出发电量。`,
    planNote: (r: number) => `估算方式：在剩余 ≥ ${r}% 时能到达的最远充电站停靠，充至 80%（最后一站只充够即可）。优先选择可直接驶入的充电站；仅当某段没有其他选择时才下高速。可在“我的车辆”中更改保留电量。`,
    routes: '路线',
    routeCard: (km: number, n: number) => `${km} km · ${n} 个充电站`,
    routePlan: (stops: number, min: string) => (stops ? `${stops} 次停靠 · ${min}` : '无需充电'),
    routeStuck: '快充站不足',
    googleHint: (n: number) => `您在 Google 地图中选择了路线 ${n} — 请在下方或地图上点按对应路线。`,
    avoid: '避开',
    avoidOpt: { toll: '收费路段', highway: '高速公路', ferry: '轮渡' },
    options: '选项',
    optsShow: '显示选项',
    optsHide: '隐藏选项',
    allPower: '所有功率',
    noAvoid: '不避开',
    avoidSum: (s: string) => `避开${s}`,
    planOn: '充电计划',
    planCost: (c: string) => `途中充电费用 ${c}`,
    tripCost: (ev: string | null, fuel: string) => `全程：电费 ${ev ?? '免费'} · 燃油车 ${fuel}`,
    tripCostNote: '电费包含出发时已有的电量。',
    elev: (up: string, down: string) => `已计入海拔：上坡约 ${up} 米，下坡约 ${down} 米。`,
    openMaps: '在 Google 地图中打开',
    depart: '出发时间',
    recentTrips: '最近的行程',
    removeTrip: (t: string) => `从列表中删除 ${t}`,
    arriveAt: (t: string) => `约 ${t} 到达`,
    nextDay: '（次日）',
    backups: (n: number) => `${n} 个备选充电站`,
    backupsAria: (stop: number) => `停靠点 ${stop} 的备选充电站`,
    backupsHide: '隐藏备选充电站',
    noBackup: '范围内没有备选充电站',
    backupWhere: (delta: number, crow: string) =>
      `${delta === 0 ? '与主停靠点同处' : delta > 0 ? `之后 ${delta} 公里` : `之前 ${-delta} 公里`} · 距主停靠点 ${crow}`,
    backupPorts: (n: number, kw: string) => `${n} 个直流充电口 · ${kw} kW`,
    backupArrive: (r: string) => `到达时 ${r}`,
    promote: '设为停靠点',
    promoteAria: (name: string) => `将 ${name} 设为停靠点并重新计算计划`,
    directions: '导航',
    pinned: '计划已按您更换的充电站调整。',
    resetPlan: '恢复建议计划',
    sharePlan: '分享计划',
    shareCopied: '已复制计划',
  },
  ja: {
    title: 'ルート沿い',
    collapse: 'ルート沿いパネルを閉じる',
    expand: 'ルート沿いパネルを開く',
    openPanel: 'パネルを開く',
    closeTrip: 'ルートを閉じる',
    placeholder: 'Google マップのリンクを貼り付け',
    linkAria: 'Google マップのリンク',
    paste: 'クリップボードから貼り付け',
    find: '検索',
    fromRoute: 'ルートから',
    power: '出力',
    listAria: 'ルート沿いの充電スポット（順番）',
    offRoute: (d: string) => `ルートから ${d}`,
    viaExit: '高速道路を降りる',
    exitDetour: (km: number) => `高速道路を降りる・約 ${km} km の寄り道`,
    maxKw: (kw: string) => ` · 最大 ${kw} kW`,
    resolving: 'リンクを読み取り中…',
    routing: 'ルートを計算して充電スポットを検索中…',
    error: 'エラーが発生しました。',
    via: (n: number) => `経由地 ${n} か所 · `,
    count: (n: number, km: number) => `${km} km以内の充電スポット ${n} 件`,
    cap: (n: number) => `（ルートに近い ${n} 件を表示）`,
    idle: 'Google マップでルートを検索し、「共有」→ Trạm Sạc をタップするか、ここにリンクを貼り付けてください。',
    lastReachable: (r: number) => `到着できる最後のスポット（残量 ${r}% 以上）`,
    noneReachable: (p: number, r: number) => `残量 ${p}% では安全に到着できるスポットがありません（残量 ${r}% 以上）`,
    pctAria: (p: number) => `到着時の残量 約 ${p}%`,
    plan: '充電計画を立てる',
    planAria: '計画した充電地点',
    stop: (n: number) => `充電地点 ${n}`,
    stopLine: (arrive: string, to: number, charge: string | null, kw: string) =>
      `到着時 ${arrive}` + (charge ? ` · ${to}% まで約 ${charge}（${kw} kW）` : ` · ${kw} kW`),
    noStop: (arrive: string) => `途中の充電は不要です — 到着時の残量 ${arrive}。`,
    planOk: (n: number, charge: string, total: string, arrive: string) =>
      `充電 ${n} 回 · 充電 約 ${charge} · 約 ${total}で到着、残量 ${arrive}。`,
    planFail: (km: number) =>
      `${km} km地点以降は急速充電器（DC ${PLAN_MIN_DC_KW} kW 以上）が足りません。ルートからの距離を広げる、出力の絞り込みを減らす、出発時の残量を増やすなどをお試しください。`,
    planNote: (r: number) => `見積もり方法：残量 ${r}% 以上で到着できる最も遠いスポットで止まり、80% まで充電します（最後の充電地点は必要な分だけ）。そのまま入れるスポットを優先し、ほかに選択肢がない区間だけ高速道路を降ります。予備の残量は「あなたの車」で変更できます。`,
    routes: 'ルート',
    routeCard: (km: number, n: number) => `${km} km · ${n} 件`,
    routePlan: (stops: number, min: string) => (stops ? `充電 ${stops} 回 · ${min}` : '充電不要'),
    routeStuck: '急速充電器が不足',
    googleHint: (n: number) => `Google マップではルート ${n} を選んでいました。下の一覧か地図で同じルートをタップしてください。`,
    avoid: '回避',
    avoidOpt: { toll: '有料道路', highway: '高速道路', ferry: 'フェリー' },
    options: 'オプション',
    optsShow: 'オプションを表示',
    optsHide: 'オプションを隠す',
    allPower: 'すべての出力',
    noAvoid: '回避なし',
    avoidSum: (s: string) => `${s}を回避`,
    planOn: '充電計画',
    planCost: (c: string) => `途中の充電費用 ${c}`,
    tripCost: (ev: string | null, fuel: string) => `全行程：電気代 ${ev ?? '無料'} · ガソリン車 ${fuel}`,
    tripCostNote: '電気代には出発時の残量分も含みます。',
    elev: (up: string, down: string) => `高低差を含む：上り約 ${up} m、下り約 ${down} m。`,
    openMaps: 'Google マップで開く',
    depart: '出発時刻',
    recentTrips: '最近のルート',
    removeTrip: (t: string) => `${t} を一覧から削除`,
    arriveAt: (t: string) => `${t} 頃到着`,
    nextDay: '（翌日）',
    backups: (n: number) => `予備のスポット ${n} 件`,
    backupsAria: (stop: number) => `充電地点 ${stop} の予備スポット`,
    backupsHide: '予備のスポットを隠す',
    noBackup: '範囲内に予備のスポットはありません',
    backupWhere: (delta: number, crow: string) =>
      `${delta === 0 ? 'メインの充電地点と同じ位置' : delta > 0 ? `${delta} km 先` : `${-delta} km 手前`} · メインの充電地点から ${crow}`,
    backupPorts: (n: number, kw: string) => `急速充電口 ${n} 口 · ${kw} kW`,
    backupArrive: (r: string) => `到着時 ${r}`,
    promote: '充電地点にする',
    promoteAria: (name: string) => `${name} を充電地点にして計画を再計算`,
    directions: 'ルート',
    pinned: '計画は変更したスポットに合わせています。',
    resetPlan: 'おすすめの計画に戻す',
    sharePlan: '計画を共有',
    shareCopied: '計画をコピーしました',
  },
})

interface Props {
  /** Đang mở hành trình. Đóng thì vẫn gắn để drawer chạy hiệu ứng trượt xuống. */
  visible: boolean
  trip: TripState
  hits: RouteHits
  power: Map<string, StationPower> | null
  /** Đang mở chi tiết trạm: tự thu bảng xuống để không che (giống `detailOpen` bên Android). */
  stationOpen: boolean
  onOpen: (text: string) => void
  onRadius: (km: TripRadius) => void
  /** Số trạm của từng tuyến (rỗng khi chỉ có một tuyến). */
  routeTotals: number[]
  /** Kế hoạch sạc tóm tắt từng tuyến (rỗng khi chưa chọn xe / chỉ một tuyến). */
  routeSummaries: (RouteSummary | null)[]
  onSelectRoute: (i: number) => void
  onAvoid: (avoid: Avoid) => void
  /** Mức công suất đang lọc (rỗng = tất cả). Đổi ở đây là đổi luôn Cài đặt hiển thị. */
  kwBands: KwBand[]
  onKwBands: (bands: KwBand[]) => void
  onPick: (st: Station) => void
  /** Địa điểm hay dùng: chip Từ / Tới khi chưa có tuyến, và tên chặng trùng địa điểm. */
  places: Place[]
  onRouteTo: (to: Place, from: Place | null) => void
  onManagePlaces: () => void
  onClose: () => void
  /** Xe đã chọn (null = không ước tính pin) + % pin lúc xuất phát. */
  vehicle: Vehicle | null
  climate: boolean
  /** Pin dự phòng tối thiểu (%). */
  reservePct: number
  /** Giá sạc đ/kWh — tiền sạc từng điểm dừng + tổng; 0 = miễn phí, ẩn. */
  pricePerKwh: number
  /** So với xe xăng (Settings). */
  fuelPer100: number
  fuelPrice: number
  /** kWh thêm do độ dốc giữa hai km trên tuyến; thiếu = HERE không trả độ cao. */
  climb?: (fromKm: number, toKm: number) => number
  /** Tổng mét leo / xuống cả tuyến. */
  elevation: { up: number; down: number } | null
  battery: BatteryReading | null
  batteryStale: boolean
  onBattery: (pct: number) => void
  /** Kế hoạch dừng sạc (App tính khi bật — bản đồ cũng chỉ vẽ điểm dừng). */
  planOn: boolean
  plan: ChargePlan | null
  onTogglePlan: () => void
  /** Kế hoạch đang theo trạm dự phòng người dùng đã đổi làm điểm dừng. */
  planPinned: boolean
  /** Đổi trạm dự phòng `stationId` của điểm dừng `stopIdx` thành điểm dừng, tính lại phần sau. */
  onPromote: (stopIdx: number, stationId: string) => void
  onResetPlan: () => void
  /** "Hà Nội → Vinh" — tiêu đề đoạn chia sẻ kế hoạch. */
  tripLabel: string
  /** Hành trình mở gần đây — hiện khi chưa có tuyến, bấm là mở lại. */
  recentTrips: RecentTrip[]
  onRemoveTrip: (link: string) => void
}

/**
 * Bảng "Trạm dọc đường". KHÔNG phải hộp thoại modal: bản đồ phía sau vẫn kéo/zoom được để xem
 * tuyến, và bảng chi tiết trạm mở đè lên được. Điện thoại: dải dưới đáy, bấm tay cầm để thu/mở.
 * Màn rộng: thẻ nổi góc trái.
 */
export function TripPanel({ visible, trip: tripNow, hits: hitsNow, power, stationOpen, onOpen, onRadius, routeTotals, routeSummaries, onSelectRoute, onAvoid, kwBands, onKwBands, onPick, places, onRouteTo, onManagePlaces, onClose, vehicle, climate, reservePct, pricePerKwh, fuelPer100, fuelPrice, climb, elevation, battery, batteryStale, onBattery, planOn, plan, onTogglePlan, planPinned, onPromote, onResetPlan, tripLabel, recentTrips, onRemoveTrip }: Props) {
  // Đóng xong App xoá hành trình ngay; giữ bản lúc còn mở để bảng không chớp sang trạng thái trống
  // trong lúc trượt xuống.
  const last = useRef({ trip: tripNow, hits: hitsNow })
  if (visible) last.current = { trip: tripNow, hits: hitsNow }
  const { trip, hits } = visible ? { trip: tripNow, hits: hitsNow } : last.current
  const [text, setText] = useState(trip.link ?? '')
  const isMobile = useIsMobile()
  // Màn rộng: thẻ nổi thu/mở. Điện thoại: drawer vaul 3 mốc, "thu" = mốc thấp (chỉ còn tiêu đề).
  const [expanded, setExpanded] = useState(true)
  const [snap, setSnap] = useState<number | string | null>(TRIP_SNAP_MID)
  const open = isMobile ? snap !== TRIP_SNAP_PEEK : expanded
  const setOpen = (v: boolean) => (isMobile ? setSnap(v ? TRIP_SNAP_MID : TRIP_SNAP_PEEK) : setExpanded(v))
  // Link đổi từ ngoài (mở /trip?link=…, share target) → ô nhập theo.
  useEffect(() => setText(trip.link ?? ''), [trip.link])
  // Mở lại hành trình → về mốc giữa.
  useEffect(() => {
    if (visible) setSnap(TRIP_SNAP_MID)
  }, [visible])
  useEffect(() => {
    if (stationOpen) {
      setExpanded(false)
      setSnap(TRIP_SNAP_PEEK)
    }
  }, [stationOpen])
  const [optsOpen, setOptsOpen] = useState(readOptsOpen)
  function toggleOpts() {
    setOptsOpen((v) => {
      saveOptsOpen(!v)
      return !v
    })
  }

  const shownBands = kwActive(kwBands) ? kwBands : KW_BANDS
  function toggleBand(b: KwBand) {
    const on = shownBands.includes(b)
    if (on && shownBands.length === 1) return // giữ ít nhất một mức
    onKwBands(KW_BANDS.filter((x) => (x === b ? !on : shownBands.includes(x))))
  }

  const busy = trip.status === 'resolving' || trip.status === 'routing'

  // % pin khi ngang qua từng trạm: rẽ vào rồi quay ra tuyến (2 × accessKm: độ lệch, cộng quãng ra nút giao nếu phải ra cao tốc), tốc độ trung bình cả tuyến.
  const startPct = pctOf(battery)
  const route = trip.route
  const estimates: ArrivalEstimate[] | null =
    vehicle && route && trip.status === 'ready'
      ? hits.items.map((h) =>
          arrivalPct(startPct, passByKm(h), avgKmh(route.meters, route.seconds), vehicle, climate, climb?.(0, h.atKm) ?? 0),
        )
      : null
  let lastOk = -1
  if (estimates) for (let i = 0; i < estimates.length; i++) if (estimates[i].low >= reservePct) lastOk = i
  // Từ trạm đầu tiên SAU vạch còn kịp mà pin bi quan < DANGER_PCT (chữ đỏ) trở xuống: nền đỏ.
  let dangerFrom = -1
  if (estimates) dangerFrom = estimates.findIndex((e, i) => i > lastOk && e.low < DANGER_PCT)

  function submit(e: FormEvent) {
    e.preventDefault()
    if (text.trim()) {
      onOpen(text.trim())
      setOpen(true)
    }
  }

  async function paste() {
    try {
      const t = (await navigator.clipboard.readText()).trim()
      if (t) {
        setText(t)
        onOpen(t)
      }
    } catch {
      // Trình duyệt chặn đọc clipboard — người dùng dán tay vào ô.
    }
  }

  const inner = (
    <>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-label={open ? L.collapse : L.expand}
        className="flex justify-center pt-2 pb-1 sm:hidden"
      >
        <span className="h-1.5 w-10 rounded-full bg-muted-foreground/30" />
      </button>

      <header className="flex items-center gap-2 px-4 pt-1 sm:pt-3">
        <Route className="size-5 shrink-0 text-brand" aria-hidden />
        <h2 className="min-w-0 flex-1 truncate text-base font-bold">
          {trip.stops.length > 1 ? trip.stops.map((s) => stopLabel(s, places)).join(' → ') : L.title}
        </h2>
        {!open && (
          <Button variant="ghost" size="icon-sm" aria-label={L.openPanel} onClick={() => setOpen(true)}>
            <ChevronUp />
          </Button>
        )}
        <Button variant="ghost" size="icon-sm" aria-label={L.closeTrip} onClick={onClose}>
          <X />
        </Button>
      </header>

      <p className={`px-4 pt-1 pb-2 text-xs ${trip.status === 'error' ? 'text-destructive' : 'text-muted-foreground'}`}>
        {busy && <Loader2 className="mr-1 inline size-3.5 animate-spin align-[-2px]" aria-hidden />}
        {summary(trip, hits)}
      </p>

      {/* Điện thoại luôn dựng thân bảng (mốc thấp chỉ đẩy nó xuống dưới mép màn hình) để kéo lên là thấy ngay. */}
      {(isMobile || expanded) && (
        // Cả thân bảng cuộn chung: hộp cấu hình + thẻ tuyến đã cao, để riêng danh sách cuộn thì nó bị ép về 0.
        // overflow-x-hidden: overflow-y-auto kéo theo cuộn ngang, phần lề âm -mx-4 sẽ kéo lệch được.
        // pt-1: vùng cuộn cắt mọi thứ tràn ra — chừa chỗ cho viền focus (ring 3px) của ô link.
        <div
          className={`flex min-h-0 flex-1 flex-col gap-2 overflow-x-hidden overscroll-contain px-4 pt-1 pb-3 [&>*]:shrink-0 ${
            // Điện thoại: chỉ cuộn khi bảng ở mốc cao nhất — mốc thấp hơn thì cú vuốt là kéo bảng (vaul).
            !isMobile || snap === 1 ? 'overflow-y-auto' : 'overflow-y-hidden'
          }`}
        >
          <form onSubmit={submit} className="flex gap-2">
            <Input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={L.placeholder}
              aria-label={L.linkAria}
              className="min-w-0"
              inputMode="url"
            />
            <Button type="button" variant="outline" size="icon" aria-label={L.paste} onClick={paste}>
              <ClipboardPaste />
            </Button>
            <Button type="submit" variant="brand" disabled={!text.trim() || busy}>
              {L.find}
            </Button>
          </form>

          {/* Chưa có tuyến: chọn nhanh Từ / Tới địa điểm đã lưu. */}
          {(trip.status === 'idle' || trip.status === 'error') && (
            <PlaceChips places={places} onRoute={onRouteTo} onManage={onManagePlaces} />
          )}

          {(trip.status === 'idle' || trip.status === 'error') && recentTrips.length > 0 && (
            <section className="flex flex-col" aria-label={L.recentTrips}>
              <h3 className="pt-1 pb-0.5 text-xs font-semibold text-muted-foreground">{L.recentTrips}</h3>
              <ul className="-mx-2 flex flex-col">
                {recentTrips.map((t) => (
                  <li key={t.link} className="flex items-center">
                    <button
                      type="button"
                      onClick={() => {
                        setText(t.link)
                        onOpen(t.link)
                      }}
                      className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-muted"
                    >
                      <History className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                      <span className="truncate">{t.label}</span>
                    </button>
                    <Button variant="ghost" size="icon-sm" aria-label={L.removeTrip(t.label)} onClick={() => onRemoveTrip(t.link)}>
                      <X />
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {trip.routes.length > 1 && (
            <RoutePicker trip={trip} totals={routeTotals} summaries={routeSummaries} onSelect={onSelectRoute} />
          )}

          {/* Cấu hình tìm trạm: hộp riêng, cách hẳn ô link. Chip nền trắng để nổi trên nền xám.
              Thu lại được (nhớ trên máy) — thu thì chỉ còn một dòng tóm tắt. */}
          <div className="mt-2 flex flex-col gap-3 rounded-xl bg-muted/70 p-3">
            <button
              type="button"
              onClick={toggleOpts}
              aria-expanded={optsOpen}
              aria-label={optsOpen ? L.optsHide : L.optsShow}
              className="-m-1 flex items-center gap-2 rounded-lg p-1 text-left"
            >
              <span className="text-xs font-semibold text-foreground">{L.options}</span>
              {!optsOpen && (
                <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                  {optsSummary(trip, shownBands, estimates ? startPct : null, planOn)}
                </span>
              )}
              <ChevronDown
                className={`ml-auto size-4 shrink-0 text-muted-foreground transition-transform ${optsOpen ? 'rotate-180' : ''}`}
                aria-hidden
              />
            </button>

            {optsOpen && (
              <>
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs text-muted-foreground">{L.fromRoute}</span>
                  <div className="flex flex-wrap gap-1.5">
                    {TRIP_RADII.map((km) => (
                      <Chip key={km} size="sm" variant="outline" selected={trip.radiusKm === km} onClick={() => onRadius(km)}>
                        {km} km
                      </Chip>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className="text-xs text-muted-foreground">{L.avoid}</span>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label={L.avoid}>
                    {AVOID_KEYS.map((k) => (
                      <Chip
                        key={k}
                        size="sm"
                        variant="outline"
                        selected={trip.avoid[k]}
                        disabled={busy}
                        aria-pressed={trip.avoid[k]}
                        onClick={() => onAvoid({ ...trip.avoid, [k]: !trip.avoid[k] })}
                      >
                        {L.avoidOpt[k]}
                      </Chip>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className="text-xs text-muted-foreground">{L.power}</span>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label={L.power}>
                    {KW_BANDS.map((b) => (
                      <Chip key={b} size="sm" variant="outline" selected={shownBands.includes(b)} onClick={() => toggleBand(b)}>
                        {KW_BAND_LABEL[b]}
                      </Chip>
                    ))}
                  </div>
                </div>

                {estimates && (
                  <>
                    <BatteryControl reading={battery} stale={batteryStale} onChange={onBattery} compact />
                    <Chip size="sm" variant="outline" selected={planOn} onClick={onTogglePlan} className="self-start">
                      <Zap />
                      {L.plan}
                    </Chip>
                  </>
                )}
              </>
            )}
          </div>

          {planOn && plan && (
            <PlanView
              plan={plan}
              reservePct={reservePct}
              vehicle={vehicle}
              climate={climate}
              prices={{ pricePerKwh, fuelPer100, fuelPrice }}
              stops={trip.stops}
              route={trip.route}
              climb={climb}
              elevation={elevation}
              onPick={onPick}
              power={power}
              pinned={planPinned}
              onPromote={onPromote}
              onReset={onResetPlan}
              tripLabel={tripLabel}
            />
          )}

          {!(planOn && plan) && hits.items.length > 0 && (
            <ul className="-mx-4 px-4" aria-label={L.listAria}>
              {estimates && lastOk === -1 && <ZoneEdge tone="warn" text={L.noneReachable(startPct, reservePct)} />}
              {hits.items.map(({ station, atKm, offsetKm, viaExit }, i) => {
                const p = power?.get(station.entityId)
                const est = estimates?.[i]
                return (
                  <Fragment key={station.entityId}>
                    {i === dangerFrom && <ZoneEdge tone="danger" under="warn" />}
                    <li
                      className={`${
                        // Ngay trên mép răng cưa thì bỏ kẻ dưới — răng cưa đã là ranh giới.
                        i === lastOk || i === dangerFrom - 1 ? '' : 'border-b border-border/60 last:border-b-0'
                      } ${
                        // Vùng không chắc / dễ hết pin: nền tràn hết bề ngang, nối liền với mép răng cưa.
                        dangerFrom >= 0 && i >= dangerFrom
                          ? `-mx-4 px-4 ${ZONE_BG.danger}`
                          : estimates && i > lastOk
                            ? `-mx-4 px-4 ${ZONE_BG.warn}`
                            : ''
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onPick(station)}
                        className="flex w-full items-center gap-3 py-2.5 text-left"
                      >
                        <span className="w-14 shrink-0 text-sm font-semibold tabular-nums text-brand">
                          km {Math.round(atKm)}
                        </span>
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="line-clamp-2 text-[15px] leading-snug">{station.name}</span>
                          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                            <span
                              className="size-2 shrink-0 rounded-full"
                              style={{ background: TIER_COLORS[tierOf(p)] }}
                              aria-hidden
                            />
                            {viaExit ? L.viaExit : L.offRoute(fmtDistance(offsetKm))}
                            {p ? L.maxKw(fmtKw(p.maxKw)) : ''}
                          </span>
                        </span>
                        {est && <ArrivalPct est={est} />}
                      </button>
                    </li>
                    {i === lastOk && i < hits.items.length - 1 && <ZoneEdge tone="warn" text={L.lastReachable(reservePct)} />}
                  </Fragment>
                )
              })}
            </ul>
          )}
        </div>
      )}
    </>
  )

  if (isMobile) {
    return (
      // Không chặn bản đồ (modal={false}, không lớp phủ), không vuốt để đóng — đóng bằng nút ✕.
      // snapPoints: vaul tự chia cử chỉ — chưa ở mốc cao nhất thì vuốt là kéo bảng, ở mốc cao nhất mới cuộn.
      <DrawerPrimitive.Root
        open={visible}
        modal={false}
        dismissible={false}
        snapPoints={TRIP_SNAPS}
        activeSnapPoint={snap}
        setActiveSnapPoint={setSnap}
      >
        <DrawerPrimitive.Portal>
          <DrawerPrimitive.Content
            aria-label={L.title}
            aria-describedby={undefined}
            // Không tự focus ô link khi mở (bàn phím bật lên che bản đồ).
            onOpenAutoFocus={(e) => e.preventDefault()}
            style={{ height: TRIP_SHEET_FULL }}
            className="fixed inset-x-0 bottom-0 z-[6] flex flex-col rounded-t-2xl bg-card pb-[max(1rem,env(safe-area-inset-bottom))] shadow-[0_-8px_30px_rgba(0,0,0,0.12)] outline-none"
          >
            <DrawerPrimitive.Title className="sr-only">{L.title}</DrawerPrimitive.Title>
            {inner}
          </DrawerPrimitive.Content>
        </DrawerPrimitive.Portal>
      </DrawerPrimitive.Root>
    )
  }

  if (!visible) return null
  return (
    <section
      aria-label={L.title}
      className="absolute bottom-14 left-3 z-[6] flex max-h-[calc(100dvh-11rem)] w-[380px] flex-col rounded-2xl bg-card shadow-xl"
    >
      {inner}
    </section>
  )
}

const AVOID_KEYS = ['toll', 'highway', 'ferry'] as const

/**
 * Mốc snap của bảng Dọc đường trên điện thoại: thấp (tay cầm + tiêu đề + dòng tóm tắt), 60% màn
 * hình, gần full. Bảng cao cố định TRIP_SHEET_FULL, vaul dịch xuống theo mốc.
 */
const TRIP_SNAP_PEEK = '118px'
const TRIP_SNAP_MID = 0.6
const TRIP_SNAPS = [TRIP_SNAP_PEEK, TRIP_SNAP_MID, 1]
const TRIP_SHEET_FULL = 'calc(100dvh - env(safe-area-inset-top) - 8px)'

/** Hộp tuỳ chọn đang mở hay thu — tiện ích riêng từng máy, lỗi storage thì mặc định mở. */
const OPTS_KEY = 'tramsac.tripOpts'
const readOptsOpen = (): boolean => readStr(OPTS_KEY) !== '0'
/** Chế độ riêng tư chặn localStorage — chỉ mất phần nhớ. */
const saveOptsOpen = (open: boolean) => writeStr(OPTS_KEY, open ? '1' : '0')

/** "2 km · tránh thu phí · ≥ 120 kW, 60–119 kW · 55%" — dòng tóm tắt khi hộp tuỳ chọn thu lại. */
function optsSummary(trip: TripState, bands: KwBand[], pct: number | null, planOn: boolean): string {
  const avoided = AVOID_KEYS.filter((k) => trip.avoid[k]).map((k) => L.avoidOpt[k])
  return [
    `${trip.radiusKm} km`,
    avoided.length ? L.avoidSum(avoided.join(', ')) : L.noAvoid,
    bands.length === KW_BANDS.length ? L.allPower : bands.map((b) => KW_BAND_LABEL[b]).join(', '),
    pct === null ? null : `${pct}%`,
    planOn ? L.planOn : null,
  ]
    .filter(Boolean)
    .join(' · ')
}

/**
 * Các tuyến HERE gợi ý (khi đi thẳng 2 điểm). Thứ tự khác Google nên chỉ gợi ý bằng chữ
 * khi người dùng đã chọn tuyến khác tuyến đầu trên Google (`!5iN`).
 */
function RoutePicker({
  trip,
  totals,
  summaries,
  onSelect,
}: {
  trip: TripState
  totals: number[]
  /** Kế hoạch sạc tóm tắt từng tuyến (rỗng khi chưa chọn xe). */
  summaries: (RouteSummary | null)[]
  onSelect: (i: number) => void
}) {
  return (
    <div className="flex flex-col gap-1.5">
      {trip.googleRoute !== null && trip.googleRoute > 0 && (
        <p className="text-xs text-muted-foreground">{L.googleHint(trip.googleRoute + 1)}</p>
      )}
      <div role="radiogroup" aria-label={L.routes} className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 no-scrollbar">
        {trip.routes.map((r, i) => {
          const on = i === trip.routeIdx
          return (
            <button
              key={i}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onSelect(i)}
              className={`shrink-0 rounded-xl border px-3 py-2 text-left text-xs tabular-nums transition-colors ${
                on ? 'border-brand bg-brand/10 text-foreground' : 'border-border bg-card text-muted-foreground hover:bg-muted'
              }`}
            >
              <span className={`block text-sm font-semibold ${on ? 'text-brand' : 'text-foreground'}`}>{fmtMinutes(r.seconds)}</span>
              {L.routeCard(Math.round(r.meters / 1000), totals[i] ?? 0)}
              {summaries[i] && (
                <span className={`mt-0.5 flex items-center gap-1 ${summaries[i]!.ok ? '' : 'text-destructive'}`}>
                  <Zap className="size-3 shrink-0" aria-hidden />
                  {summaries[i]!.ok ? L.routePlan(summaries[i]!.stops, fmtMinutes(summaries[i]!.chargeMin * 60)) : L.routeStuck}
                </span>
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** Tóm tắt kế hoạch + danh sách điểm dừng (thay danh sách trạm khi bật). */
function PlanView({
  plan,
  reservePct,
  vehicle,
  climate,
  prices,
  stops,
  route,
  climb,
  elevation,
  onPick,
  power,
  pinned,
  onPromote,
  onReset,
  tripLabel,
}: {
  plan: ChargePlan
  reservePct: number
  vehicle: Vehicle | null
  climate: boolean
  prices: { pricePerKwh: number; fuelPer100: number; fuelPrice: number }
  stops: TripPoint[]
  route: RoutePath | null
  climb?: (fromKm: number, toKm: number) => number
  elevation: { up: number; down: number } | null
  onPick: (st: Station) => void
  power: Map<string, StationPower> | null
  pinned: boolean
  onPromote: (stopIdx: number, stationId: string) => void
  onReset: () => void
  tripLabel: string
}) {
  const { pricePerKwh } = prices
  // Tiền sạc mỗi điểm dừng: từ % khi tới (giữa khoảng ước tính) lên mức sạc tới.
  const costs = plan.stops.map((s) =>
    vehicle && s.chargeMin !== null ? chargeCost((s.arrive.low + s.arrive.high) / 2, s.toPct, vehicle, pricePerKwh) : null,
  )
  const total = costs.reduce<number | null>((sum, c) => (c === null ? sum : (sum ?? 0) + c), null)
  // Cả chuyến so với xe xăng: điện năng xe dùng (giữa khoảng ước tính + độ dốc) cho quãng tuyến.
  const km = route ? route.meters / 1000 : 0
  const whole =
    plan.ok && vehicle && route
      ? tripCosts(driveKwh(km, avgKmh(route.meters, route.seconds), vehicle, climate) + (climb?.(0, km) ?? 0), km, prices)
      : null
  const mapsUrl =
    plan.ok && route && plan.stops.length > 0
      ? planMapsLink(
          stops,
          route.points,
          plan.stops.map((s) => ({ lat: s.item.station.lat, lng: s.item.station.lng, atKm: s.item.atKm })),
        )
      : null
  const meters = (m: number) => (Math.round(m / 10) * 10).toLocaleString(LOCALE)
  // Chia sẻ kế hoạch: điểm dừng + trạm dự phòng, mỗi trạm một link chỉ đường. Không có Web Share → chép.
  const copiedHint = useFlash()
  const sharePlan = async () => {
    const text = planShareText(plan, tripLabel, mapsUrl, (id) => fastPortsOf(power?.get(id)))
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: L.sharePlan, text })
      } catch {
        // Người dùng huỷ bảng chia sẻ — không phải lỗi.
      }
      return
    }
    try {
      await navigator.clipboard.writeText(text)
      copiedHint.flash()
    } catch {
      // bỏ qua
    }
  }
  // Giờ theo đồng hồ: chọn giờ đi (mặc định bây giờ, làm tròn lên 5 phút), không lưu lại.
  const [departMs, setDepartMs] = useState(nextFiveMinutes)
  const times = route ? planTimeline(plan, route, departMs) : null
  // Thời tiết lúc tới từng điểm dừng (5 điểm đầu, dự báo 24 giờ).
  const stopWeather = useWeatherMany(plan.stops.map((s) => s.item.station), true)
  const weatherOf = (i: number) => {
    const st = plan.stops[i].item.station
    const w = stopWeather.get(`${st.lat},${st.lng}`)
    return w && times ? weatherAt(w, times.stops[i].arrive) : null
  }
  const dayOf = (ms: number) => new Date(ms).toDateString()
  const clock = (ms: number) =>
    new Date(ms).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' }) +
    (dayOf(ms) !== dayOf(departMs) ? L.nextDay : '')
  const hhmm = (ms: number) => {
    const d = new Date(ms)
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  }
  const head = !plan.ok
    ? L.planFail(Math.round(plan.stuckAtKm))
    : plan.stops.length === 0
      ? L.noStop(fmtRange(plan.arriveDest))
      : L.planOk(plan.stops.length, fmtMinutes(plan.chargeMin * 60), fmtMinutes(plan.totalSeconds), fmtRange(plan.arriveDest))
  return (
    <>
      <p className={`rounded-xl px-3 py-2 text-sm ${plan.ok ? 'bg-brand/10 text-foreground' : 'bg-destructive/10 text-destructive'}`}>
        {head}
        {plan.ok && times?.arriveDest != null && (
          <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
            <label className="flex items-center gap-1.5">
              {L.depart}
              <input
                type="time"
                value={hhmm(departMs)}
                onChange={(e) => {
                  const [h, m] = e.target.value.split(':').map(Number)
                  if (!Number.isFinite(h) || !Number.isFinite(m)) return
                  const d = new Date()
                  d.setHours(h, m, 0, 0)
                  setDepartMs(d.getTime())
                }}
                className="h-7 rounded-md border border-border bg-card px-1.5 text-sm tabular-nums text-foreground"
              />
            </label>
            <span className="font-semibold">→ {L.arriveAt(clock(times.arriveDest))}</span>
          </span>
        )}
        {plan.ok && total !== null && <span className="block font-semibold">{L.planCost(fmtVnd(total))}</span>}
        {whole?.fuel != null && (
          <span className="mt-0.5 block">
            {L.tripCost(whole.ev === null ? null : fmtVnd(whole.ev), fmtVnd(whole.fuel))}
            <span className="block text-[11px] text-muted-foreground">{L.tripCostNote}</span>
          </span>
        )}
        <span className="mt-0.5 block text-[11px] text-muted-foreground">
          {elevation && `${L.elev(meters(elevation.up), meters(elevation.down))} `}
          {L.planNote(reservePct)}
        </span>
      </p>
      {pinned && (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          {L.pinned}
          <Button variant="outline" size="sm" className="h-7 rounded-full" onClick={onReset}>
            <RotateCcw />
            {L.resetPlan}
          </Button>
        </p>
      )}
      {(mapsUrl || plan.stops.length > 0) && (
        <div className="flex flex-wrap gap-2">
          {mapsUrl && (
            <Button asChild variant="secondary" size="sm" className="rounded-full">
              <a href={mapsUrl} target="_blank" rel="noopener noreferrer">
                <ExternalLink />
                {L.openMaps}
              </a>
            </Button>
          )}
          {plan.stops.length > 0 && (
            <Button variant="secondary" size="sm" className="rounded-full" onClick={() => void sharePlan()}>
              {copiedHint.on ? <Check /> : <Share2 />}
              {copiedHint.on ? L.shareCopied : L.sharePlan}
            </Button>
          )}
        </div>
      )}
      {plan.stops.length > 0 && (
        <ol className="-mx-4 px-4" aria-label={L.planAria}>
          {plan.stops.map((s, i) => (
            <li key={s.item.station.entityId} className="border-b border-border/60 last:border-b-0">
              <button type="button" onClick={() => onPick(s.item.station)} className="flex w-full items-center gap-3 py-2.5 text-left">
                <span className="flex w-14 shrink-0 flex-col text-sm font-semibold tabular-nums text-brand">
                  <span>{L.stop(i + 1)}</span>
                  <span className="text-xs font-normal text-muted-foreground">km {Math.round(s.item.atKm)}</span>
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="line-clamp-2 text-[15px] leading-snug">{s.item.station.name}</span>
                  <span className={`text-xs ${pctTone(s.arrive.low)}`}>
                    {times && (
                      <span className="font-semibold text-foreground tabular-nums">
                        {clock(times.stops[i].arrive)}
                        {s.chargeMin !== null && `–${clock(times.stops[i].leave)}`} ·{' '}
                      </span>
                    )}
                    {weatherOf(i) && (
                      <>
                        <WeatherChip h={weatherOf(i)!} />{' · '}
                      </>
                    )}
                    {L.stopLine(fmtRange(s.arrive), s.toPct, s.chargeMin === null ? null : fmtMinutes(s.chargeMin * 60), fmtKw(s.kw))}
                    {costs[i] !== null && <span className="text-muted-foreground"> · {fmtVnd(costs[i]!)}</span>}
                  </span>
                  {s.item.viaExit && (
                    <span className="text-xs text-[#B45309] dark:text-[#F0A500]">{L.exitDetour(Math.round(s.detourKm))}</span>
                  )}
                </span>
              </button>
              <BackupList stop={s} index={i} onPick={onPick} onPromote={onPromote} />
            </li>
          ))}
        </ol>
      )}
    </>
  )
}

/**
 * Trạm dự phòng dưới một điểm dừng: thu gọn thành một nút "2 trạm dự phòng", mở ra mỗi trạm một dòng
 * (vị trí so với trạm chính, cổng, % khi tới) kèm nút Đổi làm điểm dừng và Chỉ đường.
 */
function BackupList({
  stop,
  index,
  onPick,
  onPromote,
}: {
  stop: PlanStop
  index: number
  onPick: (st: Station) => void
  onPromote: (stopIdx: number, stationId: string) => void
}) {
  const [open, setOpen] = useState(false)
  if (stop.backups.length === 0) {
    return <p className="-mt-1 pb-2 pl-[4.25rem] text-xs text-muted-foreground">{L.noBackup}</p>
  }
  return (
    <div className="-mt-1 pb-2 pl-[4.25rem]">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-1 text-xs font-medium text-brand"
      >
        {open ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
        {open ? L.backupsHide : L.backups(stop.backups.length)}
      </button>
      {open && (
        <ul className="mt-1 flex flex-col gap-2" aria-label={L.backupsAria(index + 1)}>
          {stop.backups.map((b) => (
            <li key={b.item.station.entityId} className="rounded-lg border border-border/60 px-2.5 py-2">
              <button type="button" onClick={() => onPick(b.item.station)} className="flex w-full flex-col text-left">
                <span className="line-clamp-2 text-sm leading-snug">{b.item.station.name}</span>
                <span className="text-xs text-muted-foreground">
                  km {Math.round(b.item.atKm)} · {L.backupWhere(Math.round(b.deltaKm), fmtDistance(b.fromPrimaryKm))}
                </span>
                <span className="flex items-center gap-1.5 text-xs">
                  <span className="size-2 shrink-0 rounded-full" style={{ background: TIER_COLORS[b.kw >= FAST_KW ? 2 : 1] }} aria-hidden />
                  {L.backupPorts(b.fastPorts, fmtKw(b.kw))}
                  <span className={pctTone(b.arrive.low)}> · {L.backupArrive(fmtRange(b.arrive))}</span>
                </span>
                {b.item.viaExit && (
                  <span className="text-xs text-[#B45309] dark:text-[#F0A500]">{L.exitDetour(Math.round(b.detourKm))}</span>
                )}
              </button>
              <span className="mt-1.5 flex flex-wrap gap-1.5">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 rounded-full text-xs"
                  aria-label={L.promoteAria(b.item.station.name)}
                  onClick={() => onPromote(index, b.item.station.entityId)}
                >
                  <Zap />
                  {L.promote}
                </Button>
                <Button asChild variant="ghost" size="sm" className="h-7 rounded-full text-xs">
                  <a href={directionsLink({ lat: b.item.station.lat, lng: b.item.station.lng })} target="_blank" rel="noopener noreferrer">
                    <Navigation />
                    {L.directions}
                  </a>
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** Số giữa của khoảng ước tính; không tới được thì gạch đỏ. */
function ArrivalPct({ est }: { est: ArrivalEstimate }) {
  const mid = Math.round((est.low + est.high) / 2)
  if (est.high < 0) return <span className="w-11 shrink-0 text-right text-sm font-semibold text-destructive">—</span>
  return (
    <span
      className={`w-11 shrink-0 text-right text-sm font-semibold tabular-nums ${pctTone(est.low)}`}
      aria-label={L.pctAria(Math.max(0, mid))}
    >
      ~{Math.max(0, mid)}%
    </span>
  )
}

/** Vạch ngăn giữa trạm còn kịp và trạm có thể không tới được. */
/** Nền vùng "không chắc tới được" (vàng) và "dễ hết pin" (đỏ) — mép răng cưa và các trạm phía sau dùng chung. */
const ZONE_BG = { warn: 'bg-gold/12', danger: 'bg-destructive/10' } as const
/** Mép răng cưa: mask SVG (răng nhọn lên) trên nền của vùng, nên màu ăn theo giao diện sáng/tối. */
const ZIGZAG_MASK = `url("data:image/svg+xml,${encodeURIComponent(
  "<svg xmlns='http://www.w3.org/2000/svg' width='14' height='7' viewBox='0 0 14 7'><path d='M0 7 7 0 14 7Z'/></svg>",
)}")`

/**
 * Mép trên của một vùng: từ đây trở xuống nền vàng (không chắc kịp) hoặc đỏ (dễ hết pin), mép
 * răng cưa. Vùng vàng kèm một dòng chữ; vùng đỏ chỉ có mép — chữ % đỏ đã nói đủ.
 */
function ZoneEdge({ tone, text, under }: { tone: keyof typeof ZONE_BG; text?: string; under?: keyof typeof ZONE_BG }) {
  return (
    // `under`: nền vùng phía trên (lộ ra giữa các răng) — mép đỏ luôn nằm ngay sau vùng vàng.
    <li role="separator" aria-label={text} className={`-mx-4 ${under ? `pt-1 ${ZONE_BG[under]}` : 'mt-1'}`}>
      <div
        aria-hidden
        className={`h-[7px] ${ZONE_BG[tone]}`}
        style={{ maskImage: ZIGZAG_MASK, WebkitMaskImage: ZIGZAG_MASK, maskSize: '14px 7px', WebkitMaskSize: '14px 7px', maskRepeat: 'repeat-x', WebkitMaskRepeat: 'repeat-x' }}
      />
      {text && (
        <div className={`px-4 pt-1.5 pb-1 text-xs font-medium text-warn ${ZONE_BG[tone]}`}>{text}</div>
      )}
    </li>
  )
}

function summary(trip: TripState, hits: RouteHits): string {
  switch (trip.status) {
    case 'resolving':
      return L.resolving
    case 'routing':
      return L.routing
    case 'error':
      return trip.error ?? L.error
    case 'ready': {
      const r = trip.route
      if (!r) return ''
      const via = trip.stops.length > 2 ? L.via(trip.stops.length - 2) : ''
      const count = L.count(hits.total, trip.radiusKm)
      const cap = hits.total > hits.items.length ? L.cap(hits.items.length) : ''
      return `${via}${Math.round(r.meters / 1000)} km · ${fmtMinutes(r.seconds)} · ${count}${cap}`
    }
    default:
      return L.idle
  }
}

