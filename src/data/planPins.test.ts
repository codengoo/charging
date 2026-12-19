import { describe, expect, it } from 'vitest'
import { PINS_MAX, parsePins, pinKey, putPins } from '@/data/planPins'

const f = (id: string, toPct: number | null = null) => ({ id, toPct })
const e = (key: string, fixed = [f('1')], at = 1) => ({ key, fixed, at })

describe('planPins', () => {
  it('khoá gồm tuyến và link', () => {
    expect(pinKey('https://maps.app.goo.gl/x', 1)).not.toBe(pinKey('https://maps.app.goo.gl/x', 0))
  })
  it('bỏ phần tử sai kiểu, điểm chốt hỏng hoặc rỗng', () => {
    expect(parsePins('x')).toEqual([])
    expect(
      parsePins([e('a'), { key: 'b', fixed: [{ id: 1 }], at: 1 }, { key: 'c', fixed: [], at: 1 }, null, e('d', [f('2', 80), f('3')])]),
    ).toEqual([e('a'), e('d', [f('2', 80), f('3')])])
    expect(parsePins([{ key: 'x', fixed: [{ id: '1', toPct: Infinity }], at: 1 }])).toEqual([])
  })
  it('ghi lên đầu, thay bản cũ cùng khoá; rỗng = xoá', () => {
    const list = [e('a'), e('b')]
    expect(putPins(list, 'b', [f('9')], 5)).toEqual([e('b', [f('9')], 5), e('a')])
    expect(putPins(list, 'a', [], 5)).toEqual([e('b')])
  })
  it(`tối đa ${PINS_MAX} hành trình`, () => {
    const many = Array.from({ length: PINS_MAX }, (_, i) => e(String(i)))
    const next = putPins(many, 'new', [f('1')], 2)
    expect(next).toHaveLength(PINS_MAX)
    expect(next[0].key).toBe('new')
  })
})
