// ブログ用サイトマップ /blog/sitemap.xml
import { getCollection } from "astro:content"
import { SITE } from "../../lib/site.mjs"

export async function GET() {
  const posts = await getCollection("blog")
  const iso = (d: Date) => d.toISOString().slice(0, 10)
  const latest = posts.map((p) => iso(p.data.updated ?? p.data.date)).sort().at(-1)
  const urls = [
    { loc: `${SITE}/blog/`, lastmod: latest },
    ...posts.map((p) => ({ loc: `${SITE}/blog/${p.id}/`, lastmod: iso(p.data.updated ?? p.data.date) })),
  ]
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map((u) => `  <url><loc>${u.loc}</loc><lastmod>${u.lastmod}</lastmod></url>`)
    .join("\n")}\n</urlset>\n`
  return new Response(body, {
    headers: { "Content-Type": "application/xml; charset=utf-8" },
  })
}
