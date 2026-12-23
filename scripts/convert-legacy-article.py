#!/usr/bin/env python3
"""旧形式（content/*.html + posts.json）を Content Collections の MDX へ機械変換する一回限りの移行スクリプト。

手書き転記を避けるため、カードの全要素をHTMLから抽出して SpotCard の props に落とす。
想定外の構造（未知のタグ・リンク等）があれば例外で止まる。変換後は
scripts/check-output.mjs で移行前後のビルド出力を比較すること。
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
# 旧 article.mjs の IMG_SIZE（実ファイルで確認済みの960pxサムネイル寸法）。
# 移行後は各カードの image.width/height としてデータ側に持つ。
LEGACY_IMG_SIZE = {
    "Ashino_Park.jpg": (960, 639),
    "Takanosaki_Lighthouse.jpg": (960, 720),
    "960px-桜井": (960, 720),
}
TAIL_ROWS = ["住所", "最寄りIC", "周辺", "料金確認日", "高速料金"]


def js(value) -> str:
    return json.dumps(value, ensure_ascii=False)


def convert(slug: str) -> str:
    posts = json.loads((ROOT / "posts.json").read_text())
    post = next(p for p in posts if p["slug"] == slug)
    html = (ROOT / post["file"]).read_text()

    h1 = re.search(r"<h1>([^<]+)</h1>", html).group(1)
    assert h1 == post["title"], (h1, post["title"])
    leads = re.findall(r'<p class="lead">([^<]+)</p>', html)
    assert len(leads) == 2, leads
    assert "<!--toc-->" in html

    # まとめ段落（最後の lead、リンク含む）を先に切り離す
    summary_start = html.rfind('<p class="lead">')
    summary = re.fullmatch(r'<p class="lead">(.+)</p>\s*', html[summary_start:], re.S)
    assert summary and "<a " in summary.group(1)
    html = html[:summary_start] + "\x00SUMMARY\x00"
    # セクション（h2）とカード・まとめを順に走査
    token_re = re.compile(
        r"<h2>([^<]+)</h2>|<article class=\"card[^\"]*\">.*?</article>|\x00(SUMMARY)\x00",
        re.S,
    )
    body_parts = []
    first_image = None
    spot_count = 0
    for m in token_re.finditer(html):
        if m.group(1):
            body_parts.append(f"\n## {m.group(1)}\n")
            continue
        if m.group(2):
            body_parts.append(f'\n<p class="lead">{summary.group(1)}</p>\n')
            continue
        card = m.group(0)
        spot_count += 1
        props = {}
        img = re.search(r'<div class="ph"><img src="([^"]+)" alt="([^"]+)" loading="lazy"></div>', card)
        if img:
            src, alt = img.groups()
            import urllib.parse

            decoded = urllib.parse.unquote(src)
            key = next(k for k in LEGACY_IMG_SIZE if k in decoded)
            w, h = LEGACY_IMG_SIZE[key]
            props["image"] = {"src": src, "alt": alt, "width": w, "height": h}
            first_image = first_image or src
        badges = re.findall(r'<span class="(b[^"]*)">([^<]+)</span>', card)
        props["badges"] = [
            {"label": label, **({"accent": True} if cls == "b free" else {})}
            for cls, label in badges
        ]
        heading = re.search(
            r'<h3><a href="([^"]+)" target="_blank" rel="noopener">(\d+)\. ([^<]+)</a></h3>', card
        )
        official_url, index, name = heading.group(1), int(heading.group(2)), heading.group(3)
        assert index == spot_count, (index, spot_count)
        props["index"] = index
        props["name"] = name
        props["officialUrl"] = official_url
        props["place"] = re.search(r'<p class="place">([^<]+)</p>', card).group(1)

        rows = re.findall(r"<dt>([^<]+)</dt><dd>(.*?)</dd>", card, re.S)
        assert [dt for dt, _ in rows][-5:] == TAIL_ROWS, rows
        plain_rows = []
        for dt, dd in rows[:-5]:
            assert "<" not in dd, (dt, dd)
            plain_rows.append([dt, dd])
        props["rows"] = plain_rows
        tail = dict(rows[-5:])
        addr = re.search(r'<a href="([^"]+)" target="_blank" rel="noopener">([^<]+)</a>', tail["住所"])
        props["address"] = addr.group(2)
        # マップリンクはコンポーネントが name + address から生成する。旧hrefと一致するか検証
        import urllib.parse

        generated = "https://www.google.com/maps/search/?api=1&query=" + urllib.parse.quote(
            f"{name} {props['address']}", safe=""
        )
        assert generated == addr.group(1), (generated, addr.group(1))
        assert "<" not in tail["最寄りIC"]
        props["nearestIc"] = tail["最寄りIC"]
        props["nearby"] = re.findall(r"<li>([^<]+)</li>", tail["周辺"])
        assert len(props["nearby"]) == 3, props["nearby"]
        assert "<" not in tail["料金確認日"]
        props["checked"] = tail["料金確認日"]
        assert tail["高速料金"] == '行き帰りの金額は<a href="/">ここから計算できます</a>', tail["高速料金"]
        credit = re.search(r'<p class="credit">([^<]+)</p>', card)
        if credit:
            props["credit"] = credit.group(1)
        bottom = re.search(
            r'<a href="([^"]+)" target="_blank" rel="noopener">公式ページで確認する</a>', card
        )
        assert bottom and bottom.group(1) == official_url
        # 未知の要素が残っていないか: カード内のリンクは見出し・マップ・高速料金・公式の4種のみ
        assert len(re.findall(r"<a ", card)) == 4, re.findall(r"<a [^>]+>", card)

        prop_lines = "\n".join(f"  {k}={{{js(v)}}}" for k, v in props.items())
        body_parts.append(f"\n<SpotCard\n{prop_lines}\n/>\n")

    assert spot_count == 19, spot_count
    frontmatter = "\n".join(
        [
            "---",
            f"title: {js(post['title'])}",
            f"description: {js(post['description'])}",
            f"date: {post['date']}",
            f"image: {js(first_image)}",
            "lead:",
            *[f"  - {js(lead)}" for lead in leads],
            "---",
        ]
    )
    return (
        frontmatter
        + '\nimport SpotCard from "../../components/SpotCard.astro"\n'
        + "".join(body_parts)
    )


if __name__ == "__main__":
    slug = sys.argv[1] if len(sys.argv) > 1 else "free-campsites-20"
    out = ROOT / "src/content/blog" / f"{slug}.mdx"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(convert(slug))
    print(f"wrote {out} ({out.stat().st_size} bytes)")
