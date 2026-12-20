import { useState, type ReactNode } from 'react'
import { SwitchRow } from '@/components/ui/switch'
import { Button } from '@/components/ui/button'
import { Segmented } from '@/components/ui/segmented'
import { DEFAULT_SETTINGS, type Settings } from '../data/settings'
import { KW_BANDS, KW_BAND_LABEL, MIN_PORT_OPTIONS } from '../data/stations'
import { TRIP_RADII, type TripRadius } from '../data/tripTypes'
import { CarFront, CheckIcon, ChevronRight, Languages, MapPin, Monitor, Moon, Sun, type LucideIcon } from 'lucide-react'
import { cn } from 'cn'
import { HTML_LANG, LANG, LANG_NAMES, LANGS, pick } from '@/i18n'
import { switchLang } from '@/lib/langSwitch'
import { THEME_PREFS, type ThemePref } from '@/lib/theme'
import { VehicleSheet, vehicleSummary, type CarAction } from './VehicleSheet'
import { AppSheet } from './AppSheet'

const L = pick({
  vi: {
    title: 'Cài đặt hiển thị',
    description: 'Áp dụng mỗi lần mở app. Chip lọc trên bản đồ vẫn bật/tắt tạm thời được.',
    language: 'Ngôn ngữ',
    theme: 'Giao diện',
    themeNames: { system: 'Theo máy', light: 'Sáng', dark: 'Tối' } as Record<ThemePref, string>,
    power: 'Công suất ưu tiên',
    powerHint: 'Theo cổng mạnh nhất của trạm. Bỏ chọn bớt mức thì trạm chưa có dữ liệu công suất bị ẩn.',
    activeOnly: 'Chỉ trạm đang hoạt động',
    activeHint: 'Ẩn trạm bảo trì, ngừng hoạt động, sắp khai trương.',
    more: 'Lọc thêm',
    publicOnly: 'Chỉ trạm công cộng',
    publicHint: 'Ẩn trạm nội bộ (khu đô thị, cơ quan…).',
    freeParking: 'Miễn phí gửi xe',
    freeParkingHint: 'Ẩn trạm có thu phí gửi xe.',
    minPorts: 'Số cổng sạc tối thiểu',
    minPortsAll: 'Tất cả',
    minPortsHint: 'Trạm đông cổng ít phải chờ hơn. Trạm chưa có dữ liệu số cổng bị ẩn khi lọc.',
    corridor: 'Bề rộng hành lang dọc đường',
    legend: 'Chú giải màu ghim',
    reset: 'Khôi phục mặc định',
    vehicle: 'Xe của bạn',
    places: 'Địa điểm của tôi',
    noPlaces: 'Nhà, Công ty… — chạm để đặt',
    noVehicle: 'Chưa chọn',
    climateOn: 'điều hoà bật',
    slot: (n: number) => `Xe ${n}`,
  },
  en: {
    title: 'Display settings',
    description: 'Applied every time you open the app. Map filter chips can still be toggled temporarily.',
    language: 'Language',
    theme: 'Appearance',
    themeNames: { system: 'System', light: 'Light', dark: 'Dark' } as Record<ThemePref, string>,
    power: 'Preferred power',
    powerHint: "By the station's fastest port. Unticking a level hides stations without power data.",
    activeOnly: 'Operating stations only',
    activeHint: 'Hide stations under maintenance, closed or opening soon.',
    more: 'More filters',
    publicOnly: 'Public stations only',
    publicHint: 'Hide private stations (residential areas, offices…).',
    freeParking: 'Free parking',
    freeParkingHint: 'Hide stations that charge a parking fee.',
    minPorts: 'Minimum charging ports',
    minPortsAll: 'All',
    minPortsHint: 'Stations with more ports mean less waiting. Stations without port data are hidden when filtering.',
    corridor: 'Distance from route',
    legend: 'Pin colour legend',
    reset: 'Reset to defaults',
    vehicle: 'Your car',
    places: 'My places',
    noPlaces: 'Home, Work… — tap to set',
    noVehicle: 'Not set',
    climateOn: 'A/C on',
    slot: (n: number) => `Car ${n}`,
  },
  zh: {
    title: '显示设置',
    description: '每次打开应用时生效。地图上的筛选标签仍可临时开关。',
    language: '语言',
    theme: '外观',
    themeNames: { system: '跟随系统', light: '浅色', dark: '深色' } as Record<ThemePref, string>,
    power: '优先功率',
    powerHint: '按充电站最快的充电口计算。取消勾选某些档位时，没有功率数据的充电站会被隐藏。',
    activeOnly: '仅显示营业中的充电站',
    activeHint: '隐藏维护中、已停用或即将开业的充电站。',
    more: '更多筛选',
    publicOnly: '仅显示公共充电站',
    publicHint: '隐藏内部充电站（住宅区、单位等）。',
    freeParking: '免费停车',
    freeParkingHint: '隐藏收取停车费的充电站。',
    minPorts: '最少充电口数',
    minPortsAll: '全部',
    minPortsHint: '充电口多的充电站等待更少。筛选时会隐藏没有充电口数据的充电站。',
    corridor: '距路线的距离',
    legend: '图钉颜色说明',
    reset: '恢复默认设置',
    vehicle: '我的车辆',
    places: '我的地点',
    noPlaces: '家、公司… — 点按设置',
    noVehicle: '未设置',
    climateOn: '空调开启',
    slot: (n: number) => `车辆 ${n}`,
  },
  ja: {
    title: '表示設定',
    description: 'アプリを開くたびに適用されます。地図上の絞り込みチップで一時的に切り替えることもできます。',
    language: '言語',
    theme: '外観',
    themeNames: { system: 'システム', light: 'ライト', dark: 'ダーク' } as Record<ThemePref, string>,
    power: '優先する出力',
    powerHint: 'スポットで最も速い充電口を基準にします。チェックを外すと、出力データのないスポットは非表示になります。',
    activeOnly: '営業中のスポットのみ',
    activeHint: 'メンテナンス中・休止中・近日オープンのスポットを非表示にします。',
    more: 'その他の絞り込み',
    publicOnly: '公共スポットのみ',
    publicHint: '専用スポット（住宅地、オフィスなど）を非表示にします。',
    freeParking: '駐車無料',
    freeParkingHint: '駐車料金がかかるスポットを非表示にします。',
    minPorts: '充電口の最小数',
    minPortsAll: 'すべて',
    minPortsHint: '充電口が多いほど待ち時間が少なくなります。絞り込み時、充電口数のデータがないスポットは非表示になります。',
    corridor: 'ルートからの距離',
    legend: 'ピンの色の凡例',
    reset: 'デフォルトに戻す',
    vehicle: 'あなたの車',
    places: 'マイプレイス',
    noPlaces: '自宅、職場… — タップして設定',
    noVehicle: '未設定',
    climateOn: 'エアコン オン',
    slot: (n: number) => `車 ${n}`,
  },
})

const THEME_ICONS: Record<ThemePref, LucideIcon> = { system: Monitor, light: Sun, dark: Moon }

interface Props {
  /** Giữ component gắn và chỉ đổi `open` — gỡ hẳn khi đóng thì mất hiệu ứng trôi xuống. */
  open: boolean
  settings: Settings
  onChange: (patch: Partial<Settings>) => void
  onClose: () => void
  /** "Nhà · Công ty · Quê" — null khi chưa đặt địa điểm nào. */
  placesSummary: string | null
  onOpenPlaces: () => void
  /** Chọn / thêm / xoá xe (trong Xe của bạn). */
  onCar: (a: CarAction) => void
  /** Bảng con mở chồng (vd. Địa điểm của tôi). */
  children?: ReactNode
}

/** Cấu hình hiển thị: đổi là lưu và áp dụng ngay, không có nút "Lưu". */
export function SettingsSheet({ open, settings, onChange, onClose, placesSummary, onOpenPlaces, onCar, children }: Props) {
  const [vehicleOpen, setVehicleOpen] = useState(false)
  const [langOpen, setLangOpen] = useState(false)
  // Có 2 xe thì ghi rõ đang dùng xe nào.
  const summary = vehicleSummary(settings)
  const car = summary && settings.garage.length > 0 ? `${L.slot(settings.carId)} · ${summary}` : summary
  return (
    <AppSheet
      open={open}
      onClose={onClose}
      autoFocus={false}
      title={L.title}
      description={L.description}
    >
      <div className="mt-3 flex flex-col gap-4 sm:mt-0">
        {/* Bốn ngôn ngữ: một hàng hiện ngôn ngữ đang dùng, chạm mở danh sách (bảng con). */}
        <Field title={L.language}>
          <button
            type="button"
            onClick={() => setLangOpen(true)}
            aria-haspopup="dialog"
            className="flex h-12 w-full items-center gap-3 rounded-xl bg-muted px-3 text-left text-sm outline-none focus-visible:ring-3 focus-visible:ring-brand/35"
          >
            <Languages className="size-5 shrink-0 text-brand" aria-hidden />
            <span lang={HTML_LANG[LANG]} className="min-w-0 flex-1 truncate">
              {LANG_NAMES[LANG]}
            </span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          </button>
        </Field>

        <Field title={L.theme}>
          <Segmented
            label={L.theme}
            value={settings.theme}
            onChange={(v) => onChange({ theme: v })}
            options={THEME_PREFS.map((t) => ({ value: t, label: L.themeNames[t], icon: THEME_ICONS[t] }))}
          />
        </Field>

        <Field title={L.vehicle}>
          <button
            type="button"
            onClick={() => setVehicleOpen(true)}
            className="flex h-12 w-full items-center gap-3 rounded-xl bg-muted px-3 text-left text-sm outline-none focus-visible:ring-3 focus-visible:ring-brand/35"
          >
            <CarFront className="size-5 shrink-0 text-brand" aria-hidden />
            {car ? (
              <span className="min-w-0 flex-1 truncate">
                {car}
                {settings.climate && <span className="text-muted-foreground"> · {L.climateOn}</span>}
              </span>
            ) : (
              <span className="min-w-0 flex-1 truncate text-muted-foreground">{L.noVehicle}</span>
            )}
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          </button>
        </Field>

        <Field title={L.places}>
          <button
            type="button"
            onClick={onOpenPlaces}
            className="flex h-12 w-full items-center gap-3 rounded-xl bg-muted px-3 text-left text-sm outline-none focus-visible:ring-3 focus-visible:ring-brand/35"
          >
            <MapPin className="size-5 shrink-0 text-brand" aria-hidden />
            <span className={`min-w-0 flex-1 truncate ${placesSummary ? '' : 'text-muted-foreground'}`}>{placesSummary ?? L.noPlaces}</span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          </button>
        </Field>

        <Field title={L.power} hint={L.powerHint}>
          <div role="group" aria-label={L.power} className="flex flex-col overflow-hidden rounded-xl bg-muted">
            {KW_BANDS.map((b) => {
              const checked = settings.kwBands.includes(b)
              // Luôn giữ ít nhất một mức — bỏ hết thì không còn trạm nào.
              const locked = checked && settings.kwBands.length === 1
              return (
                <button
                  key={b}
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  disabled={locked}
                  onClick={() =>
                    onChange({ kwBands: KW_BANDS.filter((x) => (x === b ? !checked : settings.kwBands.includes(x))) })
                  }
                  className="flex h-11 items-center gap-3 px-3 text-left text-sm outline-none not-last:border-b not-last:border-background focus-visible:bg-background/60 disabled:cursor-not-allowed"
                >
                  <span
                    className={cn(
                      'flex size-5 shrink-0 items-center justify-center rounded-md border-2 transition-colors',
                      checked ? 'border-brand bg-brand text-brand-foreground' : 'border-muted-foreground/40 bg-card',
                    )}
                  >
                    {checked && <CheckIcon className="size-3.5" strokeWidth={3} />}
                  </span>
                  {KW_BAND_LABEL[b]}
                </button>
              )
            })}
          </div>
        </Field>

        <SwitchRow title={L.activeOnly} hint={L.activeHint} checked={settings.activeOnly} onCheckedChange={(activeOnly) => onChange({ activeOnly })} />

        <h3 className="-mb-2 text-sm font-semibold">{L.more}</h3>
        <SwitchRow title={L.publicOnly} hint={L.publicHint} checked={settings.publicOnly} onCheckedChange={(publicOnly) => onChange({ publicOnly })} />
        <SwitchRow title={L.freeParking} hint={L.freeParkingHint} checked={settings.freeParking} onCheckedChange={(freeParking) => onChange({ freeParking })} />
        <Field title={L.minPorts} hint={L.minPortsHint}>
          <Segmented
            label={L.minPorts}
            value={String(settings.minPorts)}
            onChange={(v) => onChange({ minPorts: Number(v) })}
            options={MIN_PORT_OPTIONS.map((n) => ({ value: String(n), label: n ? `≥ ${n}` : L.minPortsAll }))}
          />
        </Field>

        <Field title={L.corridor}>
          <Segmented
            label={L.corridor}
            value={String(settings.tripRadiusKm)}
            onChange={(v) => onChange({ tripRadiusKm: Number(v) as TripRadius })}
            options={TRIP_RADII.map((r) => ({ value: String(r), label: `${r} km` }))}
          />
        </Field>

        <SwitchRow title={L.legend} checked={settings.showLegend} onCheckedChange={(showLegend) => onChange({ showLegend })} />

        <Button variant="ghost" size="sm" className="self-start text-muted-foreground" onClick={() => onChange(resetKeepingCar(settings))}>
          {L.reset}
        </Button>
      </div>
      <LanguageSheet open={langOpen} title={L.language} onClose={() => setLangOpen(false)} />
      <VehicleSheet nested open={vehicleOpen} settings={settings} onChange={onChange} onClose={() => setVehicleOpen(false)} onCar={onCar} />
      {children}
    </AppSheet>
  )
}

/** "Khôi phục mặc định" là cấu hình HIỂN THỊ — xe của người dùng không phải sở thích hiển thị, giữ lại. */
function resetKeepingCar(s: Settings): Settings {
  const { vehicleId, customKwh, customKwhPer100, usageOverride, climate, pricePerKwh, fuelPer100, fuelPrice, batteryHealth, driveStyle, carId, garage } = s
  return {
    ...DEFAULT_SETTINGS,
    vehicleId,
    customKwh,
    customKwhPer100,
    usageOverride,
    climate,
    pricePerKwh,
    fuelPer100,
    fuelPrice,
    batteryHealth,
    driveStyle,
    carId,
    garage,
  }
}

function Field({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-1.5">
      <h3 className="text-sm font-semibold">{title}</h3>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </section>
  )
}

/**
 * Danh sách ngôn ngữ (bảng con: ngăn kéo trên điện thoại, hộp thoại trên desktop). Tên viết bằng chính
 * ngôn ngữ đó; chọn là áp dụng ngay — chuyển sang URL của ngôn ngữ đó (/, /en/, /zh/, /ja/) và tải lại.
 */
function LanguageSheet({ open, title, onClose }: { open: boolean; title: string; onClose: () => void }) {
  return (
    <AppSheet nested open={open} onClose={onClose} title={title} autoFocus={false}>
      <div role="radiogroup" aria-label={title} className="mt-3 flex flex-col overflow-hidden rounded-xl bg-muted sm:mt-0">
        {LANGS.map((l) => {
          const selected = l === LANG
          return (
            <button
              key={l}
              type="button"
              role="radio"
              aria-checked={selected}
              lang={HTML_LANG[l]}
              onClick={() => {
                if (selected) onClose()
                else switchLang(l)
              }}
              className="flex h-12 items-center gap-3 px-3 text-left text-sm outline-none not-last:border-b not-last:border-background focus-visible:bg-background/60"
            >
              <span className={cn('min-w-0 flex-1 truncate', selected && 'font-semibold')}>{LANG_NAMES[l]}</span>
              {selected && <CheckIcon className="size-4 shrink-0 text-brand" strokeWidth={3} aria-hidden />}
            </button>
          )
        })}
      </div>
    </AppSheet>
  )
}
