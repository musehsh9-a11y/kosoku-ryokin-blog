// ブログ用サイトマップ /blog/sitemap.xml（旧 build.mjs と同一の出力）
import { SITE } from "../../lib/article.mjs"
import { loadPosts } from "../../lib/posts.mjs"

export async function GET() {
  const posts = await loadPosts()
  const latest = posts.map((p) => p.updated ?? p.date).sort().at(-1)
  const urls = [
    { loc: `${SITE}/blog/`, lastmod: latest },
    ...posts.map((p) => ({ loc: `${SITE}/blog/${p.slug}/`, lastmod: p.updated ?? p.date })),
  ]
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map((u) => `  <url><loc>${u.loc}</loc><lastmod>${u.lastmod}</lastmod></url>`)
    .join("\n")}\n</urlset>\n`
  return new Response(body, {
    headers: { "Content-Type": "application/xml; charset=utf-8" },
  })
}
