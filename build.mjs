// kosoku-ryokin.com/blog/ 配下だけを受け持つ静的ブログのビルド。
// 本体（routesearch-web）とは別リポジトリ・別Workerで、記事追加時に
// 本体のビルドを走らせないための構成。出力は dist/blog/... に置き、
// URLパスとファイルパスを一致させる。
import { mkdir, readFile, rm, writeFile } from "node:fs/promises"
import path from "node:path"

const SITE = "https://kosoku-ryokin.com"
const GA_ID = "G-5SQ2N4Y0YZ" // 本体と同じGA4プロパティ
const posts = JSON.parse(await readFile("posts.json", "utf8"))

const css = `
*{box-sizing:border-box}body{margin:0;background:#f7f8fa;color:#1e293b;font-family:-apple-system,"Hiragino Sans","Noto Sans JP",sans-serif}
/* ヘッダー・フッターは本体 routesearch-web の site-shell.tsx と同じ見た目 */
/* 本体と同じ display:contents。これがないと sticky が header の高さ内に閉じ込められて追従しない */
header{display:contents}
.app-strip{position:sticky;top:0;z-index:40;border-bottom:1px solid #e2e8f0;background:#fff}
.app-strip .inner{max-width:1024px;margin:0 auto;padding:8px 16px;display:flex;align-items:center;gap:12px}
.app-strip img{width:36px;height:36px;flex:none;border-radius:4px}
.app-strip .t{min-width:0;flex:1;line-height:1.25}
.app-strip .t b{display:block;font-size:14px;color:#0f172a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.app-strip .t span{display:block;font-size:11px;color:#64748b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.app-strip .cta{flex:none;background:#0f2a52;color:#fff;text-decoration:none;font-size:14px;font-weight:700;padding:8px 14px;border-radius:2px}
.app-strip .cta:hover{opacity:.85}
.site-header{background:#fff;box-shadow:0 1px 4px rgba(15,42,82,.12)} .site-header .bar{height:4px;background:#0f2a52}
.site-header .inner{max-width:1024px;margin:0 auto;padding:0 16px;height:64px;display:flex;align-items:center;gap:12px}
.site-header .logo{display:flex;align-items:center;gap:10px;min-width:0;text-decoration:none}
.site-header .logo img{width:40px;height:40px;flex:none;border-radius:6px}
.site-header .logo .t{min-width:0}
.site-header .logo .name{display:block;font-size:18px;font-weight:700;line-height:1.25;letter-spacing:-.025em;color:#0f2a52;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.site-header .logo .sub{display:none;font-size:11px;line-height:1.25;color:#64748b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.site-header nav{margin-left:auto;display:flex;flex:none;align-items:center;font-size:14px;font-weight:700}
.site-header nav a{color:#334155;text-decoration:none;padding:8px 12px;border-radius:6px;white-space:nowrap}
.site-header nav a:hover{background:#f1f5f9;color:#2563eb}
@media(max-width:639px){.site-header .inner{gap:8px}.site-header nav a{padding:8px 7px}}
@media(min-width:640px){.site-header .logo .sub{display:block}}
main{max-width:768px;margin:0 auto;padding:20px 16px 48px}
.breadcrumb{font-size:12px;color:#64748b;margin:0 0 12px} .breadcrumb a{color:#64748b;text-decoration:none}
h1{border-left:4px solid #2563eb;padding-left:10px;color:#0f2a52;font-size:22px;line-height:1.4;margin:0 0 16px}
.lead,.note{font-size:14px;line-height:1.7;color:#475569} .note{background:#fff;border:1px solid #e2e8f0;border-radius:6px;padding:12px 14px}
.criteria{font-size:14px;line-height:1.8;color:#475569;padding-left:20px}
h2{color:#0f2a52;font-size:18px;margin:28px 0 12px}
.card{background:#fff;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;margin-bottom:16px}
.ph{aspect-ratio:16/9;background:#dbeafe} .ph img{width:100%;height:100%;object-fit:cover;display:block}
.credit{margin:6px 0 0;color:#94a3b8;font-size:11px}
.body{padding:14px 16px 16px} .badges{display:flex;gap:6px;flex-wrap:wrap}
.b{font-size:12px;font-weight:700;border:1px solid #cbd5e1;border-radius:999px;padding:2px 8px;color:#334155}
.b.free{background:#2563eb;border-color:#2563eb;color:#fff}
h3{margin:10px 0 2px;font-size:17px;color:#0f2a52} .place{margin:0;color:#64748b;font-size:13px}
dl{margin:12px 0} dl div{display:flex;gap:12px;padding:6px 0;border-top:1px solid #f1f5f9;font-size:14px}
dt{width:84px;flex:none;color:#64748b;font-weight:700} dd{margin:0}
main a{color:#2563eb;font-weight:700;font-size:14px;text-decoration:none}
.post-list{background:#fff;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden}
.post-list a{display:block;padding:16px;color:#1e293b;border-top:1px solid #f1f5f9}
.post-list a:first-child{border-top:none} .post-list a:hover{background:#eff6ff}
.post-list .t{font-size:15px;font-weight:700;display:block}
.post-list .d{font-size:13px;color:#475569;line-height:1.6;display:block;margin-top:4px;font-weight:400}
.post-list time{font-size:12px;color:#94a3b8}
footer{background:#0f2a52;color:#cbd5e1;margin-top:0}
footer .inner{max-width:1024px;margin:0 auto;padding:40px 16px;display:grid;gap:32px}
footer .brand{max-width:576px}
footer .brand .name{margin:0;font-size:16px;font-weight:700;color:#fff}
footer .brand p{margin:8px 0 0;font-size:12px;line-height:1.625}
footer nav{font-size:14px}
footer nav .menu-title{margin:0;font-weight:700;color:#fff}
footer nav ul{list-style:none;margin:8px 0 0;padding:0;display:flex;flex-direction:column;gap:6px}
footer nav a{color:#cbd5e1;text-decoration:none}
footer nav a:hover{color:#fff;text-decoration:underline}
footer .copy{border-top:1px solid rgba(255,255,255,.1)}
footer .copy p{max-width:1024px;margin:0 auto;padding:12px 16px;font-size:11px;color:#94a3b8}
@media(min-width:640px){footer .inner{grid-template-columns:1fr auto}}
.post-meta{font-size:13px;color:#64748b;margin:-6px 0 14px}
.toc{background:#fff;border:1px solid #e2e8f0;border-radius:8px;padding:14px 16px;margin:0 0 20px}
.toc .toc-title{font-size:14px;font-weight:700;color:#0f2a52;margin:0 0 8px}
.toc ul{list-style:none;margin:0;padding:0}
.toc li{font-size:14px;line-height:1.9}
.toc li.l3{padding-left:16px;font-size:13px}
.toc a{font-weight:400}
@media(min-width:640px){.card:not(.nophoto){display:grid;grid-template-columns:280px 1fr} .ph{aspect-ratio:auto;min-height:100%}}
`

const AUTHOR = "高速料金計算"

function layout({ title, description, canonical, body, breadcrumb, ogType = "article", noindex = false, image, jsonLd, published }) {
  const head = noindex
    ? `<meta name="robots" content="noindex">`
    : `<link rel="canonical" href="${canonical}">
<meta name="robots" content="index,follow,max-image-preview:large,max-snippet:-1">
<meta property="og:type" content="${ogType}">
<meta property="og:site_name" content="高速料金計算">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:url" content="${canonical}">${image ? `\n<meta property="og:image" content="${image}">` : ""}${published ? `\n<meta property="article:published_time" content="${published}">\n<meta property="article:author" content="${AUTHOR}">` : ""}
<meta name="twitter:card" content="${image ? "summary_large_image" : "summary"}">
<meta name="twitter:title" content="${title}">
<meta name="twitter:description" content="${description}">${image ? `\n<meta name="twitter:image" content="${image}">` : ""}`
  const ld = jsonLd
    ? `<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, "\\u003c")}</script>\n`
    : ""
  return `<!doctype html>
<html lang="ja"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}｜高速料金計算</title>
<meta name="description" content="${description}">
${head}
<link rel="icon" href="/icon.png">
${ld}<style>${css}</style>
<script async src="https://www.googletagmanager.com/gtag/js?id=${GA_ID}"></script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','${GA_ID}')</script>
</head><body>
<header>
<section class="app-strip" aria-label="アプリの紹介"><div class="inner">
<img src="/icon.png" alt="" width="36" height="36">
<span class="t"><b>高速料金計算アプリ</b><span>ETC・通常・ガソリン代・割り勘をまとめて計算</span></span>
<a class="cta" href="https://apps.apple.com/jp/app/id6458345949" target="_blank" rel="noopener noreferrer">アプリを使う ›</a>
</div></section>
<div class="site-header"><div class="bar"></div><div class="inner">
<a class="logo" href="/"><img src="/icon.png" alt="高速料金計算のアイコン" width="40" height="40"><span class="t"><span class="name">高速料金計算</span><span class="sub">ETC・通常料金とガソリン代をまとめて計算</span></span></a>
<nav aria-label="メインメニュー"><a href="/">料金検索</a><a href="/ic/">IC一覧</a><a href="/blog/">ブログ</a></nav>
</div></div>
</header>
<main>
${breadcrumb}
${body}
</main>
<footer><div class="inner">
<div class="brand"><p class="name">高速料金計算</p>
<p>表示される料金・距離・所要時間は目安です。実際の料金は走行経路や割引の適用条件によって変わる場合があります。正確な情報は各道路事業者の公式サイトをご確認ください。地名検索にはOpenStreetMap（Nominatim）を利用しています。© OpenStreetMap contributors</p></div>
<nav aria-label="フッターメニュー"><p class="menu-title">メニュー</p><ul>
<li><a href="/">高速料金を計算する</a></li>
<li><a href="/ic/">主要ICの料金一覧</a></li>
<li><a href="/city/">都市別の高速料金</a></li>
<li><a href="/guide/">ETC割引・高速料金の解説記事</a></li>
<li><a href="/blog/">車旅・無料キャンプ場ブログ</a></li>
<li><a href="/widget/">料金計算ウィジェット（無料埋め込み）</a></li>
<li><a href="/about/">運営者情報・出典・免責事項</a></li>
<li><a href="/privacy/">プライバシーポリシー</a></li>
<li><a href="/legal/terms/">高速料金API 利用規約</a></li>
<li><a href="/legal/tokushoho/">特定商取引法に基づく表記</a></li>
</ul></nav>
</div>
<div class="copy"><p>© 高速料金計算</p></div></footer>
</body></html>
`
}

// 記事本文の後処理: 見出しid付与・目次・公式リンクのアンカーテキスト個別化・画像寸法。
// 本文の事実は変更しない。画像寸法は実ファイルで確認した値（960pxサムネイル）。
const IMG_SIZE = {
  "Ashino_Park.jpg": [960, 639],
  "Takanosaki_Lighthouse.jpg": [960, 720],
  "960px-\u685c\u4e95": [960, 720],
}
function processArticle(raw, p) {
  let sec = 0
  const toc = []
  let lastSpot = ""
  let body = raw.replace(/<h([23])>([^<]+)<\/h\1>/g, (m, lv, text) => {
    const id = lv === "2" ? `sec-${++sec}` : `spot-${text.match(/^\d+/)?.[0] ?? toc.length}`
    if (lv === "3") lastSpot = text.replace(/^\d+\.\s*/, "")
    toc.push({ lv, id, text })
    return `<h${lv} id="${id}">${text}</h${lv}>`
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
  // h1直後に公開日・著者、リード文の直後に目次
  body = body.replace(/<\/h1>/, `</h1>\n${meta}`)
  body = body.replace(/(<p class="lead">[\s\S]*?<\/p>)/, `$1\n${tocHtml}`)
  return { body, image }
}

await rm("dist", { recursive: true, force: true })

// 記事一覧 /blog/
const listBody = `<h1>車旅・無料キャンプ場ブログ</h1>
<p class="lead">高速料金計算のブログです。車で行ける無料キャンプ場など、車でのお出かけ・車旅に役立つ情報を、自治体などの公式ページで確認してまとめています。</p>
<div class="post-list">${posts
  .map(
    (p) =>
      `<a href="/blog/${p.slug}/"><time datetime="${p.date}">${p.date}</time><span class="t">${p.title}</span><span class="d">${p.description}</span></a>`,
  )
  .join("")}</div>`
await mkdir("dist/blog", { recursive: true })
await writeFile(
  "dist/blog/index.html",
  layout({
    title: "車旅・無料キャンプ場ブログ",
    description:
      "高速料金計算のブログ。車で行ける無料キャンプ場など、車でのお出かけ・車旅に役立つ情報を、自治体などの公式ページで確認してまとめています。",
    ogType: "website",
    canonical: `${SITE}/blog/`,
    image: `${SITE}/opengraph-image`,
    jsonLd: {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "高速料金計算", item: `${SITE}/` },
        { "@type": "ListItem", position: 2, name: "ブログ", item: `${SITE}/blog/` },
      ],
    },
    breadcrumb: `<p class="breadcrumb"><a href="/">高速料金計算</a> › ブログ</p>`,
    body: listBody,
  }),
)

// 各記事 /blog/<slug>/
for (const p of posts) {
  const raw = await readFile(p.file, "utf8")
  const { body, image } = processArticle(raw, p)
  const canonical = `${SITE}/blog/${p.slug}/`
  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "BlogPosting",
      headline: p.title,
      description: p.description,
      datePublished: p.date,
      dateModified: p.updated ?? p.date,
      author: { "@type": "Organization", name: AUTHOR, url: `${SITE}/` },
      publisher: { "@type": "Organization", name: AUTHOR, url: `${SITE}/` },
      mainEntityOfPage: canonical,
      ...(image ? { image } : {}),
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "高速料金計算", item: `${SITE}/` },
        { "@type": "ListItem", position: 2, name: "ブログ", item: `${SITE}/blog/` },
        { "@type": "ListItem", position: 3, name: p.title, item: canonical },
      ],
    },
  ]
  const dir = path.join("dist/blog", p.slug)
  await mkdir(dir, { recursive: true })
  await writeFile(
    path.join(dir, "index.html"),
    layout({
      title: p.title,
      description: p.description,
      canonical,
      ogType: "article",
      image,
      jsonLd,
      published: p.date,
      breadcrumb: `<p class="breadcrumb"><a href="/">高速料金計算</a> › <a href="/blog/">ブログ</a> › ${p.title}</p>`,
      body,
    }),
  )
}

// ブログ用サイトマップ /blog/sitemap.xml
const latest = posts.map((p) => p.updated ?? p.date).sort().at(-1)
const urls = [
  { loc: `${SITE}/blog/`, lastmod: latest },
  ...posts.map((p) => ({ loc: `${SITE}/blog/${p.slug}/`, lastmod: p.updated ?? p.date })),
]
await writeFile(
  "dist/blog/sitemap.xml",
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map((u) => `  <url><loc>${u.loc}</loc><lastmod>${u.lastmod}</lastmod></url>`)
    .join("\n")}\n</urlset>\n`,
)

// /blog（スラッシュなし）用。assetsの404-pageでも拾えるよう置く
await writeFile(
  "dist/404.html",
  layout({
    title: "ページが見つかりません",
    description: "お探しのページは見つかりませんでした。",
    noindex: true,
    breadcrumb: "",
    body: `<h1>ページが見つかりません</h1><p class="lead"><a href="/blog/">ブログ一覧</a>へどうぞ。</p>`,
  }),
)

console.log(`built ${posts.length} post(s) -> dist/blog/`)
