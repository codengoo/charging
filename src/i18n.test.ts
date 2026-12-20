import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import {
  HTML_LANG,
  LANG_NAMES,
  LANGS,
  LOCALES,
  langFromLocale,
  langFromPath,
  pickFor,
  resolveDict,
  stripLang,
  withLang,
} from './i18n'

const ROOT = path.resolve(__dirname, '..')

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) return sourceFiles(p)
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) && !e.name.endsWith('.d.ts') ? [p] : []
  })
}

const propName = (p: ts.ObjectLiteralElementLike): string | null =>
  p.name && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name)) ? p.name.text : null

/** Bỏ `as X` / `satisfies X` / ngoặc để tới object literal bên trong. */
function unwrap(e: ts.Expression): ts.Expression {
  while (ts.isAsExpression(e) || ts.isSatisfiesExpression(e) || ts.isParenthesizedExpression(e)) e = e.expression
  return e
}

/** Đường dẫn mọi khoá lá của một object literal (lồng nhau: `themeNames.dark`). */
function keyPaths(e: ts.Expression, prefix = ''): string[] {
  const o = unwrap(e)
  if (!ts.isObjectLiteralExpression(o)) return []
  return o.properties.flatMap((p) => {
    const name = propName(p)
    if (name === null) return []
    const key = prefix + name
    const inner = ts.isPropertyAssignment(p) ? unwrap(p.initializer) : null
    return inner && ts.isObjectLiteralExpression(inner) ? [key, ...keyPaths(inner, key + '.')] : [key]
  })
}

interface Found {
  where: string
  langs: Map<string, ts.Expression>
}

/** Mọi lời gọi có đối số đầu là object literal chứa cả `vi` và `en` (pick / tr / pickFor …). */
function findDicts(): Found[] {
  const out: Found[] = []
  for (const file of [...sourceFiles(path.join(ROOT, 'src')), ...sourceFiles(path.join(ROOT, 'worker'))]) {
    const text = fs.readFileSync(file, 'utf8')
    const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
    const visit = (n: ts.Node) => {
      if (ts.isCallExpression(n)) {
        for (const arg of n.arguments) {
          const a = unwrap(arg)
          if (!ts.isObjectLiteralExpression(a)) continue
          const langs = new Map<string, ts.Expression>()
          for (const p of a.properties) {
            const name = propName(p)
            if (name && ts.isPropertyAssignment(p)) langs.set(name, p.initializer)
          }
          if (langs.has('vi') && langs.has('en')) {
            const { line } = sf.getLineAndCharacterOfPosition(n.getStart())
            out.push({ where: `${path.relative(ROOT, file)}:${line + 1}`, langs })
          }
        }
      }
      ts.forEachChild(n, visit)
    }
    visit(sf)
  }
  return out
}

describe('bộ chuỗi giao diện', () => {
  const dicts = findDicts()

  it('tìm thấy các bộ chuỗi', () => {
    expect(dicts.length).toBeGreaterThan(40)
  })

  it('mọi bộ chuỗi đều có đủ 4 ngôn ngữ', () => {
    const missing = dicts.flatMap((d) => LANGS.filter((l) => !d.langs.has(l)).map((l) => `${d.where} thiếu ${l}`))
    expect(missing).toEqual([])
  })

  it('zh / ja / en có đủ mọi khoá của vi (không trông vào dự phòng tiếng Anh)', () => {
    const problems: string[] = []
    for (const d of dicts) {
      const ref = keyPaths(d.langs.get('vi')!)
      for (const l of LANGS) {
        const e = d.langs.get(l)
        if (!e) continue
        const keys = new Set(keyPaths(e))
        const lack = ref.filter((k) => !keys.has(k))
        if (lack.length) problems.push(`${d.where} [${l}] thiếu: ${lack.join(', ')}`)
      }
    }
    expect(problems).toEqual([])
  })

  it('kiểu giá trị (chuỗi / hàm / object) khớp giữa các ngôn ngữ', () => {
    const kind = (e: ts.Expression) => {
      const u = unwrap(e)
      if (ts.isArrowFunction(u) || ts.isFunctionExpression(u)) return 'fn'
      if (ts.isObjectLiteralExpression(u)) return 'obj'
      if (ts.isArrayLiteralExpression(u)) return 'arr'
      return 'value'
    }
    const problems: string[] = []
    for (const d of dicts) {
      const ref = kind(d.langs.get('vi')!)
      for (const l of LANGS) {
        const e = d.langs.get(l)
        if (e && kind(e) !== ref) problems.push(`${d.where} [${l}] ${kind(e)} ≠ ${ref}`)
      }
    }
    expect(problems).toEqual([])
  })
})

describe('dự phòng tiếng Anh', () => {
  const d = {
    vi: { a: 'A-vi', b: 'B-vi' },
    en: { a: 'A-en', b: 'B-en' },
    zh: { a: 'A-zh' },
    ja: {},
  }
  it('khoá thiếu ở zh / ja lấy bản tiếng Anh', () => {
    expect(resolveDict(d, 'zh')).toEqual({ a: 'A-zh', b: 'B-en' })
    expect(resolveDict(d, 'ja')).toEqual({ a: 'A-en', b: 'B-en' })
    expect(resolveDict(d, 'vi')).toEqual(d.vi)
  })
  it('bộ chuỗi là chuỗi / hàm', () => {
    expect(pickFor('ja', { vi: 'Đóng', en: 'Close', zh: '关闭', ja: '閉じる' })).toBe('閉じる')
    const f = pickFor('zh', { vi: (n: number) => `${n} trạm`, en: (n: number) => `${n} stations`, zh: (n: number) => `${n} 个充电站`, ja: (n: number) => `${n} 件` })
    expect(f(3)).toBe('3 个充电站')
  })
})

describe('đường dẫn theo ngôn ngữ', () => {
  it('nhận tiền tố /en /zh /ja; gốc là tiếng Việt', () => {
    expect(langFromPath('/')).toBe('vi')
    expect(langFromPath('/en/')).toBe('en')
    expect(langFromPath('/zh/station/1-x')).toBe('zh')
    expect(langFromPath('/ja')).toBe('ja')
    expect(langFromPath('/japan')).toBe('vi')
    expect(langFromPath('/zhx/trip')).toBe('vi')
  })
  it('stripLang / withLang khứ hồi', () => {
    for (const l of LANGS) {
      for (const p of ['/', '/trip', '/station/12-abc']) expect(stripLang(withLang(p, l))).toBe(p)
    }
    expect(withLang('/', 'zh')).toBe('/zh/')
    expect(withLang('/trip', 'ja')).toBe('/ja/trip')
    expect(withLang('/trip', 'vi')).toBe('/trip')
  })
  it('locale trình duyệt → ngôn ngữ', () => {
    expect(langFromLocale('zh-TW')).toBe('zh')
    expect(langFromLocale('zh_Hans_CN')).toBe('zh')
    expect(langFromLocale('ja-JP')).toBe('ja')
    expect(langFromLocale('en-GB')).toBe('en')
    expect(langFromLocale('fr-FR')).toBeNull()
    expect(langFromLocale(undefined)).toBeNull()
  })
})

describe('bộ chọn ngôn ngữ', () => {
  it('có 4 ngôn ngữ, mỗi ngôn ngữ viết bằng chính chữ của nó', () => {
    expect(LANGS).toEqual(['vi', 'en', 'zh', 'ja'])
    expect(LANGS.map((l) => LANG_NAMES[l])).toEqual(['Tiếng Việt', 'English', '中文', '日本語'])
  })
  it('bảng cài đặt dựng danh sách từ LANGS', () => {
    const src = fs.readFileSync(path.join(ROOT, 'src/ui/SettingsSheet.tsx'), 'utf8')
    expect(src).toMatch(/LANGS\.map\(/)
    expect(src).toMatch(/LANG_NAMES\[l\]/)
  })
  it('mỗi ngôn ngữ có locale định dạng số / ngày và mã lang HTML', () => {
    expect(LOCALES).toEqual({ vi: 'vi-VN', en: 'en-US', zh: 'zh-CN', ja: 'ja-JP' })
    expect(HTML_LANG.zh).toBe('zh-Hans')
    expect((1234.5).toLocaleString(LOCALES.ja)).toBe('1,234.5')
    expect((1234.5).toLocaleString(LOCALES.vi)).toBe('1.234,5')
  })
})
