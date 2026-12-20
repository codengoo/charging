/**
 * Client của `/api/*` (worker/api.ts) + dịch đoạn chia sẻ / link Google Maps thành các chặng có
 * toạ độ. Port phần mạng của MapsLink.kt, HereRouting.path, HerePlaces và
 * MapViewModel.handleSharedText (charge-map-android).
 */
import type { GeoPoint } from '../lib/geo'
import { firstUrl, hasFix, isShortLink, parseMapsUrl, type Avoid, type TripStop } from '../lib/mapsLink'
import type { RoutePath } from './tripTypes'
import { parseHereRoutes, type HereRoute } from './here'
import { pick } from '../i18n'
import { HttpError, fetchJson } from '../lib/http'

/** Một chặng đã có toạ độ, kèm tên để hiện. */
export interface TripPoint {
  label: string
  lat: number
  lng: number
}

/** Kết quả đọc link: chặng có toạ độ + những gì link ghi thêm (xem ParsedLink). */
export interface ResolvedTrip {
  points: TripPoint[]
  /** vias[i] = điểm kéo tuyến giữa points[i] và points[i+1]; dài bằng `points`. */
  vias: GeoPoint[][]
  avoid: Avoid
  googleRoute: number | null
}

/** Một điểm gửi HERE; `pass` = chỉ đi qua (điểm kéo tuyến), không tạo chặng dừng. */
export type Waypoint = GeoPoint & { pass?: boolean }

/** Lỗi có câu tiếng Việt hiện thẳng cho người dùng. */
export class TripError extends Error {}

export const MSG = pick({
  vi: {
    badLink: 'Không đọc được liên kết Google Maps này.',
    badStop: 'Không xác định được một trong các điểm của hành trình.',
    noGps: 'Chưa lấy được vị trí của bạn — bật định vị rồi thử lại.',
    noRoute: 'Không tìm được đường giữa các điểm này. Kiểm tra mạng rồi thử lại.',
    tooFast: 'Gọi quá nhanh, thử lại sau ít phút.',
    noKey: 'Máy chủ chưa cấu hình dịch vụ tìm đường.',
    myLocation: 'Vị trí của tôi',
  },
  en: {
    badLink: "Couldn't read this Google Maps link.",
    badStop: "Couldn't locate one of the stops on this trip.",
    noGps: "Couldn't get your location — turn on location services and try again.",
    noRoute: "Couldn't find a route between these points. Check your connection and try again.",
    tooFast: 'Too many requests, try again in a few minutes.',
    noKey: 'The server has no routing service configured.',
    myLocation: 'My location',
  },
  zh: {
    badLink: '无法读取此 Google 地图链接。',
    badStop: '无法定位此行程中的某个途经点。',
    noGps: '无法获取您的位置 — 请开启定位服务后重试。',
    noRoute: '找不到这些地点之间的路线。请检查网络连接后重试。',
    tooFast: '请求过于频繁，请几分钟后再试。',
    noKey: '服务器未配置路线服务。',
    myLocation: '我的位置',
  },
  ja: {
    badLink: 'この Google マップのリンクを読み取れませんでした。',
    badStop: 'このルートの経由地の一つが見つかりませんでした。',
    noGps: '現在地を取得できません。位置情報サービスをオンにして再度お試しください。',
    noRoute: 'これらの地点間のルートが見つかりません。接続を確認して再度お試しください。',
    tooFast: 'リクエストが多すぎます。数分後にもう一度お試しください。',
    noKey: 'サーバーにルート検索サービスが設定されていません。',
    myLocation: '現在地',
  },
})

async function api<T>(path: string, signal: AbortSignal): Promise<T | null> {
  try {
    return await fetchJson<T>(path, { signal })
  } catch (e) {
    if (!(e instanceof HttpError)) throw e
    if (e.status === 0) throw e.cause
    if (e.status === 429) throw new TripError(MSG.tooFast)
    if (e.status === 503) throw new TripError(MSG.noKey)
    return null
  }
}

/** Mở link rút gọn ở Worker; null nếu không mở được. */
export async function expandLink(url: string, signal: AbortSignal): Promise<string | null> {
  const r = await api<{ url?: string }>(`/api/maps-link?url=${encodeURIComponent(url)}`, signal)
  return r?.url ?? null
}

interface HereItems {
  items?: Array<{ title?: string; address?: { label?: string }; position?: { lat?: number; lng?: number } }>
}

/** Tên → toạ độ. Có `at` thì HERE xếp kết quả gần đó trước (discover). */
export async function geocode(q: string, at: GeoPoint | null, signal: AbortSignal): Promise<TripPoint | null> {
  const params = new URLSearchParams({ q })
  if (at) params.set('at', `${at.lat},${at.lng}`)
  const r = await api<HereItems>(`/api/geocode?${params}`, signal)
  const it = r?.items?.[0]
  const lat = it?.position?.lat
  const lng = it?.position?.lng
  if (typeof lat !== 'number' || typeof lng !== 'number') return null
  return { label: it?.title || q, lat, lng }
}

/** Một gợi ý địa chỉ (địa điểm hay dùng). */
export interface PlaceHit {
  label: string
  address: string
  lat: number
  lng: number
}

/** Gợi ý khi gõ địa chỉ: tối đa 5 kết quả, ưu tiên gần `at` nếu có. */
export async function searchAddress(q: string, at: GeoPoint | null, signal: AbortSignal): Promise<PlaceHit[]> {
  const params = new URLSearchParams({ q, limit: '5' })
  if (at) params.set('at', `${at.lat},${at.lng}`)
  const r = await api<HereItems>(`/api/geocode?${params}`, signal)
  const out: PlaceHit[] = []
  for (const it of r?.items ?? []) {
    const lat = it.position?.lat
    const lng = it.position?.lng
    if (typeof lat !== 'number' || typeof lng !== 'number') continue
    const label = it.title?.trim() || q
    const address = it.address?.label?.trim() ?? ''
    out.push({ label, address: address === label ? '' : address, lat, lng })
  }
  return out
}

/**
 * Link Google Maps của MỘT địa điểm (hoặc link chỉ đường — lấy điểm đến) → địa điểm. Toạ độ có sẵn
 * trong link thì dùng thẳng, không thì nhờ HERE đoán theo tên. Không đọc được → null.
 */
export async function placeFromLink(text: string, near: GeoPoint | null, signal: AbortSignal): Promise<PlaceHit | null> {
  const raw = firstUrl(text)
  if (!raw) return null
  const full = isShortLink(raw) ? await expandLink(raw, signal) : raw
  const stop = full ? parseMapsUrl(full)?.stops.at(-1) : undefined
  if (!stop) return null
  if (hasFix(stop)) {
    const label = stop.text?.trim() || (await reverse(stop, signal).catch(() => null)) || `${stop.lat.toFixed(5)}, ${stop.lng.toFixed(5)}`
    return { label, address: '', lat: stop.lat, lng: stop.lng }
  }
  const g = stop.text ? await geocode(stop.text, near, signal) : null
  return g ? { label: g.label, address: '', lat: g.lat, lng: g.lng } : null
}

/** Toạ độ → tên chỗ; null khi hỏng (nơi gọi phải có đường lui). */
export async function reverse(p: GeoPoint, signal: AbortSignal): Promise<string | null> {
  const r = await api<HereItems>(`/api/revgeocode?at=${p.lat},${p.lng}`, signal)
  const it = r?.items?.[0]
  return it?.title?.trim() || it?.address?.label?.trim() || null
}

/** Chặng xen kẽ điểm kéo tuyến, đúng thứ tự đi. */
export function waypointsOf(stops: GeoPoint[], vias: GeoPoint[][]): Waypoint[] {
  return stops.flatMap((p, i): Waypoint[] => [
    { lat: p.lat, lng: p.lng },
    ...(i < stops.length - 1 ? (vias[i] ?? []).map((v) => ({ lat: v.lat, lng: v.lng, pass: true })) : []),
  ])
}

/** `alt` = số tuyến khác muốn xin thêm (Worker bỏ qua khi có điểm giữa). Rỗng = không tìm được. */
export async function fetchRoutes(
  waypoints: Waypoint[],
  opts: { alt: number; avoid: Avoid },
  signal: AbortSignal,
): Promise<RoutePath[]> {
  if (waypoints.length < 2) return []
  const params = new URLSearchParams({ stops: waypoints.map((p) => `${p.lat},${p.lng}${p.pass ? '!p' : ''}`).join(';') })
  if (opts.alt > 0) params.set('alt', String(opts.alt))
  const avoid = (['toll', 'highway', 'ferry'] as const).filter((k) => opts.avoid[k])
  if (avoid.length) params.set('avoid', avoid.join(','))
  const body = await api<HereRoute>(`/api/route?${params}`, signal)
  const routes = body ? parseHereRoutes(body) : []
  // Phòng HERE từ chối `alternatives` với tổ hợp nào đó: xin lại đúng một tuyến.
  if (routes.length === 0 && opts.alt > 0) return fetchRoutes(waypoints, { ...opts, alt: 0 }, signal)
  return routes
}

/**
 * Một chặng → điểm có toạ độ và tên. Ưu tiên toạ độ có sẵn trong link: Google đã chốt địa điểm,
 * đổi tên qua HERE có thể ra chỗ khác cùng tên.
 */
async function resolvePoint(stop: TripStop, near: GeoPoint | null, signal: AbortSignal): Promise<TripPoint | null> {
  if (hasFix(stop)) {
    // Không có tên thì xin tên chỗ; hỏng mạng thì lùi về toạ độ rút gọn.
    const label =
      stop.text?.trim() || (await reverse(stop, signal).catch(() => null)) || `${stop.lat.toFixed(4)}, ${stop.lng.toFixed(4)}`
    return { label, lat: stop.lat, lng: stop.lng }
  }
  const q = stop.text?.trim()
  return q ? geocode(q, near, signal) : null
}

/**
 * Đoạn chia sẻ / link → các chặng có toạ độ, điểm đi đầu tiên. Google BỎ điểm đi khỏi link khi đó
 * là vị trí hiện tại, nên link một chặng là chuyện thường: lấy GPS làm điểm đi.
 */
export async function resolveTrip(
  text: string,
  here: () => Promise<GeoPoint | null>,
  signal: AbortSignal,
): Promise<ResolvedTrip> {
  const raw = firstUrl(text)
  if (!raw) throw new TripError(MSG.badLink)
  const full = isShortLink(raw) ? await expandLink(raw, signal) : raw
  const parsed = full ? parseMapsUrl(full) : null
  if (!parsed) throw new TripError(MSG.badLink)
  const stops = parsed.stops

  const needGps = stops.length === 1
  const me = needGps || stops.some((s) => !hasFix(s)) ? await here() : null
  const resolved = await Promise.all(stops.map((s) => resolvePoint(s, me, signal)))
  if (resolved.some((p) => p === null)) throw new TripError(MSG.badStop)
  const points = resolved as TripPoint[]

  const vias = parsed.vias
  if (needGps) {
    if (!me) throw new TripError(MSG.noGps)
    points.unshift({ label: MSG.myLocation, lat: me.lat, lng: me.lng })
    vias.unshift([])
  }
  return { points, vias, avoid: parsed.avoid, googleRoute: parsed.googleRoute }
}
