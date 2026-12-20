/**
 * Bốn ngôn ngữ theo ĐƯỜNG DẪN: tiếng Việt ở gốc (`/`, `/station/…`, `/trip`); tiếng Anh, tiếng Trung
 * (giản thể) và tiếng Nhật dưới tiền tố `/en`, `/zh`, `/ja` (`/en/`, `/zh/station/…`, `/ja/trip`).
 * Mỗi ngôn ngữ một URL riêng — điều kiện để máy tìm kiếm lập chỉ mục được từng bản (Worker viết lại
 * meta + hreflang theo URL, xem worker/index.ts).
 *
 * Ngôn ngữ CỐ ĐỊNH trong một lần tải trang: đổi ngôn ngữ là chuyển sang URL kia (tải lại),
 * nên chuỗi chỉ cần chọn một lần lúc nạp module — không cần context React.
 *
 * Cách dùng trong một file:
 *   const L = pick({
 *     vi: { title: 'Trạm gần bạn', count: (n: number) => `${n} trạm` },
 *     en: { title: 'Stations near you', count: (n: number) => `${n} stations` },
 *     zh: { title: '附近的充电站', count: (n: number) => `${n} 个充电站` },
 *     ja: { title: '近くの充電スポット', count: (n: number) => `${n} 件の充電スポット` },
 *   })
 *   … L.title … L.count(3)
 *
 * `en` phải đủ khoá như `vi` (thiếu là lỗi biên dịch). `zh` / `ja` cho phép thiếu khoá — khoá thiếu
 * lấy bản tiếng Anh lúc chạy; src/i18n.test.ts kiểm tra mọi bộ chuỗi đều đủ khoá cho cả bốn ngôn ngữ.
 *
 * File này cũng được Worker import (không có `location`/`localStorage`) — chỉ đọc qua globalThis.
 */

export type Lang = 'vi' | 'en' | 'zh' | 'ja'
export const LANGS: Lang[] = ['vi', 'en', 'zh', 'ja']

/** Tên ngôn ngữ viết bằng chính ngôn ngữ đó — người không đọc được bản kia vẫn tìm ra. */
export const LANG_NAMES: Record<Lang, string> = {
  vi: 'Tiếng Việt',
  en: 'English',
  zh: '中文',
  ja: '日本語',
}

/** Giá trị cho <html lang> / thuộc tính lang (BCP 47) — `zh-Hans` để trình duyệt chọn đúng nét chữ giản thể. */
export const HTML_LANG: Record<Lang, string> = { vi: 'vi', en: 'en', zh: 'zh-Hans', ja: 'ja' }

/** Locale cho Intl / toLocaleString theo từng ngôn ngữ. */
export const LOCALES: Record<Lang, string> = { vi: 'vi-VN', en: 'en-US', zh: 'zh-CN', ja: 'ja-JP' }

const PREFIX = /^\/(en|zh|ja)(?=\/|$)/

export function langFromPath(pathname: string): Lang {
  const m = PREFIX.exec(pathname)
  return m ? (m[1] as Lang) : 'vi'
}

/** `/en/station/1-x` → `/station/1-x`; `/ja` → `/`. Đường dẫn tiếng Việt giữ nguyên. */
export function stripLang(pathname: string): string {
  return pathname.replace(PREFIX, '') || '/'
}

/** Thêm tiền tố ngôn ngữ cho một đường dẫn gốc (dạng tiếng Việt). */
export function withLang(path: string, lang: Lang): string {
  if (lang === 'vi') return path
  return path === '/' ? `/${lang}/` : `/${lang}${path}`
}

/** Ngôn ngữ ứng với một locale trình duyệt (`zh-TW`, `ja-JP`, `en-GB`…), null nếu không hỗ trợ. */
export function langFromLocale(locale: string | undefined | null): Lang | null {
  const base = (locale ?? '').toLowerCase().split(/[-_]/)[0]
  return (LANGS as string[]).includes(base) ? (base as Lang) : null
}

const loc = (globalThis as { location?: { pathname: string } }).location

/** Ngôn ngữ của trang đang mở. Worker luôn 'vi' — ở đó truyền lang tường minh. */
export const LANG: Lang = loc ? langFromPath(loc.pathname) : 'vi'

/** Locale cho Intl / toLocaleString. */
export const LOCALE = LOCALES[LANG]

/** Bộ chuỗi đủ bốn ngôn ngữ. `zh` / `ja` thiếu khoá thì lấy tiếng Anh. */
export interface Dict<T> {
  vi: T
  en: NoInfer<T>
  zh: NoInfer<Partial<T>> | NoInfer<T>
  ja: NoInfer<Partial<T>> | NoInfer<T>
}

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

/** Chuỗi của một ngôn ngữ; với zh / ja, khoá thiếu (hoặc cả bộ thiếu) lấy bản tiếng Anh. */
export function resolveDict<T>(d: Dict<T>, lang: Lang): T {
  if (lang === 'vi' || lang === 'en') return d[lang]
  const v = d[lang] as unknown
  if (isPlainObject(d.en)) return (isPlainObject(v) ? { ...d.en, ...v } : d.en) as T
  return (v ?? d.en) as T
}

/** Chọn bộ chuỗi theo ngôn ngữ trang. */
export function pick<T>(d: Dict<T>): T {
  return resolveDict(d, LANG)
}

/** Chọn bộ chuỗi theo ngôn ngữ chỉ định (Worker). */
export function pickFor<T>(lang: Lang, d: Dict<T>): T {
  return resolveDict(d, lang)
}
