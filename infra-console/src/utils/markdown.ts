import { marked } from 'marked'
import DOMPurify from 'dompurify'

marked.setOptions({ gfm: true, breaks: true })

/** Markdown → 经 DOMPurify 过滤的安全 HTML（防 XSS） */
export function renderMarkdown(src: string): string {
  const html = marked.parse(src || '', { async: false }) as string
  return DOMPurify.sanitize(html, { USE_PROFILES: { html: true } })
}

/** 在已净化的 HTML 文本节点中高亮关键词（不破坏标签结构） */
export function highlightHtml(html: string, keyword?: string): string {
  const words = (keyword || '').split(/\s+/).filter(Boolean)
  if (!words.length || typeof DOMParser === 'undefined') return html
  const re = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi')
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html')
  const root = doc.body.firstChild as HTMLElement
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const nodes: Text[] = []
  while (walker.nextNode()) nodes.push(walker.currentNode as Text)
  for (const node of nodes) {
    const text = node.nodeValue || ''
    if (!re.test(text)) continue
    re.lastIndex = 0
    const frag = doc.createDocumentFragment()
    let last = 0
    text.replace(re, (m, _g, offset: number) => {
      frag.appendChild(doc.createTextNode(text.slice(last, offset)))
      const mark = doc.createElement('mark')
      mark.className = 'hl'
      mark.textContent = m
      frag.appendChild(mark)
      last = offset + m.length
      return m
    })
    frag.appendChild(doc.createTextNode(text.slice(last)))
    node.parentNode!.replaceChild(frag, node)
  }
  return root.innerHTML
}
