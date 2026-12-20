import { useEffect, useMemo, useState } from 'react'
import { Chip } from '@/components/ui/chip'
import { placeName, type Place } from '../data/places'
import { placeIcon } from './PlacesSheet'
import { Loader2, LocateFixed } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { kwActive, kwLabel, nearestStations, passesFilters, tierOf, type Filters, type StationIndex } from '../data/stations'
import type { Station, StationPower } from '../data/types'
import { TIER_COLORS } from '../map/pins'
import { ChargerDot } from './ChargerDot'
import { fmtDistance, fmtKw } from '@/lib/format'
import { cachedDrive, type DriveInfo } from '../data/drive'
import type { GeoPoint, GpsResult } from '../lib/geo'
import { pick } from '../i18n'
import { AppSheet } from './AppSheet'
import { StationRow } from './StationRow'

const L = pick({
  vi: {
    driving: 'Quãng đường lái xe',
    straight: 'Đường chim bay',
    nearYou: 'Trạm gần bạn',
    nearCenter: 'Trạm gần tâm bản đồ',
    nearPlace: (n: string) => `Trạm gần ${n}`,
    straightHint: ' · khoảng cách theo đường chim bay.',
    me: 'Vị trí của tôi',
    originAria: 'Tìm trạm gần',
    power: (label: string) => `công suất ${label}`,
    none: (f: string) => `Không có trạm đang hoạt động${f ? ` ${f}` : ''} trong khoảng 110 km.`,
    count: (n: number, f: string) => `${n} trạm đang hoạt động${f ? ` ${f}` : ''} gần nhất`,
    gpsHint: ' · ~ là đường chim bay, mở trạm để xem quãng đường lái xe.',
    noGpsHint: ' · Bật định vị để xếp theo chỗ bạn đứng.',
    useGps: 'Dùng vị trí của tôi',
    gpsDenied: 'Trình duyệt đang chặn vị trí. Bật lại quyền Vị trí cho trang này trong cài đặt trình duyệt / điện thoại rồi thử lại.',
    gpsFailed: 'Chưa lấy được vị trí — kiểm tra định vị của máy rồi thử lại.',
  },
  en: {
    driving: 'Driving distance',
    straight: 'Straight-line distance',
    nearYou: 'Stations near you',
    nearCenter: 'Stations near map center',
    nearPlace: (n: string) => `Stations near ${n}`,
    straightHint: ' · straight-line distances.',
    me: 'My location',
    originAria: 'Find stations near',
    power: (label: string) => `at ${label}`,
    none: (f: string) => `No operating stations${f ? ` ${f}` : ''} within about 110 km.`,
    count: (n: number, f: string) =>
      `${n} nearest operating ${n === 1 ? 'station' : 'stations'}${f ? ` ${f}` : ''}`,
    gpsHint: ' · ~ is straight-line; open a station to see driving distance.',
    noGpsHint: ' · Turn on location to sort by where you are.',
    useGps: 'Use my location',
    gpsDenied: 'Location is blocked for this site. Allow Location in your browser / phone settings, then try again.',
    gpsFailed: "Couldn't get your location — check your device's location services and try again.",
  },
  zh: {
    driving: '驾车距离',
    straight: '直线距离',
    nearYou: '附近的充电站',
    nearCenter: '地图中心附近的充电站',
    nearPlace: (n: string) => `${n}附近的充电站`,
    straightHint: ' · 直线距离。',
    me: '我的位置',
    originAria: '查找附近充电站的位置',
    power: (label: string) => `（${label}）`,
    none: (f: string) => `约 110 公里内没有营业中的充电站${f}。`,
    count: (n: number, f: string) =>
      `最近的 ${n} 个营业中充电站${f}`,
    gpsHint: ' · ~ 为直线距离；打开充电站可查看驾车距离。',
    noGpsHint: ' · 开启定位即可按您的位置排序。',
    useGps: '使用我的位置',
    gpsDenied: '此网站的定位权限已被阻止。请在浏览器 / 手机设置中允许定位后重试。',
    gpsFailed: '无法获取您的位置 — 请检查设备的定位服务后重试。',
  },
  ja: {
    driving: '道のりの距離',
    straight: '直線距離',
    nearYou: '近くの充電スポット',
    nearCenter: '地図の中心付近の充電スポット',
    nearPlace: (n: string) => `${n}付近の充電スポット`,
    straightHint: ' · 直線距離です。',
    me: '現在地',
    originAria: '充電スポットを探す地点',
    power: (label: string) => `（${label}）`,
    none: (f: string) => `約110 km以内に営業中の充電スポット${f}はありません。`,
    count: (n: number, f: string) =>
      `最寄りの営業中の充電スポット${f} ${n} 件`,
    gpsHint: ' · ~ は直線距離です。スポットを開くと道のりの距離が表示されます。',
    noGpsHint: ' · 位置情報をオンにすると現在地から近い順に並びます。',
    useGps: '現在地を使う',
    gpsDenied: 'このサイトの位置情報がブロックされています。ブラウザ / スマートフォンの設定で位置情報を許可してから再度お試しください。',
    gpsFailed: '現在地を取得できませんでした。端末の位置情報サービスを確認して再度お試しください。',
  },
})

/**
 * Trạm đã mở (có quãng đường lái trong cache) hiện km đường thật; còn lại là đường chim bay,
 * ghi rõ để không lẫn. Thứ tự vẫn theo chim bay — xem data/drive.ts vì sao không dùng Matrix.
 */
function Distance({ drive, straightKm }: { drive: DriveInfo | null | undefined; straightKm: number }) {
  if (drive) {
    return (
      <span className="text-sm font-semibold" title={L.driving}>
        {fmtDistance(drive.meters / 1000)}
      </span>
    )
  }
  return (
    <span className="text-sm font-semibold" title={L.straight}>
      ~{fmtDistance(straightKm)}
    </span>
  )
}

/** 20 trạm, quét tối đa 10 vòng ô lưới (~110 km). */
const LIMIT = 20
const MAX_RING = 10

interface Props {
  /** Giữ component gắn và chỉ đổi `open` — gỡ hẳn khi đóng thì mất hiệu ứng trôi xuống. */
  open: boolean
  index: StationIndex
  power: Map<string, StationPower> | null
  filters: Filters
  /** Chụp lúc mở bảng — kéo bản đồ sau bảng thì danh sách không nhảy. */
  origin: { lat: number; lng: number }
  fromGps: boolean
  /** Gốc là một địa điểm / điểm chạm giữ ("Nhà", tên chỗ) — thay tiêu đề, không mời bật GPS. */
  originLabel?: string | null
  /** Địa điểm hay dùng — hàng chip đổi gốc (Vị trí của tôi / Nhà / Công ty…). */
  places?: Place[]
  /** null = vị trí của tôi. */
  onOrigin?: (place: Place | null) => void
  /** Điểm gốc của quãng đường lái (useStableOrigin) — để mượn kết quả cache của trạm đã mở. */
  driveOrigin: GeoPoint | null
  /** Xin vị trí (chỉ hiện nút khi chưa có GPS). Thành công thì App đổi `origin` + `fromGps`. */
  onRequestGps: () => Promise<GpsResult>
  onPick: (st: Station) => void
  onClose: () => void
}


/** Các trạm đang hoạt động gần nhất, theo đúng bộ lọc công suất đang bật trên bản đồ. */
export function NearbySheet({ open, index, power, filters, origin, fromGps, originLabel, places = [], onOrigin, driveOrigin, onRequestGps, onPick, onClose }: Props) {
  const [locating, setLocating] = useState(false)
  const [gpsError, setGpsError] = useState<GpsResult | null>(null)
  // Sheet giữ gắn khi đóng — mở lại thì bỏ lỗi GPS của lần trước.
  useEffect(() => {
    if (open) setGpsError(null)
  }, [open])

  async function requestGps() {
    setLocating(true)
    setGpsError(null)
    const r = await onRequestGps()
    setLocating(false)
    if (r !== 'ok') setGpsError(r)
  }

  const items = useMemo(() => {
    // "Đã lưu" bỏ qua ở đây (đã có bảng Danh sách); trạm không hoạt động luôn bỏ — đang cần sạc.
    const f: Filters = { ...filters, favoritesOnly: false, activeOnly: true }
    return nearestStations(index, origin.lat, origin.lng, LIMIT, (st) => passesFilters(st, f, power), MAX_RING)
  }, [index, power, filters, origin])

  const filterLabel = kwActive(filters.kw) ? L.power(kwLabel(filters.kw)) : ''

  return (
    <AppSheet
      open={open}
      onClose={onClose}
      title={originLabel ? L.nearPlace(originLabel) : fromGps ? L.nearYou : L.nearCenter}
      description={
        <>
          {items.length === 0 ? L.none(filterLabel) : L.count(items.length, filterLabel)}
          {originLabel ? L.straightHint : fromGps ? L.gpsHint : L.noGpsHint}
        </>
      }
    >
      {places.length > 0 && onOrigin && (
        <div className="-mx-1 mt-2 flex gap-1.5 overflow-x-auto px-1 py-1 no-scrollbar" role="group" aria-label={L.originAria}>
          {/* "Vị trí của tôi" xin GPS luôn (gộp với nút "Dùng vị trí của tôi" — không hiện hai nút trùng). */}
          <Chip size="sm" variant="outline" selected={!originLabel && fromGps} disabled={locating} onClick={requestGps} className="shrink-0">
            {locating ? <Loader2 className="animate-spin" /> : <LocateFixed />}
            {L.me}
          </Chip>
          {places.map((p) => {
            const Icon = placeIcon(p.kind)
            return (
              <Chip key={p.id} size="sm" variant="outline" selected={originLabel === placeName(p)} onClick={() => onOrigin(p)} className="shrink-0">
                <Icon />
                {placeName(p)}
              </Chip>
            )
          })}
        </div>
      )}

      {((!fromGps && !originLabel) || gpsError) && (
        <div className="mt-2 flex flex-col gap-1.5">
          {/* Có hàng chip địa điểm thì chip "Vị trí của tôi" đã làm việc này. */}
          {!(places.length > 0 && onOrigin) && !fromGps && !originLabel && (
            <Button variant="brand" size="sm" className="self-start" disabled={locating} onClick={requestGps}>
              {locating ? <Loader2 className="animate-spin" /> : <LocateFixed />}
              {L.useGps}
            </Button>
          )}
          {gpsError && (
            <p role="alert" className="text-xs text-destructive">
              {gpsError === 'denied' ? L.gpsDenied : L.gpsFailed}
            </p>
          )}
        </div>
      )}

      <ul className="mt-2 flex flex-col">
        {items.map((st) => {
          const p = power?.get(st.entityId)
          return (
            <StationRow
              key={st.entityId}
              leading={<ChargerDot color={TIER_COLORS[tierOf(p)]} className="size-8" />}
              title={st.name}
              subtitle={st.address}
              trailing={
                <>
                  <Distance drive={fromGps ? cachedDrive(driveOrigin, st) : undefined} straightKm={st.distanceKm} />
                  {p && <span className="text-xs text-muted-foreground">{fmtKw(p.maxKw)} kW</span>}
                </>
              }
              onClick={() => onPick(st)}
            />
          )
        })}
      </ul>
    </AppSheet>
  )
}
