import {
  ResponsiveDialogFooter,
} from '@/components/ui/responsive-dialog'
import { Button } from '@/components/ui/button'
import type { GroupBook } from '../data/groups'
import type { NoteMap } from '../data/notes'
import type { Place } from '../data/places'
import { diffCount, type Backup } from '../data/backup'
import { pick } from '../i18n'
import { AppSheet } from './AppSheet'

const L = pick({
  vi: {
    title: 'Nhập trạm đã lưu',
    badTitle: 'Không đọc được bản sao lưu',
    badText: 'Link hoặc file bị hỏng, bị cắt mất một phần, hoặc không phải bản sao lưu của Bản đồ trạm sạc.',
    nothing: 'Không có gì mới để nhập — máy này đã có đủ các trạm trong bản sao lưu.',
    merge: (stations: number, groups: number, notes: number, places: number) => {
      const parts = [stations ? `${stations} trạm` : '', groups ? `${groups} nhóm mới` : '', notes ? `${notes} ghi chú` : '', places ? `${places} địa điểm` : ''].filter(Boolean)
      return `Gộp ${parts.join(' và ')} vào máy này? Trạm đã lưu sẵn giữ nguyên.`
    },
    cancel: 'Huỷ',
    confirm: 'Gộp vào',
    close: 'Đóng',
  },
  en: {
    title: 'Import saved stations',
    badTitle: "Couldn't read the backup",
    badText: 'The link or file is damaged, cut off, or not a VinFast Charging Map backup.',
    nothing: 'Nothing new to import — this device already has all the stations in the backup.',
    merge: (stations: number, groups: number, notes: number, places: number) => {
      const parts = [
        stations ? `${stations} ${stations === 1 ? 'station' : 'stations'}` : '',
        groups ? `${groups} new ${groups === 1 ? 'group' : 'groups'}` : '',
        notes ? `${notes} ${notes === 1 ? 'note' : 'notes'}` : '',
        places ? `${places} ${places === 1 ? 'place' : 'places'}` : '',
      ].filter(Boolean)
      return `Merge ${parts.join(' and ')} into this device? Stations already saved are kept.`
    },
    cancel: 'Cancel',
    confirm: 'Merge',
    close: 'Close',
  },
  zh: {
    title: '导入已收藏的充电站',
    badTitle: '无法读取备份',
    badText: '链接或文件已损坏、不完整，或不是 VinFast 充电地图的备份。',
    nothing: '没有可导入的新内容 — 此设备已包含备份中的所有充电站。',
    merge: (stations: number, groups: number, notes: number, places: number) => {
      const parts = [
        stations ? `${stations} 个充电站` : '',
        groups ? `${groups} 个新分组` : '',
        notes ? `${notes} 条备注` : '',
        places ? `${places} 个地点` : '',
      ].filter(Boolean)
      return `将${parts.join('、')}合并到此设备？已收藏的充电站会保留。`
    },
    cancel: '取消',
    confirm: '合并',
    close: '关闭',
  },
  ja: {
    title: '保存したスポットを読み込む',
    badTitle: 'バックアップを読み取れませんでした',
    badText: 'リンクまたはファイルが壊れているか、途中で切れているか、VinFast 充電マップのバックアップではありません。',
    nothing: '新しく読み込むものはありません。この端末にはバックアップ内のスポットがすべて保存されています。',
    merge: (stations: number, groups: number, notes: number, places: number) => {
      const parts = [
        stations ? `充電スポット ${stations} 件` : '',
        groups ? `新しいグループ ${groups} 件` : '',
        notes ? `メモ ${notes} 件` : '',
        places ? `場所 ${places} 件` : '',
      ].filter(Boolean)
      return `${parts.join('、')}をこの端末に統合しますか？保存済みのスポットはそのまま残ります。`
    },
    cancel: 'キャンセル',
    confirm: '統合',
    close: '閉じる',
  },
})

/**
 * Một lần nhập đang chờ xác nhận. `incoming` null = link / file hỏng. `diff` chụp lúc mở: gộp
 * xong sổ nhóm đổi ngay, tính lại thì câu chữ nhảy thành "không có gì mới" lúc đang đóng.
 */
export interface PendingImport {
  incoming: Backup | null
  diff: { stations: number; groups: number; notes: number; places: number } | null
}

export function pendingImport(book: GroupBook, notes: NoteMap, places: Place[], incoming: Backup | null): PendingImport {
  return { incoming, diff: incoming ? diffCount(book, notes, incoming, places) : null }
}

interface Props {
  open: boolean
  /** Giữ lần nhập cuối cả khi đã đóng — nội dung không đổi giữa lúc hộp thoại trôi xuống. */
  pending: PendingImport | null
  onConfirm: (incoming: Backup) => void
  onClose: () => void
}

/** Xác nhận trước khi gộp sổ nhóm từ link / file sao lưu — dữ liệu từ ngoài không tự ghi vào. */
export function ImportDialog({ open, pending, onConfirm, onClose }: Props) {
  const incoming = pending?.incoming ?? null
  const diff = pending?.diff ?? null
  const nothing = diff !== null && diff.stations === 0 && diff.groups === 0 && diff.notes === 0 && diff.places === 0

  let title = L.title
  let text = ''
  if (!incoming) {
    title = L.badTitle
    text = L.badText
  } else if (nothing) {
    text = L.nothing
  } else if (diff) {
    text = L.merge(diff.stations, diff.groups, diff.notes, diff.places)
  }

  return (
    <AppSheet
      open={open}
      onClose={onClose}
      className="sm:max-w-sm"
      title={title}
      description={text}
    >
      <ResponsiveDialogFooter className="mt-4 flex-row justify-end">
        {incoming && !nothing ? (
          <>
            <Button variant="outline" className="flex-1 sm:flex-none" onClick={onClose}>
              {L.cancel}
            </Button>
            <Button variant="brand" className="flex-1 sm:flex-none" onClick={() => onConfirm(incoming)}>
              {L.confirm}
            </Button>
          </>
        ) : (
          <Button variant="outline" className="flex-1 sm:flex-none" onClick={onClose}>
            {L.close}
          </Button>
        )}
      </ResponsiveDialogFooter>
    </AppSheet>
  )
}
