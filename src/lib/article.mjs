// 記事本文の後処理と共通定数。旧 build.mjs から移したもので、
// 出力（見出しid・目次・公式リンク・画像寸法）は変えていない。
export const SITE = "https://kosoku-ryokin.com"
export const GA_ID = "G-5SQ2N4Y0YZ" // 本体と同じGA4プロパティ
export const AUTHOR = "高速料金計算"

// 記事本文の後処理: 見出しid付与・目次・公式リンクのアンカーテキスト個別化・画像寸法。
// 本文の事実は変更しない。画像寸法は実ファイルで確認した値（960pxサムネイル）。
const IMG_SIZE = {
  "Ashino_Park.jpg": [960, 639],
  "Takanosaki_Lighthouse.jpg": [960, 720],
  "960px-\u685c\u4e95": [960, 720],
}
export function processArticle(raw, p) {
  let sec = 0
  const toc = []
  let lastSpot = ""
  let body = raw.replace(/<h([23])>([\s\S]*?)<\/h\1>/g, (m, lv, inner) => {
    const text = inner.replace(/<[^>]+>/g, "")
    const id = lv === "2" ? `sec-${++sec}` : `spot-${text.match(/^\d+/)?.[0] ?? toc.length}`
    if (lv === "3") lastSpot = text.replace(/^\d+\.\s*/, "")
    toc.push({ lv, id, text })
    return `<h${lv} id="${id}">${inner}</h${lv}>`
  })
  // 公式リンク: 直前のキャンプ場名でアンカーテキストを個別化
  const spots = toc.filter((t) => t.lv === "3").map((t) => t.text.replace(/^\d+\.\s*/, ""))
  let i = 0
  body = body.replace(/>公式ページで確認する<\/a>/g, () => `>${spots[i++] ?? ""}の公式ページ</a>`)
  // 画像に width/height（CLS対策）
  body = body.replace(/<img src="([^"]+)"([^>]*)>/g, (m, src, rest) => {
    if (/\bwidth=/.test(rest)) return m
    const key = Object.keys(IMG_SIZE).find((k) => decodeURIComponent(src).includes(k) || src.includes(k))
    const size = key ? IMG_SIZE[key] : [960, 720]
    return `<img src="${src}" width="${size[0]}" height="${size[1]}"${rest}>`
  })
  const image = body.match(/<img src="([^"]+)"/)?.[1]
  const tocHtml = `<nav class="toc" aria-label="目次"><p class="toc-title">目次</p><ul>${toc
    .map((t) => `<li class="l${t.lv}"><a href="#${t.id}">${t.text}</a></li>`)
    .join("")}</ul></nav>`
  const [y, mo, d] = p.date.split("-")
  const meta = `<p class="post-meta">公開日: <time datetime="${p.date}">${y}年${Number(mo)}月${Number(d)}日</time>｜著者: ${AUTHOR}</p>`
  // h1直後に公開日・著者、目次は <!--toc--> があればそこ、無ければリード文の直後
  body = body.replace(/<\/h1>/, `</h1>\n${meta}`)
  body = body.includes("<!--toc-->")
    ? body.replace("<!--toc-->", tocHtml)
    : body.replace(/(<p class="lead">[\s\S]*?<\/p>)/, `$1\n${tocHtml}`)
  return { body, image }
}
