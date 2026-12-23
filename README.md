# kosoku-ryokin-blog

kosoku-ryokin.com/blog/ 配下のブログ（Astro）。本体（routesearch-web）とは別リポジトリ・別Cloudflare Worker（kosoku-ryokin-blog）で、Worker Route `kosoku-ryokin.com/blog/*` が本体のカスタムドメインより優先されるため、ドメインはそのままでブログだけ独立してビルド・デプロイできる。記事追加時に本体のビルドは走らない。

2026-12-23に自前スクリプト（build.mjs）からAstroへ移行し、同日に記事基盤をContent Collections（MDX）＋カードコンポーネント化。移行前後のビルド出力は `scripts/check-output.mjs` で機械比較し、目次・見出しid・全リンク・メタ情報・本文テキストの一致を確認済み（生HTMLの差は改行位置と実体参照のみ）。

## 構成

- `src/content/blog/<slug>.mdx` — 記事。frontmatter（title / description / date / image / lead）＋本文。スキーマは `src/content.config.ts`
- `src/components/SpotCard.astro` — キャンプ場カード。施設データをpropsで渡すと、見出し（公式リンク）・住所のGoogleマップ検索リンク・下の公式リンク文言を自動生成する
- `src/components/Toc.astro` — 目次。Astroのheadings情報から生成
- `src/lib/remark-spot-heading.mjs` — 見出しid付与（h2は `sec-N`、SpotCardは `spot-<index>`）とSpotCard見出しの生成
- `src/layouts/Layout.astro` — 共通レイアウト（headのメタ・JSON-LD・ヘッダー・フッター）。CSSは `src/styles/global.css` をインラインで出す（ブログWorkerは `/blog/*` だけを受け持つため、外部資産は置けない）
- `src/pages/blog/index.astro` — 記事一覧 `/blog/`
- `src/pages/blog/[slug].astro` — 各記事 `/blog/<slug>/`（h1・公開日・lead・目次はfrontmatterとheadingsから組み立てる）
- `src/pages/blog/sitemap.xml.ts` — `/blog/sitemap.xml`
- `src/pages/404.astro` — 404ページ
- `scripts/check-output.mjs` — ビルド出力の機械比較（移行・記事追加の前後で意図しない差分がないか検査）
- `scripts/nearby.mjs` — 周辺施設（温泉／スーパー／ガソリンスタンド＋直線距離）の候補生成。施設名でOSM（Nominatim）を検索して座標を取り、Overpass APIで最寄り候補を出す。OSMは登録漏れ・閉店情報の古さがあるため、記事に載せる前に施設の実在を公式サイト等で確認する。データは© OpenStreetMap contributors（ODbL）
- `scripts/convert-legacy-article.py` — 旧形式（素HTML＋posts.json）からMDXへの一回限りの変換スクリプト（旧ファイルはgit履歴にのみ残る）

## 記事の追加

1. `src/content/blog/<slug>.mdx` を作る。frontmatterに title / description / date（任意で updated / image / lead）
2. 本文はMarkdown。地域などの区切りは `## 見出し`（目次に自動で入る）
3. キャンプ場カードは `import SpotCard from "../../components/SpotCard.astro"` して、施設データをpropsで渡す。見出し・目次・マップリンク・公式リンクは自動生成されるので書かない
   - 必須props: index（通し番号）/ name / officialUrl / place / badges / rows（期間・予約・料金内訳など可変行）/ address / nearestIc / nearby / checked
   - nearby（温泉／スーパー／ガソリンスタンド＋直線距離）は `node scripts/nearby.mjs --name "<施設名>" --address "<住所>"` で候補を出し、実在を確認してから書く。近くにスーパーがない場合のみコンビニ代替＋その旨の注記
   - 任意props: image（src / alt / width / height。寸法は実ファイルで確認して書く）/ credit
4. `npm run build` で `dist/blog/` に生成される。一覧・sitemap・目次・JSON-LDは自動で追随する
5. 既存記事に影響がないか確認したい場合は、変更前の `dist/` を退避してから `node scripts/check-output.mjs <旧dist> dist` を実行する

## デプロイ

`main` へpushすると `.github/workflows/deploy.yml` が自動でビルド・デプロイする（Secrets: `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID`、2026-12-23にroutesearch-webから暗号化移行）。本体のビルドは走らない。

## 写真の自動収集

記事カードの実物写真候補は `scripts/photos.mjs` で Wikimedia Commons から集める（AI生成画像は使わない）。

- `node scripts/photos.mjs --mdx src/content/blog/<slug>.mdx` — 記事内の全カード分をまとめて候補提示
- `node scripts/photos.mjs --name "道の駅かさま" --address "茨城県笠間市手越22-1"` — 1件だけ
- 採用ライセンスは CC0 / Public domain / CC BY / CC BY-SA のみ（NC・ND・不明は除外）
- 候補は自動採用せず、ファイルページで施設そのものか目視確認してから、出力の image / credit props を貼る
- 検証結果は `scripts/photos-validation-20261223.md`
