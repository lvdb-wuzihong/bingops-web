/**
 * 轻量安全 Markdown 渲染（用于 AI 分析 message 展示）。
 *
 * 安全策略：先将原始文本整体做 HTML 转义（不信任任何输入 HTML），
 * 再仅由本渲染器生成受限标签（标题/段落/列表/代码/引用/粗斜体/http(s) 链接），
 * 链接仅允许 http/https 协议，因而不存在原始 HTML/脚本注入面。
 * 不支持的 Markdown 语法按普通文本输出。
 */

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/** 行内语法（入参必须已完成 HTML 转义） */
function renderInline(text: string): string {
  // 保护行内代码，避免内部被粗体/斜体等二次处理
  const codeSlots: string[] = []
  let out = text.replace(/`([^`\n]+)`/g, (_m, code: string) => {
    const idx = codeSlots.length
    codeSlots.push(`<code>${code}</code>`)
    return `\u0000${idx}\u0000`
  })

  // 链接：仅允许 http/https（javascript:/data: 等协议降级为纯文本）
  out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_match, label: string, url: string) => {
    const decoded = url.replace(/&amp;/g, '&')
    if (!/^https?:\/\//i.test(decoded)) return label
    return `<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`
  })

  out = out.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
  out = out.replace(/~~([^~\n]+)~~/g, '<del>$1</del>')
  out = out.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>')

  // 恢复行内代码
  out = out.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => codeSlots[Number(i)] ?? '')
  return out
}

export function renderSafeMarkdown(source: string): string {
  const text = (source || '').replace(/\r\n?/g, '\n')
  const lines = text.split('\n')
  const htmlParts: string[] = []
  let i = 0

  let paraLines: string[] = []
  const flushParagraph = () => {
    if (!paraLines.length) return
    htmlParts.push(`<p>${paraLines.join('<br>')}</p>`)
    paraLines = []
  }

  while (i < lines.length) {
    const line = lines[i]
    const trimmed = line.trim()

    // 围栏代码块 ``` ... ```
    if (/^\s*```/.test(line)) {
      flushParagraph()
      const codeLines: string[] = []
      i++
      while (i < lines.length && !/^\s*```/.test(lines[i])) {
        codeLines.push(lines[i])
        i++
      }
      i++ // 跳过结束围栏（若不存在则已到末尾）
      htmlParts.push(`<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`)
      continue
    }

    if (!trimmed) {
      flushParagraph()
      i++
      continue
    }

    // 标题 # ~ ######
    const heading = trimmed.match(/^(#{1,6})\s+(.*)$/)
    if (heading) {
      flushParagraph()
      const level = heading[1].length
      htmlParts.push(`<h${level}>${renderInline(escapeHtml(heading[2].trim()))}</h${level}>`)
      i++
      continue
    }

    // 水平线
    if (/^-{3,}$/.test(trimmed) || /^\*{3,}$/.test(trimmed)) {
      flushParagraph()
      htmlParts.push('<hr>')
      i++
      continue
    }

    // 无序列表
    if (/^\s*[-*+]\s+/.test(line)) {
      flushParagraph()
      const items: string[] = []
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        const m = lines[i].match(/^\s*[-*+]\s+(.*)$/)
        items.push(`<li>${renderInline(escapeHtml(m ? m[1] : ''))}</li>`)
        i++
      }
      htmlParts.push(`<ul>${items.join('')}</ul>`)
      continue
    }

    // 有序列表
    if (/^\s*\d+[.)]\s+/.test(line)) {
      flushParagraph()
      const items: string[] = []
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        const m = lines[i].match(/^\s*\d+[.)]\s+(.*)$/)
        items.push(`<li>${renderInline(escapeHtml(m ? m[1] : ''))}</li>`)
        i++
      }
      htmlParts.push(`<ol>${items.join('')}</ol>`)
      continue
    }

    // 引用 >
    if (/^\s*>\s?/.test(line)) {
      flushParagraph()
      const quoteLines: string[] = []
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        quoteLines.push(escapeHtml(lines[i].replace(/^\s*>\s?/, '')))
        i++
      }
      htmlParts.push(`<blockquote>${quoteLines.map(renderInline).join('<br>')}</blockquote>`)
      continue
    }

    // 普通段落行（行内换行保留为 <br>）
    paraLines.push(renderInline(escapeHtml(line)))
    i++
  }
  flushParagraph()
  return htmlParts.join('')
}
