/**
 * Trạm dự phòng người dùng đã đổi thành trạm chính, nhớ theo hành trình (link + tuyến) trên máy —
 * mở lại hành trình (kể cả lúc mất mạng, tuyến lấy từ cache) thì kế hoạch vẫn như lúc rời đi.
 * Giữ PINS_MAX hành trình gần nhất, như Hành trình gần đây.
 */
import type { FixedStop } from './chargePlan'
import { readJson, writeJson } from '../lib/storage'

export interface PlanPins {
  /** pinKey(link, routeIdx). */
  key: string
  fixed: FixedStop[]
  at: number
}

const KEY = 'tramsac.planPins'
export const PINS_MAX = 5

export const pinKey = (link: string, routeIdx: number): string => `${routeIdx}|${link}`

function isFixed(v: unknown): v is FixedStop {
  if (!v || typeof v !== 'object') return false
  const o = v as Partial<FixedStop>
  return typeof o.id === 'string' && !!o.id && (o.toPct === null || (typeof o.toPct === 'number' && Number.isFinite(o.toPct)))
}

export function parsePins(v: unknown): PlanPins[] {
  if (!Array.isArray(v)) return []
  const out: PlanPins[] = []
  for (const e of v) {
    if (!e || typeof e !== 'object') continue
    const o = e as Partial<PlanPins>
    if (typeof o.key !== 'string' || typeof o.at !== 'number' || !Array.isArray(o.fixed)) continue
    if (o.fixed.length === 0 || !o.fixed.every(isFixed)) continue
    out.push({ key: o.key, fixed: o.fixed.map((f) => ({ id: f.id, toPct: f.toPct })), at: o.at })
  }
  return out.slice(0, PINS_MAX)
}

/** Ghi (đưa lên đầu) hoặc xoá (`fixed` rỗng) các điểm chốt của một hành trình. */
export function putPins(list: PlanPins[], key: string, fixed: FixedStop[], at: number): PlanPins[] {
  const rest = list.filter((p) => p.key !== key)
  return (fixed.length ? [{ key, fixed, at }, ...rest] : rest).slice(0, PINS_MAX)
}

export function readPins(key: string): FixedStop[] {
  return parsePins(readJson(KEY)).find((p) => p.key === key)?.fixed ?? []
}

export function savePins(key: string, fixed: FixedStop[]): void {
  writeJson(KEY, putPins(parsePins(readJson(KEY)), key, fixed, Date.now()))
}
