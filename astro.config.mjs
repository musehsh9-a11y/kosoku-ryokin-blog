// kosoku-ryokin.com/blog/ 配下だけを受け持つ静的ブログ（Astro）。
// 本体（routesearch-web）とは別リポジトリ・別Workerで、記事追加時に
// 本体のビルドを走らせないための構成。出力は dist/blog/... に置き、
// URLパスとファイルパスを一致させる（移行前の自前 build.mjs と同じ配置）。
import { defineConfig } from "astro/config"
import mdx from "@astrojs/mdx"
import { remarkSpotHeading } from "./src/lib/remark-spot-heading.mjs"

export default defineConfig({
  integrations: [mdx()],
  markdown: { remarkPlugins: [remarkSpotHeading] },
  site: "https://kosoku-ryokin.com",
  outDir: "./dist",
  trailingSlash: "always",
  // 移行前と同じHTMLを出すため圧縮しない
  compressHTML: false,
  build: {
    format: "directory",
    // CSS/JSはインラインのまま。外部資産を出す場合は /blog/ 配下に置くこと
    // （ブログWorkerは /blog/* だけを受け持つ）
    assets: "blog/_astro",
  },
})
