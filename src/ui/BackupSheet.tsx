import { useEffect, useRef, useState } from 'react'
import { CheckIcon, CopyIcon, DownloadIcon, Share2Icon, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { downloadBlob } from '@/lib/qrCard'
import { shareOrigin } from '@/lib/stationUrl'
import { allSaved, type GroupBook } from '../data/groups'
import { QR_MAX, backupUrl, readBackupFile, toBackup, type Backup } from '../data/backup'
import type { NoteMap } from '../data/notes'
import type { Place } from '../data/places'
import { pick } from '../i18n'
import { AppSheet } from './AppSheet'
import { useCopy, useQrCanvas } from './useQrCanvas'

const L = pick({
  vi: {
    shareTitle: 'Trạm sạc đã lưu',
    shareText: 'Mở link để chép các trạm đã lưu sang máy này',
    title: 'Sao lưu / chuyển máy',
    summary: (stations: number, groups: number, notes: number) =>
      `${stations} trạm${groups ? `, ${groups} nhóm tự tạo` : ''}${notes ? `, ${notes} ghi chú` : ''}. Mở link hoặc quét mã trên máy kia để gộp vào — trạm đã lưu sẵn ở máy đó giữ nguyên.`,
    qrAria: 'Mã QR sao lưu trạm đã lưu',
    tooMany: 'Nhiều trạm quá nên mã QR sẽ khó quét — gửi link hoặc file thay vào đó.',
    linkAria: 'Link sao lưu',
    copied: 'Đã chép',
    copy: 'Sao chép',
    share: 'Chia sẻ…',
    download: 'Tải file',
    importFile: 'Nhập từ file…',
  },
  en: {
    shareTitle: 'Saved charging stations',
    shareText: 'Open the link to copy the saved stations to this device',
    title: 'Backup / move to another device',
    summary: (stations: number, groups: number, notes: number) =>
      `${stations} ${stations === 1 ? 'station' : 'stations'}${groups ? `, ${groups} custom ${groups === 1 ? 'group' : 'groups'}` : ''}${notes ? `, ${notes} ${notes === 1 ? 'note' : 'notes'}` : ''}. Open the link or scan the code on the other device to merge — stations already saved there are kept.`,
    qrAria: 'Backup QR code for saved stations',
    tooMany: 'Too many stations for an easily scannable QR code — send the link or file instead.',
    linkAria: 'Backup link',
    copied: 'Copied',
    copy: 'Copy',
    share: 'Share…',
    download: 'Download file',
    importFile: 'Import from file…',
  },
  zh: {
    shareTitle: '已收藏的充电站',
    shareText: '打开链接，将已收藏的充电站复制到此设备',
    title: '备份 / 迁移到其他设备',
    summary: (stations: number, groups: number, notes: number) =>
      `${stations} 个充电站${groups ? `、${groups} 个自定义分组` : ''}${notes ? `、${notes} 条备注` : ''}。在另一台设备上打开链接或扫码即可合并 — 该设备上已收藏的充电站会保留。`,
    qrAria: '已收藏充电站的备份二维码',
    tooMany: '充电站太多，二维码难以扫描 — 请改为发送链接或文件。',
    linkAria: '备份链接',
    copied: '已复制',
    copy: '复制',
    share: '分享…',
    download: '下载文件',
    importFile: '从文件导入…',
  },
  ja: {
    shareTitle: '保存した充電スポット',
    shareText: 'リンクを開くと、保存した充電スポットをこの端末にコピーできます',
    title: 'バックアップ / 別の端末へ移行',
    summary: (stations: number, groups: number, notes: number) =>
      `充電スポット ${stations} 件${groups ? `、カスタムグループ ${groups} 件` : ''}${notes ? `、メモ ${notes} 件` : ''}。別の端末でリンクを開くかコードを読み取ると統合されます（その端末に保存済みのスポットはそのまま残ります）。`,
    qrAria: '保存した充電スポットのバックアップ QR コード',
    tooMany: 'スポットが多すぎて QR コードを読み取りにくくなります。リンクかファイルで送ってください。',
    linkAria: 'バックアップのリンク',
    copied: 'コピーしました',
    copy: 'コピー',
    share: '共有…',
    download: 'ファイルをダウンロード',
    importFile: 'ファイルから読み込む…',
  },
})

interface Props {
  /** Giữ component gắn và chỉ đổi `open` — gỡ hẳn khi đóng thì mất hiệu ứng trôi xuống. */
  open: boolean
  book: GroupBook
  notes: NoteMap
  places: Place[]
  /** Đã đọc được file sao lưu — App mở hộp xác nhận gộp. null = file không đọc được. */
  onImportFile: (incoming: Backup | null) => void
  onClose: () => void
}

/** Sao lưu / chuyển sổ nhóm: QR + link `#import=`, tải file .json, nhập từ file. */
export function BackupSheet({ open, book, notes, places, onImportFile, onClose }: Props) {
  const [link, setLink] = useState<string | null>(null)
  const { copied, copy, reset: resetCopied } = useCopy(link)
  const fileRef = useRef<HTMLInputElement>(null)

  const stations = allSaved(book).size
  const customGroups = book.groups.filter((g) => !g.builtIn).length

  // Dựng link mỗi lần mở (sổ có thể đã đổi). Nén là bất đồng bộ nên giữ trong state.
  useEffect(() => {
    if (!open) return
    let alive = true
    resetCopied()
    void backupUrl(shareOrigin(), book, notes, places).then((u) => alive && setLink(u))
    return () => {
      alive = false
    }
  }, [open, book, notes, places])

  const showQr = link !== null && link.length <= QR_MAX
  const { ref: setQr, size: qrDisplaySize } = useQrCanvas(showQr ? link : null)

  async function share() {
    if (!link) return
    try {
      await navigator.share({ title: L.shareTitle, text: L.shareText, url: link })
    } catch {
      // Người dùng huỷ — không phải lỗi.
    }
  }

  function downloadFile() {
    const blob = new Blob([JSON.stringify(toBackup(book, notes, places), null, 1)], { type: 'application/json' })
    const d = new Date()
    const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`
    downloadBlob(blob, `tramsac-nhom-${ymd}.json`)
  }

  async function pickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = '' // chọn lại cùng file vẫn kích hoạt onChange
    if (file) onImportFile(await readBackupFile(file))
  }

  return (
    <AppSheet
      nested
      open={open}
      onClose={onClose}
      autoFocus={false}
      title={L.title}
      description={L.summary(stations, customGroups, Object.keys(notes).length)}
    >
      <div className="mt-3 flex flex-col gap-3 sm:mt-0 sm:gap-4">
        {showQr ? (
          // Nền trắng cố định (kể cả chế độ tối) để camera quét dễ.
          <div className="mx-auto rounded-2xl bg-white p-3 shadow-sm ring-1 ring-foreground/10 sm:p-4">
            <canvas
              ref={setQr}
              role="img"
              aria-label={L.qrAria}
              style={{ width: qrDisplaySize, height: qrDisplaySize }}
              className="block"
            />
          </div>
        ) : (
          link && (
            <p className="rounded-xl bg-muted px-3 py-2.5 text-xs text-muted-foreground">
              {L.tooMany}
            </p>
          )
        )}

        <div className="flex min-w-0 gap-2">
          <Input
            className="min-w-0 truncate"
            readOnly
            value={link ?? ''}
            onClick={(e) => e.currentTarget.select()}
            aria-label={L.linkAria}
          />
          <Button onClick={copy} disabled={!link} variant={copied ? 'secondary' : 'default'} className="shrink-0">
            {copied ? <CheckIcon /> : <CopyIcon />}
            {copied ? L.copied : L.copy}
          </Button>
        </div>

        <div className="flex gap-2 pt-1 *:flex-1">
          {typeof navigator.share === 'function' && (
            <Button variant="outline" className="h-10 text-xs font-medium sm:text-sm" disabled={!link} onClick={share}>
              <Share2Icon className="size-4" /> {L.share}
            </Button>
          )}
          <Button variant="outline" className="h-10 text-xs font-medium sm:text-sm" onClick={downloadFile}>
            <DownloadIcon className="size-4" /> {L.download}
          </Button>
          <Button variant="outline" className="h-10 text-xs font-medium sm:text-sm" onClick={() => fileRef.current?.click()}>
            <Upload className="size-4" /> {L.importFile}
          </Button>
        </div>
        <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={pickFile} />
      </div>
    </AppSheet>
  )
}
