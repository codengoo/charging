import { useEffect, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { CHANGELOG, type ChangelogEntry } from '../data/changelog'
import { LANG, LOCALE, pick } from '../i18n'
import { AppSheet } from './AppSheet'
import { Credits } from './Credits'

const L = pick({
  vi: {
    title: 'Lịch sử cập nhật',
    more: (n: number) => `Xem thêm ${n} phiên bản cũ hơn`,
  },
  en: {
    title: 'Changelog',
    more: (n: number) => `Show ${n} older ${n === 1 ? 'version' : 'versions'}`,
  },
  zh: {
    title: '更新日志',
    more: (n: number) => `显示更早的 ${n} 个版本`,
  },
  ja: {
    title: '更新履歴',
    more: (n: number) => `以前のバージョンを表示（${n} 件）`,
  },
})

/** Số phiên bản mới nhất hiện sẵn; phần còn lại gom sau nút "Xem thêm". */
const RECENT = 3

// Trang /en, /zh, /ja (nội dung changelog chỉ có vi / en): mục có bản tiếng Anh thì hiện tiếng Anh, chưa có thì giữ tiếng Việt.
const ENTRIES =
  LANG !== 'vi'
    ? CHANGELOG.map((e) => (e.changesEn ? { ...e, title: e.titleEn ?? e.title, changes: e.changesEn } : e))
    : CHANGELOG

interface Props {
  /** Giữ component gắn và chỉ đổi `open` — gỡ hẳn khi đóng thì mất hiệu ứng trôi xuống. */
  open: boolean
  onClose: () => void
}

export function ChangelogModal({ open, onClose }: Props) {
  const [showAll, setShowAll] = useState(false)
  // Mở lại lần sau thì thu gọn như mặc định.
  useEffect(() => {
    if (!open) setShowAll(false)
  }, [open])
  const older = ENTRIES.length - RECENT
  const shown = showAll ? ENTRIES : ENTRIES.slice(0, RECENT)

  return (
    <AppSheet
      open={open}
      onClose={onClose}
      title={L.title}
    >
      <div className="mt-2 flex flex-col gap-6">
        {shown.map((e) => (
          <Entry key={e.version} entry={e} />
        ))}
        {!showAll && older > 0 && (
          <Button variant="secondary" size="sm" className="-mt-2 self-start rounded-full" onClick={() => setShowAll(true)}>
            {L.more(older)}
            <ChevronDown />
          </Button>
        )}
        <Credits />
      </div>
    </AppSheet>
  )
}

/** "2026-12-20" → "20 thg 12, 2026" / "Dec 20, 2026" / "2026年12月20日" theo ngôn ngữ trang. */
function fmtDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  if (!y || !m || !d) return iso
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(LOCALE, { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' })
}

function Entry({ entry: e }: { entry: ChangelogEntry }) {
  return (
    <section>
      <div className="mb-1.5 flex items-center gap-2">
        <Badge className="border-transparent bg-brand text-brand-foreground">
          v{e.version}
        </Badge>
        <time dateTime={e.date} className="text-xs text-muted-foreground">
          {fmtDate(e.date)}
        </time>
      </div>
      {e.title && <p className="mb-2 text-sm font-semibold text-foreground">{e.title}</p>}
      <ul className="flex list-disc flex-col gap-1.5 pl-5">
        {e.changes.map((c, i) => (
          <li key={i} className="text-[13px] leading-relaxed text-foreground">
            {c}
          </li>
        ))}
      </ul>
    </section>
  )
}
