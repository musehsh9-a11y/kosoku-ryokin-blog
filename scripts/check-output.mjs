// ビルド出力の機械比較。移行・記事追加の前後で「意図しない差分」がないか検査する。
// 使い方: node scripts/check-output.mjs <旧dist> <新dist>
// 比較項目: ファイル一覧 / title・meta・canonical・og・twitter・robots / JSON-LD /
//   目次（件数・文言・href）/ 見出し（id・文言）/ 全リンク（href・アンカーテキスト・順序）/
//   画像（src・alt・width・height）/ 本文テキスト全文（空白正規化）/ sitemap の URL・lastmod
// 生HTMLの行差分は参考情報として件数だけ出す（空白・属性順の差はここに出る）。
// 特徴量に差分があれば終了コード1。
import { readdir, readFile } from "node:fs/promises"
import path from "node:path"

const [oldDir, newDir] = process.argv.slice(2)
if (!oldDir || !newDir) {
  console.error("使い方: node scripts/check-output.mjs <旧dist> <新dist>")
  process.exit(2)
}

async function listFiles(dir, base = dir) {
  const out = []
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) out.push(...(await listFiles(p, base)))
    else out.push(path.relative(base, p))
  }
  return out.sort()
}

const decode = (s) =>
  s
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
const textOf = (html) =>
  decode(
    html
      .replace(/<script[\s\S]*?<\/script>/g, " ")
      .replace(/<style[\s\S]*?<\/style>/g, " ")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/\s+/g, " ")
    .trim()
const attrs = (tag) => {
  const out = {}
  for (const m of tag.matchAll(/([\w:-]+)="([^"]*)"/g)) out[m[1]] = decode(m[2])
  return out
}

function features(file, html) {
  if (file.endsWith(".xml")) {
    return {
      sitemap: [...html.matchAll(/<url><loc>([^<]+)<\/loc><lastmod>([^<]+)<\/lastmod><\/url>/g)].map(
        (m) => `${m[1]} ${m[2]}`,
      ),
    }
  }
  const head = html.match(/<head[^>]*>([\s\S]*?)<\/head>/)?.[1] ?? ""
  const metas = [...head.matchAll(/<(?:meta|link)\b[^>]*>/g)]
    .map((m) => {
      const a = attrs(m[0])
      const key = a.name ?? a.property ?? a.rel ?? a.charset ?? "?"
      return `${key}=${a.content ?? a.href ?? a.charset ?? ""}`
    })
    .sort()
  const jsonLd = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(
    (m) => JSON.stringify(JSON.parse(m[1])),
  )
  const tocNav = html.match(/<nav class="toc"[\s\S]*?<\/nav>/)?.[0] ?? ""
  const toc = [...tocNav.matchAll(/<li class="(l\d)"><a href="([^"]+)">([\s\S]*?)<\/a><\/li>/g)].map(
    (m) => `${m[1]} ${m[2]} ${textOf(m[3])}`,
  )
  const headings = [...html.matchAll(/<h([123])(?:\s[^>]*)?>([\s\S]*?)<\/h\1>/g)].map((m) => {
    const id = m[0].match(/\bid="([^"]+)"/)?.[1] ?? "(idなし)"
    return `h${m[1]} #${id} ${textOf(m[2])}`
  })
  const links = [...html.matchAll(/<a\s[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g)].map(
    (m) => `${decode(m[1])} | ${textOf(m[2])}`,
  )
  const images = [...html.matchAll(/<img\s[^>]*>/g)].map((m) => {
    const a = attrs(m[0])
    return `${a.src} | alt=${a.alt ?? ""} | ${a.width ?? "?"}x${a.height ?? "?"}`
  })
  return {
    title: textOf(html.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? ""),
    metas,
    jsonLd,
    toc,
    headings,
    links,
    images,
    bodyText: textOf(html.match(/<body[^>]*>([\s\S]*?)<\/body>/)?.[1] ?? html),
  }
}

function diffList(label, a, b, problems) {
  const sa = Array.isArray(a) ? a : [a]
  const sb = Array.isArray(b) ? b : [b]
  if (JSON.stringify(sa) === JSON.stringify(sb)) {
    console.log(`  OK  ${label}: ${sa.length}件一致`)
    return
  }
  problems.push(label)
  console.log(`  NG  ${label}: 旧${sa.length}件 / 新${sb.length}件`)
  const max = Math.max(sa.length, sb.length)
  let shown = 0
  for (let i = 0; i < max && shown < 10; i++) {
    if (sa[i] !== sb[i]) {
      console.log(`      [${i}] 旧: ${String(sa[i]).slice(0, 160)}`)
      console.log(`      [${i}] 新: ${String(sb[i]).slice(0, 160)}`)
      shown++
    }
  }
}

const oldFiles = await listFiles(oldDir)
const newFiles = await listFiles(newDir)
const problems = []
console.log(`ファイル一覧: 旧${oldFiles.length} / 新${newFiles.length}`)
diffList("ファイル一覧", oldFiles, newFiles, problems)

for (const file of oldFiles.filter((f) => newFiles.includes(f))) {
  const [a, b] = await Promise.all([
    readFile(path.join(oldDir, file), "utf8"),
    readFile(path.join(newDir, file), "utf8"),
  ])
  console.log(`\n== ${file} (旧${a.length}文字 / 新${b.length}文字${a === b ? " / バイト完全一致" : ""})`)
  const fa = features(file, a)
  const fb = features(file, b)
  for (const key of Object.keys(fa)) diffList(key, fa[key], fb[key], problems)
  if (a !== b) {
    // タグ間の空白と実体参照（&#39; 等）を正規化して完全一致するか
    const norm = (s) => decode(s).replace(/>\s+</g, "><").trim()
    console.log(`  参考 空白・実体参照を正規化した生HTML: ${norm(a) === norm(b) ? "完全一致" : "差分あり"}`)
    const la = a.split("\n")
    const lb = b.split("\n")
    const setB = new Set(lb)
    const setA = new Set(la)
    console.log(
      `  参考 生HTML行差分: 旧のみ${la.filter((l) => !setB.has(l)).length}行 / 新のみ${lb.filter((l) => !setA.has(l)).length}行`,
    )
  }
}

console.log(
  problems.length === 0
    ? "\n結果: 特徴量の差分なし（全項目一致）"
    : `\n結果: 差分あり ${problems.length}項目: ${problems.join(", ")}`,
)
process.exit(problems.length === 0 ? 0 : 1)
