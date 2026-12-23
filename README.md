# kosoku-ryokin-blog

kosoku-ryokin.com/blog/ 配下のブログ（Astro）。本体（routesearch-web）とは別リポジトリ・別Cloudflare Worker（kosoku-ryokin-blog）で、Worker Route `kosoku-ryokin.com/blog/*` が本体のカスタムドメインより優先されるため、ドメインはそのままでブログだけ独立してビルド・デプロイできる。記事追加時に本体のビルドは走らない。

2026-12-23に自前スクリプト（build.mjs）からAstroへ移行。URL構造・SEO（canonical / og / JSON-LD / sitemap）・デザイン・表記は移行前と同一で、出力HTMLの差分はdoctypeの大文字化と空行のみ。

## 構成

- `src/layouts/Layout.astro` — 共通レイアウト（headのメタ・JSON-LD・ヘッダー・フッター）。CSSは `src/styles/global.css` をインラインで出す（ブログWorkerは `/blog/*` だけを受け持つため、外部資産は置けない）
- `src/pages/blog/index.astro` — 記事一覧 `/blog/`
- `src/pages/blog/[slug].astro` — 各記事 `/blog/<slug>/`
- `src/pages/blog/sitemap.xml.ts` — `/blog/sitemap.xml`
- `src/pages/404.astro` — 404ページ
- `src/lib/article.mjs` — 記事本文の後処理（見出しid・目次・公式リンク・画像寸法）

## 記事の追加

1. `content/<slug>.html` に本文（h1から）を書く
2. `posts.json` に slug / title / description / date / file を追加
3. `npm run build` で `dist/blog/` に生成される

## デプロイ

Cloudflareのトークンは現在 routesearch-web のSecretsにしか無いため、当面は routesearch-web の workflow `deploy-blog.yml`（workflow_dispatch）からこのリポジトリをチェックアウトしてデプロイする。本体のビルドは走らない。

このリポジトリに `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID` を登録すれば、`.github/workflows/deploy.yml` のpushトリガーで完結する。
