import { useMemo, useState, type ReactNode } from 'react'
import { ArrowLeftRight, NotebookPen, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/chip'
import {
  allSaved,
  group,
  groupsOf,
  idsIn,
  pinGroupOf,
  remaining,
  soonestExpiry,
  type GroupBook,
} from '../data/groups'
import type { StationIndex } from '../data/stations'
import { distanceKm } from '../lib/geo'
import type { Station } from '../data/types'
import type { NoteMap } from '../data/notes'
import { GroupGlyph, PinPreview } from './groupIcons'
import { TIER_COLORS, tintHex } from '../map/pins'
import { fmtDistance } from '@/lib/format'
import { LOCALE, pick } from '../i18n'
import { AppSheet } from './AppSheet'
import { freeSummary, useLiveMany } from '../data/live'
import { StationRow } from './StationRow'

const L = pick({
  vi: {
    title: 'Trạm sạc đã lưu',
    empty: 'Chưa có trạm nào. Mở một trạm rồi bấm “Lưu” để thêm vào nhóm.',
    filtered: (shown: number, total: number) => `${shown}/${total} trạm`,
    count: (n: number) => `${n} trạm đã lưu`,
    backup: 'Sao lưu / chuyển máy',
    all: 'Tất cả',
    left: (t: string) => `còn ${t}`,
    unsave: (name: string) => `Bỏ ${name} khỏi mọi nhóm`,
    free: (f: number, t: number) => `${f}/${t} trống`,
    full: 'Hết cổng trống',
    sortBy: 'Sắp xếp:',
    sortNear: 'Gần nhất',
    sortFree: 'Còn cổng trống',
  },
  en: {
    title: 'Saved charging stations',
    empty: 'No stations yet. Open a station and tap “Save” to add it to a group.',
    filtered: (shown: number, total: number) => `${shown}/${total} ${total === 1 ? 'station' : 'stations'}`,
    count: (n: number) => `${n} saved ${n === 1 ? 'station' : 'stations'}`,
    backup: 'Back up / transfer',
    all: 'All',
    left: (t: string) => `${t} left`,
    unsave: (name: string) => `Remove ${name} from all groups`,
    free: (f: number, t: number) => `${f}/${t} free`,
    full: 'No free ports',
    sortBy: 'Sort:',
    sortNear: 'Nearest',
    sortFree: 'Free ports',
  },
  zh: {
    title: '已收藏的充电站',
    empty: '暂无充电站。打开一个充电站并点按“收藏”即可加入分组。',
    filtered: (shown: number, total: number) => `${shown}/${total} 个充电站`,
    count: (n: number) => `已收藏 ${n} 个充电站`,
    backup: '备份 / 迁移',
    all: '全部',
    left: (t: string) => `剩余 ${t}`,
    unsave: (name: string) => `从所有分组中移除 ${name}`,
    free: (f: number, t: number) => `空闲 ${f}/${t}`,
    full: '无空闲充电口',
    sortBy: '排序：',
    sortNear: '最近',
    sortFree: '空闲充电口',
  },
  ja: {
    title: '保存した充電スポット',
    empty: 'まだスポットがありません。スポットを開いて「保存」をタップするとグループに追加できます。',
    filtered: (shown: number, total: number) => `${shown}/${total} 件`,
    count: (n: number) => `保存済み ${n} 件`,
    backup: 'バックアップ / 移行',
    all: 'すべて',
    left: (t: string) => `残り ${t}`,
    unsave: (name: string) => `${name} をすべてのグループから削除`,
    free: (f: number, t: number) => `空き ${f}/${t}`,
    full: '空きなし',
    sortBy: '並べ替え：',
    sortNear: '近い順',
    sortFree: '空きが多い順',
  },
})

interface Props {
  /** Giữ component gắn và chỉ đổi `open` — gỡ hẳn khi đóng thì mất hiệu ứng trôi xuống. */
  open: boolean
  index: StationIndex
  book: GroupBook
  /** Ghi chú cá nhân — trạm có ghi chú hiện một dòng thay cho địa chỉ. */
  notes: NoteMap
  now: number
  userPos: { lat: number; lng: number } | null
  onPick: (st: Station) => void
  onUnsave: (entityId: string) => void
  onBackup: () => void
  onClose: () => void
  /** Bảng con (sao lưu), render BÊN TRONG cây hộp thoại này để vaul xếp chồng đúng. */
  children?: ReactNode
}

const DEFAULT_PIN = { iconKey: 'charger', colorHex: TIER_COLORS[0] } as const

/** Danh sách mọi trạm đã lưu, lọc theo nhóm. Port FavoritesTab (PlacesSheet.kt). */
export function SavedSheet({ open, index, book, notes, now, userPos, onPick, onUnsave, onBackup, onClose, children }: Props) {
  // Rỗng = xem tất cả. Chọn NHIỀU nhóm là phép HOẶC: chọn "Sao" và "Sẽ đến" là muốn
  // thấy cả hai, không phải trạm nằm trong cả hai.
  const [filter, setFilter] = useState<Set<string>>(new Set())

  const items = useMemo(() => {
    const rows = [...allSaved(book)]
      .map((id) => index.byId.get(id))
      .filter((s): s is Station => !!s)
      .map((st) => ({
        st,
        km: userPos ? distanceKm(userPos.lat, userPos.lng, st.lat, st.lng) : NaN,
      }))
    // Có vị trí thì gần nhất lên trước; không có thì theo tên.
    rows.sort((a, b) => (userPos ? a.km - b.km : a.st.name.localeCompare(b.st.name, LOCALE)))
    return rows
  }, [index, book, userPos])

  // Chỉ hiện nhóm đang có trạm: nhóm rỗng làm hàng chip dài ra mà bấm vào chỉ được danh sách trống.
  const usedGroups = book.groups.filter((g) => idsIn(book, g.id).length > 0)
  // Nhóm đang lọc mà vừa rỗng (bỏ lưu, xoá nhóm, hết hạn) thì chip của nó biến mất — bỏ khỏi
  // bộ lọc luôn, không thì danh sách kẹt "0 trạm" mà không chip nào sáng.
  const active = new Set([...filter].filter((id) => usedGroups.some((g) => g.id === id)))

  const shown = active.size === 0
    ? items
    : items.filter(({ st }) => [...active].some((g) => idsIn(book, g).includes(st.entityId)))

  // Cổng trống thời gian thực cho vài trạm đầu danh sách (gần nhất trước) — chỉ khi bảng mở.
  const live = useLiveMany(
    shown.map(({ st }) => st.storeId).filter(Boolean),
    open,
  )
  // Sắp theo cổng trống: trạm còn cổng trống lên trước (nhiều trước), trạm chưa có số liệu giữ thứ tự gần nhất.
  const [byFree, setByFree] = useState(false)
  const freeOf = (storeId: string) => {
    const lv = live.get(storeId)
    return lv ? (freeSummary(lv)?.free ?? -1) : -1
  }
  const hasLive = shown.some(({ st }) => freeOf(st.storeId) >= 0)
  const ordered = byFree && hasLive ? [...shown].sort((a, b) => freeOf(b.st.storeId) - freeOf(a.st.storeId)) : shown

  return (
    <AppSheet
      open={open}
      onClose={onClose}
      title={L.title}
      description={items.length === 0
              ? L.empty
              : active.size > 0
                ? L.filtered(shown.length, items.length)
                : L.count(items.length)}
    >
      {/* Luôn hiện, kể cả khi chưa lưu gì: máy mới cần chỗ "Nhập từ file". */}
      <Button variant="outline" size="sm" className="mt-2 self-start rounded-full" onClick={onBackup}>
        <ArrowLeftRight />
        {L.backup}
      </Button>

      {items.length > 0 && (
        <div className="mt-2 -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 no-scrollbar">
          <Chip selected={active.size === 0} onClick={() => setFilter(new Set())}>
            {L.all}
          </Chip>
          {usedGroups.map((g) => {
            const on = active.has(g.id)
            return (
              // Chip nhóm bật thì lấy màu của nhóm (viền + nền nhạt) thay vì brand chung.
              <Chip
                key={g.id}
                variant={on ? 'outline' : 'secondary'}
                aria-pressed={on}
                style={on ? { borderColor: g.colorHex, background: tintHex(g.colorHex, 0.18) } : undefined}
                onClick={() =>
                  setFilter((prev) => {
                    const next = new Set(prev)
                    if (next.has(g.id)) next.delete(g.id)
                    else next.add(g.id)
                    return next
                  })
                }
              >
                <GroupGlyph group={g} />
                {g.label}
              </Chip>
            )
          })}
        </div>
      )}

      {hasLive && (
        <div className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
          {L.sortBy}
          <Chip size="sm" selected={!byFree} onClick={() => setByFree(false)}>
            {L.sortNear}
          </Chip>
          <Chip size="sm" selected={byFree} onClick={() => setByFree(true)}>
            {L.sortFree}
          </Chip>
        </div>
      )}

      <ul className="mt-2 flex flex-col">
        {ordered.map(({ st, km }) => {
          const gids = groupsOf(book, st.entityId)
          const pin = group(book, pinGroupOf(book, st.entityId) ?? '')
          const exp = soonestExpiry(book, st.entityId)
          return (
            <StationRow
              key={st.entityId}
              leading={<PinPreview group={pin ?? DEFAULT_PIN} width={32} className="shrink-0" />}
              title={st.name}
              subtitle={
                notes[st.entityId] ? (
                  <span className="flex items-center gap-1 text-xs text-warn">
                    <NotebookPen className="size-3 shrink-0" aria-hidden />
                    <span className="truncate">{notes[st.entityId].text}</span>
                  </span>
                ) : (
                  st.address
                )
              }
              trailing={
                <>
                  {!Number.isNaN(km) && <span className="text-sm font-semibold">{fmtDistance(km)}</span>}
                  {(() => {
                    const lv = live.get(st.storeId)
                    const sum = lv ? freeSummary(lv) : null
                    if (!sum) return null
                    return sum.free > 0 ? (
                      <span className="text-xs font-semibold text-brand tabular-nums">{L.free(sum.free, sum.total)}</span>
                    ) : (
                      <span className="text-xs text-warn">{L.full}</span>
                    )
                  })()}
                  <span className="flex gap-0.5">
                    {gids.slice(0, 3).map((gid) => {
                      const g = group(book, gid)
                      return g ? <GroupGlyph key={gid} group={g} className="size-3.5" /> : null
                    })}
                  </span>
                  {exp !== null && <span className="text-[11px] text-muted-foreground">{L.left(remaining(exp, now))}</span>}
                </>
              }
              onClick={() => onPick(st)}
              after={
                <Button variant="ghost" size="icon-sm" aria-label={L.unsave(st.name)} onClick={() => onUnsave(st.entityId)}>
                  <X />
                </Button>
              }
            />
          )
        })}
      </ul>
      {children}
    </AppSheet>
  )
}
