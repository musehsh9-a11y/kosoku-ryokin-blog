// MDXの見出しに安定したidを付け、SpotCard の見出しを props から生成する remark プラグイン。
//
// - h2（地域・まとめ等）: sec-1, sec-2, ... を順に付与
// - SpotCard: index / name / officialUrl から
//   <h3 id="spot-<index>"><a href="<officialUrl>" target="_blank" rel="noopener"><index>. <name></a></h3>
//   をカードの先頭（slot位置）に差し込む。記事側は見出しを書かずデータだけ書く。
// 差し込んだ見出しは Astro の headings 情報にも入るため、目次は headings から生成できる。
// 旧実装の正規表現後処理（article.mjs）の置き換え。

function attrValue(attr) {
  if (typeof attr.value === "string") return attr.value
  const expr = attr.value?.value ?? ""
  try {
    return JSON.parse(expr)
  } catch {
    return expr
  }
}

export function remarkSpotHeading() {
  return (tree) => {
    let sec = 0
    const visit = (node) => {
      if (node.type === "heading" && node.depth === 2) {
        sec += 1
        node.data = {
          ...(node.data ?? {}),
          hProperties: { ...(node.data?.hProperties ?? {}), id: `sec-${sec}` },
        }
      }
      if (node.type === "mdxJsxFlowElement" && node.name === "SpotCard") {
        const attr = Object.fromEntries(
          node.attributes.filter((a) => a.type === "mdxJsxAttribute").map((a) => [a.name, attrValue(a)]),
        )
        const { index, name, officialUrl } = attr
        if (index == null || !name || !officialUrl) {
          throw new Error(`SpotCard には index / name / officialUrl が必須です: ${JSON.stringify(attr)}`)
        }
        node.children = [
          {
            type: "heading",
            depth: 3,
            data: { hProperties: { id: `spot-${index}` } },
            children: [
              {
                type: "link",
                url: officialUrl,
                data: { hProperties: { target: "_blank", rel: "noopener" } },
                children: [{ type: "text", value: `${index}. ${name}` }],
              },
            ],
          },
          ...(node.children ?? []),
        ]
      }
      for (const child of node.children ?? []) visit(child)
    }
    visit(tree)
  }
}
