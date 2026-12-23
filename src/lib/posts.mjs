// 記事一覧は従来どおりリポジトリ直下の posts.json が正。
// 本文は content/<slug>.html（h1から）。移行で記事の置き場所は変えていない。
import { readFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..")

export async function loadPosts() {
  return JSON.parse(await readFile(path.join(root, "posts.json"), "utf8"))
}

export async function loadArticleHtml(post) {
  return readFile(path.join(root, post.file), "utf8")
}
