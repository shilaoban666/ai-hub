import { describe, expect, it } from 'vitest'
import { escapeHtml, highlight, toCsv, fmtBytes, fmtPercent } from '@/utils/format'
import { highlightHtml } from '@/utils/markdown'

describe('format utils', () => {
  it('escapes html before highlighting (XSS safe)', () => {
    expect(escapeHtml('<img onerror=x>')).toBe('&lt;img onerror=x&gt;')
    const out = highlight('<b>年假</b>怎么申请', '年假')
    expect(out).toContain('&lt;b&gt;')
    expect(out).toContain('<mark class="hl">年假</mark>')
  })
  it('highlights multiple words, case-insensitive, regex-safe', () => {
    expect(highlight('VPN 怎么连 vpn', 'vpn')).toBe('<mark class="hl">VPN</mark> 怎么连 <mark class="hl">vpn</mark>')
    expect(highlight('a+b (c)', 'a+b (c)')).toContain('<mark class="hl">a+b</mark>')
  })
  it('highlightHtml keeps tags intact', () => {
    const html = highlightHtml('<p><strong>年假</strong>申请</p>', '年假')
    expect(html).toBe('<p><strong><mark class="hl">年假</mark></strong>申请</p>')
  })
  it('toCsv quotes commas, quotes and newlines', () => {
    const csv = toCsv([{ a: 'x,y', b: 'say "hi"', c: 'l1\nl2' }], [
      { key: 'a', title: 'A' },
      { key: 'b', title: 'B' },
      { key: 'c', title: 'C' },
    ])
    expect(csv).toBe('A,B,C\n"x,y","say ""hi""","l1\nl2"')
  })
  it('bytes & percent', () => {
    expect(fmtBytes(1536)).toBe('1.5 KB')
    expect(fmtPercent(0.1234)).toBe('12.3%')
  })
})
