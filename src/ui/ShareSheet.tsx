import { useState } from 'react'
import { CheckIcon, CopyIcon, DownloadIcon, ExternalLink, Link2, MapPinned, Share2Icon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Segmented } from '@/components/ui/segmented'
import { googleMapsUrl, slugify, stationShareUrl } from '@/lib/stationUrl'
import { downloadBlob, renderQrCard } from '@/lib/qrCard'
import type { Station } from '../data/types'
import { pick } from '../i18n'
import { AppSheet } from './AppSheet'
import { useCopy, useFlash, useQrCanvas } from './useQrCanvas'

type Mode = 'app' | 'maps'

const L = pick({
  vi: {
    appLabel: 'Link trạm',
    appDescription: 'Quét mã hoặc gửi link. Người nhận mở thẳng trạm này trên Bản đồ trạm sạc.',
    appCaption: 'Quét để mở trạm trên Bản đồ trạm sạc',
    mapsDescription: 'Quét mã hoặc gửi link để mở đúng vị trí trạm trên Google Maps và chỉ đường.',
    mapsCaption: 'Quét để mở vị trí trên Google Maps',
    title: 'Chia sẻ trạm',
    modeLabel: 'Loại link chia sẻ',
    qrAria: (caption: string) => `Mã QR: ${caption}`,
    linkAria: 'Link chia sẻ',
    copied: 'Đã chép',
    copy: 'Sao chép',
    open: 'Mở',
    openAria: 'Mở trong Google Maps',
    downloadQr: 'Tải ảnh QR',
    copiedMessage: 'Đã chép lời nhắn',
    share: 'Chia sẻ…',
  },
  en: {
    appLabel: 'Station link',
    appDescription: 'Scan the code or send the link. The recipient opens this station directly on VinFast Charging Map.',
    appCaption: 'Scan to open the station on VinFast Charging Map',
    mapsDescription: 'Scan the code or send the link to open the exact station location in Google Maps and get directions.',
    mapsCaption: 'Scan to open the location in Google Maps',
    title: 'Share station',
    modeLabel: 'Share link type',
    qrAria: (caption: string) => `QR code: ${caption}`,
    linkAria: 'Share link',
    copied: 'Copied',
    copy: 'Copy',
    open: 'Open',
    openAria: 'Open in Google Maps',
    downloadQr: 'Download QR image',
    copiedMessage: 'Message copied',
    share: 'Share…',
  },
  zh: {
    appLabel: '充电站链接',
    appDescription: '扫码或发送链接，对方可直接在 VinFast 充电地图中打开此充电站。',
    appCaption: '扫码在 VinFast 充电地图中打开此充电站',
    mapsDescription: '扫码或发送链接，在 Google 地图中打开充电站的准确位置并导航。',
    mapsCaption: '扫码在 Google 地图中打开位置',
    title: '分享充电站',
    modeLabel: '分享链接类型',
    qrAria: (caption: string) => `二维码：${caption}`,
    linkAria: '分享链接',
    copied: '已复制',
    copy: '复制',
    open: '打开',
    openAria: '在 Google 地图中打开',
    downloadQr: '下载二维码图片',
    copiedMessage: '已复制消息',
    share: '分享…',
  },
  ja: {
    appLabel: 'スポットのリンク',
    appDescription: 'コードを読み取るかリンクを送ると、相手は VinFast 充電マップでこのスポットを直接開けます。',
    appCaption: '読み取って VinFast 充電マップでスポットを開く',
    mapsDescription: 'コードを読み取るかリンクを送ると、Google マップでスポットの正確な位置を開いてルート案内できます。',
    mapsCaption: '読み取って Google マップで位置を開く',
    title: 'スポットを共有',
    modeLabel: '共有リンクの種類',
    qrAria: (caption: string) => `QR コード：${caption}`,
    linkAria: '共有リンク',
    copied: 'コピーしました',
    copy: 'コピー',
    open: '開く',
    openAria: 'Google マップで開く',
    downloadQr: 'QR 画像をダウンロード',
    copiedMessage: 'メッセージをコピーしました',
    share: '共有…',
  },
})

const MODES: Record<Mode, { label: string; icon: typeof Link2; description: string; caption: string }> = {
  app: {
    label: L.appLabel,
    icon: Link2,
    description: L.appDescription,
    caption: L.appCaption,
  },
  maps: {
    label: 'Google Maps',
    icon: MapPinned,
    description: L.mapsDescription,
    caption: L.mapsCaption,
  },
}

/** Màu tiêu đề trên ảnh QR tải về — xanh brand. */
const BRAND_HEX = '#009966'

interface Props {
  /** Giữ component gắn và chỉ đổi `open` — gỡ hẳn khi đóng thì mất hiệu ứng trôi xuống. */
  open: boolean
  station: Station
  onClose: () => void
}

/**
 * Chia sẻ một trạm: link app (có preview khi gửi qua Zalo/Messenger) hoặc vị trí Google Maps.
 * Bố cục theo hộp "Mời bạn" của chiatien — xem design.md, mục "Chia sẻ / QR".
 */
export function ShareSheet({ open, station, onClose }: Props) {
  const [mode, setMode] = useState<Mode>('app')
  const link = mode === 'app' ? stationShareUrl(station) : googleMapsUrl(station)
  const meta = MODES[mode]
  const { ref: setQr, canvas: qr, size: qrDisplaySize } = useQrCanvas(link)
  const { copied, copy } = useCopy(link)
  const sharedHint = useFlash()

  const fileName = `tramsac-${mode === 'maps' ? 'maps-' : ''}${slugify(station.name) || station.entityId}.png`
  const qrImage = () => {
    if (!qr) throw new Error('Không tạo được ảnh QR')
    return renderQrCard(qr, station.name, [meta.caption], BRAND_HEX)
  }

  async function share() {
    const shareText = `${station.name} — ${station.address}\n${link}`

    // Desktop / trình duyệt không có Web Share: chép lời nhắn + link để dán vào Zalo, Messenger.
    if (typeof navigator.share !== 'function') {
      try {
        await navigator.clipboard.writeText(shareText)
        sharedHint.flash()
      } catch {
        // bỏ qua
      }
      return
    }

    try {
      const file = new File([await qrImage()], fileName, { type: 'image/png' })
      const data = { title: station.name, text: shareText, url: link, files: [file] }
      // Kèm ảnh QR nếu máy cho chia sẻ file; không thì chỉ link.
      if (navigator.canShare?.(data)) await navigator.share(data)
      else await navigator.share({ title: station.name, text: shareText, url: link })
    } catch {
      // Người dùng huỷ bảng chia sẻ — không phải lỗi.
    }
  }

  return (
    <AppSheet
      nested
      open={open}
      onClose={onClose}
      autoFocus={false}
      title={L.title}
      description={meta.description}
    >
      {/* Một cột nhịp đều gap-3/sm:gap-4 cho cả drawer (mobile) lẫn dialog (desktop). */}
      <div className="mt-3 flex flex-col gap-3 sm:mt-0 sm:gap-4">
        <Segmented
          label={L.modeLabel}
          value={mode}
          onChange={setMode}
          options={(Object.keys(MODES) as Mode[]).map((m) => ({ value: m, label: MODES[m].label, icon: MODES[m].icon }))}
        />

        {/* Nền trắng cố định (kể cả chế độ tối) để camera quét dễ. */}
        <div className="mx-auto rounded-2xl bg-white p-3 shadow-sm ring-1 ring-foreground/10 sm:p-4">
          <canvas
            ref={setQr}
            role="img"
            aria-label={L.qrAria(meta.caption)}
            style={{ width: qrDisplaySize, height: qrDisplaySize }}
            className="block"
          />
        </div>

        <div className="flex min-w-0 gap-2">
          <Input
            className="min-w-0 truncate"
            readOnly
            value={link}
            onClick={(e) => e.currentTarget.select()}
            aria-label={L.linkAria}
          />
          <Button onClick={copy} variant={copied ? 'secondary' : 'default'} className="shrink-0">
            {copied ? <CheckIcon /> : <CopyIcon />}
            {copied ? L.copied : L.copy}
          </Button>
          {/* Link Google Maps: iOS / Android mở thẳng app Google Maps nếu đã cài (universal / app link),
              chưa cài thì mở trên trình duyệt. Tab Link trạm là trang của chính app — không cần nút này. */}
          {mode === 'maps' && (
            <Button asChild variant="outline" className="shrink-0">
              <a href={link} target="_blank" rel="noopener noreferrer" aria-label={L.openAria}>
                <ExternalLink />
                {L.open}
              </a>
            </Button>
          )}
        </div>

        <div className="flex gap-2 pt-1 *:flex-1">
          <Button
            variant="outline"
            className="h-10 text-xs font-medium sm:text-sm"
            onClick={async () => downloadBlob(await qrImage(), fileName)}
          >
            <DownloadIcon className="size-4" /> {L.downloadQr}
          </Button>
          <Button variant="outline" className="h-10 text-xs font-medium sm:text-sm" onClick={share}>
            {sharedHint.on ? <CheckIcon className="size-4" /> : <Share2Icon className="size-4" />}
            {sharedHint.on ? L.copiedMessage : L.share}
          </Button>
        </div>
      </div>
    </AppSheet>
  )
}
