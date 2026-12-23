// 記事コレクション。記事は src/content/blog/<slug>.mdx に置く。
// frontmatter: title / description / date（必須）、updated / image / lead（任意）
// lead は h1・公開日の直後、目次の前に出す導入文（段落の配列）。
import { defineCollection, z } from "astro:content"
import { glob } from "astro/loaders"

const blog = defineCollection({
  loader: glob({ pattern: "**/*.mdx", base: "./src/content/blog" }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    date: z.coerce.date(),
    updated: z.coerce.date().optional(),
    image: z.string().optional(),
    lead: z.array(z.string()).default([]),
  }),
})

export const collections = { blog }
