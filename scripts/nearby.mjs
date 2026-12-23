#!/usr/bin/env node
// 周辺施設（温泉／スーパー／ガソリンスタンド）の候補をOSMから自動生成する。
// 住所→座標は国土地理院ジオコーダ、周辺検索はOpenStreetMap Overpass API。
// データは© OpenStreetMap contributors（ODbL）。記事に載せる前に施設の実在を
// 公式サイト等で確認すること（OSMは登録漏れ・閉店情報の古さがある）。
//
// 使い方:
//   node scripts/nearby.mjs --name "道の駅かさま" --address "茨城県笠間市手越22-1"
//   node scripts/nearby.mjs --file spots.json          # [{name,address}, ...] または [{name,lat,lon}, ...]
//   node scripts/nearby.mjs --file spots.json --json   # JSON出力（機械処理用）
//   node scripts/nearby.mjs --file spots.json --top 3  # カテゴリごとの候補数（既定3）
//   node scripts/nearby.mjs --file spots.json --radius 30000  # 最大検索半径m（既定30000）
//
// 出力の nearby 文字列は記事カードの nearby props にそのまま貼れる形式。
// スーパーが遠い/無い場合はコンビニ候補も出すので、代替にするか判断すること。

import { readFile } from "node:fs/promises"

const UA = "kosoku-ryokin-blog-nearby/1.0 (https://kosoku-ryokin.com/blog/)"
const OVERPASS_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
]
const GSI = "https://msearch.gsi.go.jp/address-search/AddressSearch"

const CATEGORIES = [
  {
    key: "onsen",
    label: "温泉",
    selectors: [
      'nwr["amenity"="public_bath"]',
      'nwr["leisure"="spa"]',
      'nwr["natural"="hot_spring"]',
      'nwr["amenity"="spa"]',
      // 温泉宿・日帰り温泉は tourism=hotel 等で名前だけが手がかりのことが多い
      'nwr["tourism"~"hotel|guest_house|hostel"]["name"~"温泉"]',
      'nwr["leisure"="public_bath"]',
    ],
  },
  {
    key: "supermarket",
    label: "スーパー",
    selectors: ['nwr["shop"="supermarket"]'],
  },
  {
    key: "fuel",
    label: "ガソリンスタンド",
    selectors: ['nwr["amenity"="fuel"]'],
  },
  {
    key: "convenience",
    label: "コンビニ",
    selectors: ['nwr["shop"="convenience"]'],
  },
]

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// 既存記事の表記: 直線約○km（10km未満は小数1桁、末尾.0は落とす）
export function formatKm(km) {
  const v = km < 10 ? Math.round(km * 10) / 10 : Math.round(km)
  return `直線約${Number.isInteger(v) ? v : v.toFixed(1)}km`
}

function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLon = ((lon2 - lon1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(a))
}

async function fetchWithRetry(url, options = {}) {
  let lastErr
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, {
        ...options,
        headers: { "User-Agent": UA, ...(options.headers ?? {}) },
      })
      if (res.ok) return res
      lastErr = new Error(`HTTP ${res.status} ${url}`)
      if (res.status !== 429 && res.status < 500) throw lastErr
    } catch (e) {
      lastErr = e
    }
    if (attempt === 0) await sleep(5000)
  }
  throw lastErr
}

export async function geocode(address) {
  const res = await fetchWithRetry(`${GSI}?q=${encodeURIComponent(address)}`)
  const data = await res.json()
  if (!data.length) throw new Error(`ジオコーディング失敗: ${address}`)
  const [lon, lat] = data[0].geometry.coordinates
  return { lat, lon, title: data[0].properties?.title ?? "", source: "gsi" }
}

// 施設名でOSM（Nominatim）を検索する。住所ジオコーダは字・町レベルの
// 代表点しか返らないことが多く距離がずれるため、施設名検索を優先する。
// 同名の別施設を拾わないよう、住所ジオコーダの点から30km以内のみ採用。
export async function geocodeSpot(spot) {
  const byAddress = spot.address ? await geocode(spot.address).catch(() => null) : null
  if (spot.name) {
    const url =
      "https://nominatim.openstreetmap.org/search?format=json&limit=5&countrycodes=jp&q=" +
      encodeURIComponent(spot.name)
    const res = await fetchWithRetry(url).catch(() => null)
    if (res) {
      const data = await res.json().catch(() => [])
      for (const hit of data) {
        const lat = Number(hit.lat)
        const lon = Number(hit.lon)
        if (!byAddress || haversineKm(byAddress.lat, byAddress.lon, lat, lon) < 30) {
          return { lat, lon, title: hit.display_name, source: "nominatim" }
        }
      }
    }
    await sleep(1100) // Nominatim利用規約: 1req/秒まで
  }
  if (byAddress) return byAddress
  throw new Error(`ジオコーディング失敗: ${spot.name ?? spot.address}`)
}

function buildQuery(lat, lon, radius) {
  const parts = []
  for (const cat of CATEGORIES) {
    for (const sel of cat.selectors) {
      parts.push(`${sel}(around:${radius},${lat},${lon});`)
    }
  }
  return `[out:json][timeout:60];(${parts.join("")});out center tags;`
}

function classify(tags) {
  if (!tags) return null
  if (
    tags.amenity === "public_bath" ||
    tags.leisure === "spa" ||
    tags.leisure === "public_bath" ||
    tags.natural === "hot_spring" ||
    tags.amenity === "spa" ||
    (["hotel", "guest_house", "hostel"].includes(tags.tourism) && (tags.name ?? "").includes("温泉"))
  )
    return "onsen"
  if (tags.shop === "supermarket") return "supermarket"
  if (tags.amenity === "fuel") return "fuel"
  if (tags.shop === "convenience") return "convenience"
  return null
}

async function overpass(lat, lon, radius) {
  let lastErr
  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded" },
        body: `data=${encodeURIComponent(buildQuery(lat, lon, radius))}`,
      })
      if (!res.ok) throw new Error(`HTTP ${res.status} ${endpoint}`)
      const text = await res.text()
      if (text.trimStart().startsWith("<")) throw new Error(`Overpassエラー応答 ${endpoint}`)
      const data = JSON.parse(text)
      return data.elements ?? []
    } catch (e) {
      lastErr = e
      await sleep(3000)
    }
  }
  throw lastErr
}

export async function findNearby(spot, { maxRadius = 30000, top = 3 } = {}) {
  const geo =
    spot.lat != null && spot.lon != null
      ? { lat: spot.lat, lon: spot.lon, source: "input" }
      : await geocodeSpot(spot)
  const { lat, lon } = geo
  // まず15kmで探し、必須3カテゴリが揃わなければ最大半径まで広げる
  const radii = [...new Set([15000, maxRadius].filter((r) => r <= maxRadius))]
  let elements = []
  let usedRadius = radii[radii.length - 1]
  for (const radius of radii) {
    elements = await overpass(lat, lon, radius)
    usedRadius = radius
    const found = new Set(elements.map((e) => classify(e.tags)).filter(Boolean))
    if (["onsen", "supermarket", "fuel"].every((k) => found.has(k))) break
    await sleep(1200)
  }
  const byCat = Object.fromEntries(CATEGORIES.map((c) => [c.key, []]))
  for (const e of elements) {
    const cat = classify(e.tags)
    if (!cat) continue
    let name = e.tags.name ?? e.tags.brand ?? e.tags.operator
    if (!name) continue
    // OSMの「施設名;温泉名」形式は温泉名側を取る
    if (name.includes(";")) {
      const parts = name.split(";").map((s) => s.trim()).filter(Boolean)
      name = parts.find((p) => /温泉|湯/.test(p)) ?? parts[0]
    }
    if (cat === "onsen" && /足湯|駐車場|屋上/.test(name)) continue
    // コンビニが shop=supermarket で登録されているケースを除外
    if (cat === "supermarket" && /セブン|ローソン|ファミリーマート|ミニストップ|デイリーヤマザキ/.test(name)) continue
    const elat = e.lat ?? e.center?.lat
    const elon = e.lon ?? e.center?.lon
    if (elat == null || elon == null) continue
    const km = haversineKm(lat, lon, elat, elon)
    byCat[cat].push({ name, km: Math.round(km * 100) / 100, osm: `${e.type}/${e.id}` })
  }
  for (const key of Object.keys(byCat)) {
    byCat[key].sort((a, b) => a.km - b.km)
    // 同名施設の重複登録（建物と敷地など）を除去
    const deduped = []
    for (const c of byCat[key]) {
      if (deduped.some((d) => d.name === c.name && Math.abs(d.km - c.km) < 0.5)) continue
      deduped.push(c)
    }
    byCat[key] = deduped.slice(0, top)
  }
  const nearby = ["onsen", "supermarket", "fuel"]
    .filter((k) => byCat[k].length)
    .map((k) => {
      const label = CATEGORIES.find((c) => c.key === k).label
      const best = byCat[k][0]
      return `${label}：${best.name}（${formatKm(best.km)}）`
    })
  return { name: spot.name, address: spot.address ?? null, lat, lon, geoSource: geo.source, radius: usedRadius, candidates: byCat, nearby }
}

async function main() {
  const args = process.argv.slice(2)
  const opt = { top: 3, maxRadius: 30000, json: false }
  let spots = []
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--file") spots = JSON.parse(await readFile(args[++i], "utf8"))
    else if (args[i] === "--name") opt.name = args[++i]
    else if (args[i] === "--address") opt.address = args[++i]
    else if (args[i] === "--top") opt.top = Number(args[++i])
    else if (args[i] === "--radius") opt.maxRadius = Number(args[++i])
    else if (args[i] === "--json") opt.json = true
    else throw new Error(`不明な引数: ${args[i]}`)
  }
  if (!spots.length && opt.address) spots = [{ name: opt.name ?? opt.address, address: opt.address }]
  if (!spots.length) {
    console.error("使い方: node scripts/nearby.mjs --name <施設名> --address <住所> / --file spots.json")
    process.exit(2)
  }
  const results = []
  for (const spot of spots) {
    try {
      results.push(await findNearby(spot, opt))
    } catch (e) {
      console.error(`失敗: ${spot.name}: ${e.message}`)
      results.push({ name: spot.name, address: spot.address ?? null, error: e.message, candidates: {}, nearby: [] })
    }
    await sleep(2000) // Overpassへの配慮
  }
  if (opt.json) {
    console.log(JSON.stringify(results, null, 2))
    return
  }
  for (const r of results) {
    if (r.error) {
      console.log(`\n## ${r.name}: エラー ${r.error}`)
      continue
    }
    console.log(`\n## ${r.name}（${r.lat.toFixed(5)}, ${r.lon.toFixed(5)} / 半径${r.radius / 1000}km）`)
    for (const cat of CATEGORIES) {
      const list = r.candidates[cat.key]
      console.log(
        `  ${cat.label}: ` +
          (list.length
            ? list.map((c) => `${c.name}（${formatKm(c.km)}）`).join(" / ")
            : "候補なし"),
      )
    }
    console.log(`  nearby={[${r.nearby.map((s) => `"${s}"`).join(", ")}]}`)
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => {
    console.error(e.message)
    process.exit(1)
  })
}
