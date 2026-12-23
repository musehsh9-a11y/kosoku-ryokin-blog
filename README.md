# kosoku-ryokin-blog

kosoku-ryokin.com/blog/ 配下のブログ。本体（routesearch-web）とは別リポジトリ・別Cloudflare Worker（kosoku-ryokin-blog）で、Worker Route `kosoku-ryokin.com/blog/*` が本体のカスタムドメインより優先されるため、ドメインはそのままでブログだけ独立してビルド・デプロイできる。記事追加時に本体のビルドは走らない。

## 記事の追加

1. `content/<slug>.html` に本文（h1から）を書く
2. `posts.json` に slug / title / description / date / file を追加
3. `node build.mjs` で `dist/blog/` に生成される

## デプロイ

Cloudflareのトークンは現在 routesearch-web のSecretsにしか無いため、当面は routesearch-web の workflow `deploy-blog.yml`（workflow_dispatch）からこのリポジトリをチェックアウトしてデプロイする。本体のビルドは走らない。

このリポジトリに `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID` を登録すれば、`.github/workflows/deploy.yml` のpushトリガーで完結する。
