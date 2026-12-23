#!/usr/bin/env node
// 記事カード用の実物写真候補を Wikimedia Commons から自動収集する。
// AI生成画像は使わない方針のため、調達先はライセンス確認できる実物写真のみ。
// 採用ライセンス: CC0 / Public domain / CC BY / CC BY-SA（NC・ND・不明は除外）。
//
// 使い方:
//   node scripts/photos.mjs --name "道の駅かさま" --address "茨城県笠間市手越22-1"
//   node scripts/photos.mjs --file spots.json        # [{name,address}, ...] または [{name,lat,lon}, ...]
//   node scripts/photos.mjs --mdx src/content/blog/michi-no-eki-nap-free-parking.mdx
//   node scripts/photos.mjs --mdx <file> --json      # JSON出力（機械処理用）
//   node scripts/photos.mjs --mdx <file> --top 5     # 施設ごとの候補数（既定5）
//
// 検索は2系統: (1) ファイル名に施設名を含む intitle 検索、
// (2) 住所→座標（国土地理院ジオコーダ）からの地理検索（半径500m→1km→2km→5km）。
// 候補は名前一致度と距離で順位付けするが、自動採用はしない。
// 施設そのものの写真かどうかは、ファイルページを開いて目視確認してから使うこと。
// 出力の image / credit は SpotCard の props にそのまま貼れる形式。

import { readFile } from "node:fs/promises"

const UA = "kosoku-ryokin-blog-photos/1.0 (https://kosoku-ryokin.com/blog/)"
const COMMONS = "https://commons.wikimedia.org/w/api.php"
const GSI = "https://msearch.gsi.go.jp/address-search/AddressSearch"
const GEO_RADII = [500, 1000, 2000, 5000]

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function fetchJson(url) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": UA } })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      return await res.json()
    } catch (e) {
      if (attempt === 1) throw e
      await sleep(1500)
    }
  }
}

async function geocode(address) {
  const data = await fetchJson(`${GSI}?q=${encodeURIComponent(address)}`)
  const f = data?.[0]
  if (!f) return null
  const [lon, lat] = f.geometry.coordinates
  return { lat, lon }
}

const stripTags = (s) =>
  String(s ?? "")
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim()

// CC0 / Public domain / CC BY / CC BY-SA のみ採用。NC・ND は除外。
export function licenseOk(shortName, license) {
  const s = `${shortName ?? ""} ${license ?? ""}`.toLowerCase()
  if (/\bnc\b|-nc|noncommercial|non-commercial/.test(s)) return false
  if (/\bnd\b|-nd|noderiv/.test(s)) return false
  return /cc0|public domain|cc by|cc-by/.test(s)
}

const NOISE = /^(ISS\d|View of Earth|.*View of Earth)/i
function toCandidate(page, source, distanceM) {
  const ii = page.imageinfo?.[0]
  if (!ii) return null
  if (NOISE.test(page.title.replace(/^File:/, ""))) return null
  const meta = ii.extmetadata ?? {}
  const licenseShort = stripTags(meta.LicenseShortName?.value)
  const license = stripTags(meta.License?.value)
  if (!licenseOk(licenseShort, license)) return null
  const artist = stripTags(meta.Artist?.value) || "不明"
  const credit = stripTags(meta.Credit?.value)
  // utm パラメータを落として素のURLにする
  const clean = (u) => (u ? u.split("?")[0] : u)
  return {
    title: page.title.replace(/^File:/, ""),
    filePage: ii.descriptionurl,
    url: clean(ii.url),
    thumbUrl: clean(ii.thumburl),
    width: ii.width,
    height: ii.height,
    thumbWidth: ii.thumbwidth,
    thumbHeight: ii.thumbheight,
    license: licenseShort || license,
    artist,
    creditText: `写真: ${artist} / ${licenseShort || license}（Wikimedia Commons）`,
    source, // "name" | "geo"
    distanceM: distanceM ?? null,
    rawCredit: credit || null,
  }
}

async function commonsQuery(params) {
  const qs = new URLSearchParams({
    action: "query",
    format: "json",
    prop: "imageinfo|coordinates",
    iiprop: "url|size|extmetadata",
    iiurlwidth: "960",
    ...params,
  })
  const data = await fetchJson(`${COMMONS}?${qs}`)
  return Object.values(data?.query?.pages ?? {})
}

// 施設名の検索語バリエーション（「道の駅」接頭辞や括弧を落とした形も試す）
function nameVariants(name) {
  const variants = new Set([name])
  variants.add(name.replace(/^道の駅/, ""))
  variants.add(name.replace(/[「」『』]/g, ""))
  variants.add(name.replace(/^道の駅/, "").replace(/[「」『』]/g, ""))
  variants.add(name.replace(/キャンプ場.*$/, ""))
  variants.add(name.replace(/公園キャンプ場$/, "公園"))
  return [...variants].filter((v) => v.length >= 2)
}

async function searchByName(name) {
  const found = new Map()
  for (const variant of nameVariants(name)) {
    const pages = await commonsQuery({
      generator: "search",
      gsrsearch: `filetype:bitmap intitle:"${variant}"`,
      gsrnamespace: "6",
      gsrlimit: "20",
    })
    // ファイル名が英語等で intitle に当たらない場合の説明文検索（順位は名前スコアで下がる）
    const descPages = await commonsQuery({
      generator: "search",
      gsrsearch: `filetype:bitmap "${variant}"`,
      gsrnamespace: "6",
      gsrlimit: "10",
    })
    pages.push(...descPages)
    for (const p of pages) {
      const c = toCandidate(p, "name")
      if (c && !found.has(c.title)) found.set(c.title, c)
    }
    await sleep(300)
  }
  return [...found.values()]
}

function haversineM(lat1, lon1, lat2, lon2) {
  const R = 6371000
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLon = ((lon2 - lon1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2
  return Math.round(2 * R * Math.asin(Math.sqrt(a)))
}

async function searchByGeo(lat, lon) {
  const found = new Map()
  for (const radius of GEO_RADII) {
    const pages = await commonsQuery({
      generator: "geosearch",
      ggscoord: `${lat}|${lon}`,
      ggsradius: String(radius),
      ggsnamespace: "6",
      ggslimit: "50",
    })
    for (const p of pages) {
      const pc = p.coordinates?.[0]
      const dist = pc ? haversineM(lat, lon, pc.lat, pc.lon) : null
      const c = toCandidate(p, "geo", dist)
      if (c && !found.has(c.title)) found.set(c.title, c)
    }
    if (found.size >= 10) break
    await sleep(300)
  }
  return [...found.values()]
}

// 名前一致度: 施設名（接頭辞・括弧除去）の部分文字列がファイル名に含まれる割合
function nameScore(name, title) {
  const core = name.replace(/^道の駅/, "").replace(/[「」『』～~]/g, "")
  const t = title.replace(/\.[a-z0-9]+$/i, "")
  if (t.includes(name)) return 100
  if (core && t.includes(core)) return 90
  // 2文字以上の共通部分文字列の最長で近似
  let best = 0
  for (let i = 0; i < core.length; i++) {
    for (let j = i + 2; j <= core.length; j++) {
      if (t.includes(core.slice(i, j))) best = Math.max(best, j - i)
    }
  }
  return core.length ? Math.round((best / core.length) * 80) : 0
}

function rank(name, candidates) {
  for (const c of candidates) {
    c.nameScore = nameScore(name, c.title)
    c.score =
      c.nameScore * 10 +
      (c.source === "name" ? 50 : 0) +
      (c.distanceM != null ? Math.max(0, 30 - c.distanceM / 100) : 0) +
      (c.width >= 960 ? 10 : 0)
  }
  return candidates.sort((a, b) => b.score - a.score)
}

export async function collectPhotos(spot, top = 5) {
  const byName = await searchByName(spot.name)
  let coord = spot.lat != null && spot.lon != null ? { lat: spot.lat, lon: spot.lon } : null
  if (!coord && spot.address) coord = await geocode(spot.address)
  const byGeo = coord ? await searchByGeo(coord.lat, coord.lon) : []
  const merged = new Map()
  for (const c of [...byName, ...byGeo]) {
    const prev = merged.get(c.title)
    if (!prev) merged.set(c.title, c)
    else if (prev.source !== "name" && c.source === "name") merged.set(c.title, { ...c, distanceM: prev.distanceM })
    else if (prev.distanceM == null) prev.distanceM = c.distanceM
  }
  const ranked = rank(spot.name, [...merged.values()])
  return { name: spot.name, address: spot.address ?? null, coord, candidates: ranked.slice(0, top), totalCandidates: ranked.length }
}

function propsSnippet(spotName, c) {
  const image = { src: c.thumbUrl, alt: spotName, width: c.thumbWidth, height: c.thumbHeight }
  return `image={${JSON.stringify(image)}}\n  credit={${JSON.stringify(c.creditText)}}`
}

function printResult(r) {
  console.log(`\n## ${r.name}${r.address ? `（${r.address}）` : ""}`)
  if (!r.candidates.length) {
    console.log("候補なし")
    return
  }
  r.candidates.forEach((c, i) => {
    const dist = c.distanceM != null ? ` 距離約${Math.round(c.distanceM)}m` : ""
    console.log(
      `${i + 1}. [${c.source === "name" ? "名前一致" : "地理検索"} 名前スコア${c.nameScore}] ${c.title}（${c.width}x${c.height}、${c.license}、${c.artist}${dist}）`,
    )
    console.log(`   ${c.filePage}`)
    console.log(`   ${propsSnippet(r.name, c).replace(/\n/g, "\n   ")}`)
  })
}

// MDXから SpotCard の name / address を抜く（読むだけ）
async function spotsFromMdx(path) {
  const text = await readFile(path, "utf8")
  const spots = []
  for (const block of text.split("<SpotCard").slice(1)) {
    const name = block.match(/name=(?:"([^"]+)"|\{"([^"]+)"\})/)
    const address = block.match(/address=(?:"([^"]+)"|\{"([^"]+)"\})/)
    if (name) spots.push({ name: name[1] ?? name[2], address: address ? (address[1] ?? address[2]) : null })
  }
  return spots
}

async function main() {
  const args = process.argv.slice(2)
  const opt = (flag) => {
    const i = args.indexOf(flag)
    return i >= 0 ? args[i + 1] : null
  }
  const top = Number(opt("--top") ?? 5)
  let spots = []
  if (opt("--file")) spots = JSON.parse(await readFile(opt("--file"), "utf8"))
  else if (opt("--mdx")) spots = await spotsFromMdx(opt("--mdx"))
  else if (opt("--name")) spots = [{ name: opt("--name"), address: opt("--address") }]
  else {
    console.error("使い方: node scripts/photos.mjs --name <施設名> --address <住所> | --file spots.json | --mdx <記事.mdx> [--json] [--top N]")
    process.exit(2)
  }
  const results = []
  for (const spot of spots) {
    results.push(await collectPhotos(spot, top))
    await sleep(300)
  }
  if (args.includes("--json")) console.log(JSON.stringify(results, null, 2))
  else results.forEach(printResult)
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => {
    console.error(e)
    process.exit(1)
  })
}
