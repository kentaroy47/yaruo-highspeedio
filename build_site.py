#!/usr/bin/env python3
"""
Multi-Page Static Book Builder for 'やる夫で学ぶ高速メモリ I/O【全10章】'
Generates from ddr_memory_io_textbook.md:
  - index.html        : Cover, Cast, Mermaid Evolution Roadmap, & 10-Chapter Card Grid
  - ch01.html..ch10.html : Dedicated page per chapter with Prev/Next navigation
  - appendix.html     : Full Generation Comparison Table + Q1-Q10 Drill + References
  - all.html          : Complete Single-Page Edition (for Ctrl+F search & printing)

Features:
  - Build-Time KaTeX SSR (Node.js + katex.min.js, throwOnError: true -> ZERO raw $ leaks!)
  - Multi-character Yaruo-thread dialogue cards (やる夫 / やらない夫 / 長門有希 / できる夫 / 涼宮ハルヒ)
  - Lightbox zooming with already KaTeX-rendered figcaption HTML
  - Responsive sticky sidebar TOC, reading progress bar, Dark/Light theme toggle
"""
import os, re, html, json, subprocess

SITE_DIR = os.path.dirname(os.path.abspath(__file__))
MD_PATH  = os.path.join(SITE_DIR, "ddr_memory_io_textbook.md")
KATEX_JS = os.environ.get("KATEX_JS", "katex")

DEMO_SPECS = {
    "refl_odt_eye": {
        "title": "伝送線路の反射・ODT 整合 ＆ 1 UI アイパターン生成",
        "hint": "（　´_ゝ`）まずは終端抵抗を「OFF (∞Ω)」から「50 Ω 整合」へ切り替えて、反射波とアイの変化を見比べてみろ。",
    },
    "write_leveling": {
        "title": "Fly-by 配線 ＆ Write Leveling（メタスタビリティと +1 tCK の罠）",
        "hint": "（　´_ゝ`）DRAM 0 と DRAM 7 を切り替えて「自動スイープ」を回してみろ。最後に「+1 tCK ズラす」も押してみろ。",
    },
    "pod12_dbi": {
        "title": "SSTL-15 vs POD12 ＋ DBI ビット切替・直流電流メータ",
        "hint": "（　´_ゝ`）「全0 (0x00)」を押して POD12 単体の弱点を見てから、DBI を ON にして電流の激減を確かめろ。",
    },
    "tx_rx_eq": {
        "title": "TX 1-Tap FFE ＋ RX CTLE イコライザ連動シミュレータ",
        "hint": "（　´_ゝ`）「11101000」で TX FFE と RX CTLE を順に ON にして、潰れた 0 ビットがどう蘇るか見てみろ。",
    },
    "strongarm_stepper": {
        "title": "StrongARM 動的ラッチ 4 段階コマ送り ＆ キックバック体験",
        "hint": "（　´_ゝ`）「次へ ▶」で 1 段階ずつ進めてみろ。②の赤矢印キックバックと、④の電流ゼロ決着がポイントだ。",
    },
    "pi_mixer": {
        "title": "64-Step CML Phase Interpolator 回転＆ゼロ・グリッチ体験",
        "hint": "（　´_ゝ`）「360° 連続回転」か「15→16 象限切替」を押して、休止側だけ裏で切り替わる仕組みと RC 整形の効果を見ろ。",
    },
    "dqs_gate": {
        "title": "DQS Gate「普通の AND」vs「負レベル透過ラッチ」グリッチ事故再現",
        "hint": "（　´_ゝ`）「普通の AND」のままゲート開放タイミングを少しズラしてみろ。たった 1 発のヒゲで下の 8 bit が全滅するぞ。",
    },
    "bathtub_dj_rj": {
        "title": "アイパターン ⇔ バスタブカーブ（DJ vs RJ と 10⁻¹⁶ の罠）",
        "hint": "（　´_ゝ`）「RJ の罠」ボタンを押してみろ。上の 1,000 ビットアイは開いて見えるのに、下の 10⁻¹⁶ は完全に閉じるぞ。",
    },
}

_MATH_QUEUE = []

def queue_math(expr, display_mode=False):
    idx = len(_MATH_QUEUE)
    _MATH_QUEUE.append({"expr": expr, "display": display_mode})
    return f"\x01KATEX_{idx}\x01"

def batch_render_katex(html_map):
    if not _MATH_QUEUE:
        return html_map
    node_code = r"""
const fs = require('fs');
const katex = require(process.argv[1]);
const items = JSON.parse(fs.readFileSync(0, 'utf8'));
const rendered = items.map((it, i) => {
  try {
    return katex.renderToString(it.expr, {
      displayMode: !!it.display,
      throwOnError: true,
      strict: 'ignore',
      output: 'htmlAndMathml'
    });
  } catch (e) {
    console.error(`KaTeX ERROR at #${i} (display=${it.display}): ${e.message} | expr=${it.expr}`);
    process.exit(1);
  }
});
process.stdout.write(JSON.stringify(rendered));
"""
    proc = subprocess.run(
        ["node", "-e", node_code, KATEX_JS],
        input=json.dumps(_MATH_QUEUE).encode("utf-8"),
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        check=False,
    )
    if proc.returncode != 0:
        raise RuntimeError(f"KaTeX SSR failed:\n{proc.stderr.decode('utf-8', errors='replace')}")
    rendered_list = json.loads(proc.stdout.decode("utf-8"))

    # Replace placeholders across all pages cleanly using a single regex pass per page
    def repl(m):
        idx = int(m.group(1))
        khtml = rendered_list[idx]
        if _MATH_QUEUE[idx]["display"]:
            return f'<div class="math-display">{khtml}</div>'
        return f'<span class="math-inline">{khtml}</span>'

    pat = re.compile(r'\x01KATEX_(\d+)\x01')
    return {k: pat.sub(repl, v) for k, v in html_map.items()}

def format_inline(text):
    tokens = []
    def stash(s):
        idx = len(tokens)
        tokens.append(s)
        return f"\x00TOK{idx}\x00"

    text = re.sub(r'``\s*(.+?)\s*``', lambda m: stash(f"<code>{html.escape(m.group(1))}</code>"), text)
    text = re.sub(r'`([^`\n]+)`', lambda m: stash(f"<code>{html.escape(m.group(1))}</code>"), text)
    text = re.sub(r'(?<!\\)(?<!\$)\$(?!\$)([^$\n]+?)(?<!\\)\$(?!\$)',
                  lambda m: stash(queue_math(m.group(1), display_mode=False)), text)

    def repl_link(m):
        lbl = format_inline_simple(m.group(1))
        url = html.escape(m.group(2), quote=True)
        target = ' target="_blank" rel="noopener noreferrer"' if url.startswith("http") else ""
        return stash(f'<a href="{url}"{target}>{lbl}</a>')
    text = re.sub(r'\[([^\]]+)\]\(([^)]+)\)', repl_link, text)

    text = text.replace("<br>", "\x00BR\x00")
    text = html.escape(text)
    text = text.replace("\x00BR\x00", "<br>")

    text = re.sub(r'\*\*((?:(?!\*\*).)+?)\*\*', r'<strong>\1</strong>', text)
    text = re.sub(r'(?<!\*)\*([^*\n]+)\*(?!\*)', r'<em>\1</em>', text)

    for i, val in enumerate(tokens):
        text = text.replace(f"\x00TOK{i}\x00", val)
    return text

def format_inline_simple(text):
    text = html.escape(text)
    text = re.sub(r'`([^`]+)`', lambda m: f"<code>{m.group(1)}</code>", text)
    text = re.sub(r'\*\*((?:(?!\*\*).)+?)\*\*', r'<strong>\1</strong>', text)
    text = re.sub(r'(?<!\*)\*([^*]+)\*(?!\*)', r'<em>\1</em>', text)
    return text

def parse_markdown(md, include_chap_toc=False):
    lines = md.splitlines()
    out = []
    toc = []
    sub_toc = []
    tip_toc = []
    demo_toc = []
    i = 0
    n = len(lines)
    sec_counter = 0
    sub_counter = 0
    tip_counter = 0
    toc_insert_idx = None

    def is_table_sep(line):
        return bool(re.match(r'^\s*\|?[\s:\-]+\|[\s:\-|]+\|?\s*$', line))

    def parse_table_row(line):
        s = line.strip()
        if s.startswith("|"): s = s[1:]
        if s.endswith("|"): s = s[:-1]
        return [c.strip() for c in s.split("|")]

    used_demos = []

    while i < n:
        line = lines[i]
        stripped = line.strip()

        if not stripped:
            i += 1
            continue

        m_demo = re.match(r'^<!--\s*DEMO:([a-z0-9_]+)(?:\s+(open|closed))?\s*-->$', stripped)
        if m_demo:
            demo_id = m_demo.group(1)
            is_open = (m_demo.group(2) != "closed")
            open_attr = " open" if is_open else ""
            cta_text = "閉じる ▲" if is_open else "開いて触る ▼"
            assert demo_id in DEMO_SPECS, f"Unknown demo directive: {demo_id}"
            spec = DEMO_SPECS[demo_id]
            used_demos.append(demo_id)
            demo_toc.append((f"demo-{demo_id}", spec["title"]))
            out.append(
                f'<details id="demo-{demo_id}" class="demo-card" data-demo="{demo_id}"{open_attr}>'
                f'<summary>'
                f'<span class="demo-badge">🧪 動かして体感</span>'
                f'<span class="demo-title">{html.escape(spec["title"])}</span>'
                f'<span class="demo-cta">{cta_text}</span>'
                f'</summary>'
                f'<div class="demo-body">'
                f'<p class="demo-hint">{format_inline(spec["hint"])}</p>'
                f'<div class="demo-mount"></div>'
                f'</div>'
                f'</details>'
            )
            i += 1
            continue

        if re.match(r'^---+$', stripped):
            out.append('<hr class="section-divider">')
            i += 1
            continue

        m_fence = re.match(r'^```(\w*)\s*$', stripped)
        if m_fence:
            lang = m_fence.group(1).lower()
            buf = []
            i += 1
            while i < n and not lines[i].strip().startswith("```"):
                buf.append(lines[i])
                i += 1
            i += 1
            code_body = "\n".join(buf)
            if lang == "mermaid":
                out.append(f'<div class="mermaid-card"><div class="mermaid">\n{html.escape(code_body)}\n</div></div>')
            else:
                out.append(f'<pre class="diagram-pre"><code class="lang-{lang or "text"}">{html.escape(code_body)}</code></pre>')
            continue

        if stripped.startswith("$$"):
            if stripped.endswith("$$") and len(stripped) > 4:
                math_body = stripped[2:-2].strip()
                i += 1
            else:
                buf = [stripped[2:]]
                i += 1
                while i < n and not lines[i].strip().endswith("$$"):
                    buf.append(lines[i])
                    i += 1
                if i < n:
                    buf.append(lines[i].strip()[:-2])
                    i += 1
                math_body = "\n".join(buf).strip()
            out.append(queue_math(math_body, display_mode=True))
            continue

        if stripped.startswith("<details>"):
            i += 1
            summary_html = "解答・解説を表示"
            inner_lines = []
            while i < n and not lines[i].strip().startswith("</details>"):
                ls = lines[i].strip()
                m_sum = re.match(r'^<summary>(.*)</summary>$', ls)
                if m_sum:
                    summary_html = m_sum.group(1)
                else:
                    inner_lines.append(lines[i])
                i += 1
            i += 1
            inner_html, _, inner_demos = parse_markdown("\n".join(inner_lines))
            used_demos.extend(inner_demos)
            out.append(f'<details class="drill-details"><summary>{summary_html}</summary><div class="drill-body">{inner_html}</div></details>')
            continue

        if stripped.startswith(">"):
            q_lines = []
            while i < n and lines[i].strip().startswith(">"):
                q_lines.append(re.sub(r'^>\s?', '', lines[i].strip()))
                i += 1
            alert_type = "note"
            if q_lines and re.match(r'^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]', q_lines[0]):
                alert_type = re.match(r'^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]', q_lines[0]).group(1).lower()
                q_lines = q_lines[1:]
            inner_html, _, inner_demos = parse_markdown("\n".join(q_lines))
            used_demos.extend(inner_demos)
            label_map = {"note": "NOTE", "tip": "HISTORY / 小話", "important": "IMPORTANT", "warning": "WARNING", "caution": "CAUTION"}
            extra_id = ""
            if alert_type == "tip":
                tip_counter += 1
                tid = f"history-{tip_counter}"
                extra_id = f' id="{tid}"'
                first_t = q_lines[0] if q_lines else "歴史小話"
                m_bt = re.search(r'\*\*([^*]+)\*\*', first_t)
                tip_lbl = m_bt.group(1).strip() if m_bt else "歴史小話"
                tip_toc.append((tid, tip_lbl))
            out.append(f'<div{extra_id} class="callout callout-{alert_type}"><div class="callout-badge">{label_map[alert_type]}</div>{inner_html}</div>')
            continue

        m_h = re.match(r'^(#{1,3})\s+(.*)$', stripped)
        if m_h:
            lvl = len(m_h.group(1))
            raw_title = m_h.group(2).strip()
            if lvl == 1:
                out.append(f'<h1 class="doc-title">{format_inline(raw_title)}</h1>')
            elif lvl == 2:
                if raw_title.startswith("──"):
                    out.append(f'<p class="doc-subtitle">{format_inline(raw_title)}</p>')
                else:
                    sec_counter += 1
                    sid = f"sec-{sec_counter}"
                    clean_toc = re.sub(r'[`*]', '', raw_title)
                    toc.append((sid, clean_toc))
                    out.append(f'<h2 id="{sid}" class="chapter-h2">{format_inline(raw_title)}</h2>')
                    if include_chap_toc and toc_insert_idx is None:
                        toc_insert_idx = len(out)
            else:
                if raw_title.startswith("──"):
                    out.append(f'<p class="chapter-tagline">{format_inline(raw_title)}</p>')
                    if include_chap_toc and toc_insert_idx == len(out) - 1:
                        toc_insert_idx = len(out)
                else:
                    sub_counter += 1
                    sub_id = f"sub-{sub_counter}"
                    sub_toc.append((sub_id, raw_title))
                    out.append(f'<h3 id="{sub_id}" class="chapter-h3">{format_inline(raw_title)}</h3>')
            i += 1
            continue

        m_img = re.match(r'^!\[([^\]]*)\]\(([^)]+)\)\s*$', stripped)
        if m_img:
            alt = html.escape(m_img.group(1), quote=True)
            src = html.escape(m_img.group(2), quote=True)
            cap = ""
            if i + 1 < n and lines[i+1].strip().startswith("*") and lines[i+1].strip().endswith("*"):
                cap = lines[i+1].strip()[1:-1]
                i += 2
            else:
                i += 1
            out.append(
                f'<figure class="fig-card">'
                f'<div class="fig-img-wrap" data-zoom-src="{src}">'
                f'<img src="{src}" alt="{alt}" loading="lazy">'
                f'<span class="zoom-hint">クリックで拡大</span>'
                f'</div>'
                f'<figcaption>{format_inline(cap) if cap else alt}</figcaption>'
                f'</figure>'
            )
            continue

        if "|" in stripped and i + 1 < n and is_table_sep(lines[i+1]):
            headers = parse_table_row(lines[i])
            aligns_raw = parse_table_row(lines[i+1])
            aligns = []
            for a in aligns_raw:
                a = a.strip()
                if a.startswith(":") and a.endswith(":"): aligns.append("center")
                elif a.endswith(":"): aligns.append("right")
                else: aligns.append("left")
            i += 2
            rows = []
            while i < n and "|" in lines[i] and lines[i].strip():
                rows.append(parse_table_row(lines[i]))
                i += 1
            th_html = "".join(f'<th style="text-align:{aligns[k] if k < len(aligns) else "left"}">{format_inline(h)}</th>' for k, h in enumerate(headers))
            tr_html = []
            for r in rows:
                tds = "".join(f'<td style="text-align:{aligns[k] if k < len(aligns) else "left"}">{format_inline(c)}</td>' for k, c in enumerate(r))
                tr_html.append(f"<tr>{tds}</tr>")
            out.append(f'<div class="table-wrap"><table><thead><tr>{th_html}</tr></thead><tbody>{"".join(tr_html)}</tbody></table></div>')
            continue

        # Speaker Dialogue Block (pure text + classic kaomoji badge, zero image icons)
        SPEAKER_RE = r'^`(.+)`\s*(やる夫|やらない夫|長門有希|長門|できる夫|涼宮ハルヒ|ハルヒ)\s*$'
        m_spk = re.match(SPEAKER_RE, stripped)
        if m_spk:
            kaomoji = m_spk.group(1)
            speaker = m_spk.group(2)
            spk_map = {
                "やる夫": ("yaruo", "やる夫"),
                "やらない夫": ("yaranaio", "やらない夫"),
                "長門": ("nagato", "長門有希"),
                "長門有希": ("nagato", "長門有希"),
                "できる夫": ("dekiruo", "できる夫"),
                "ハルヒ": ("haruhi", "涼宮ハルヒ"),
                "涼宮ハルヒ": ("haruhi", "涼宮ハルヒ"),
            }
            role, badge = spk_map[speaker]
            i += 1
            body_lines = []
            while i < n and lines[i].strip() and not re.match(r'^(#{1,3}\s|```|!\[|\$\$|>|---|\||<!--\s*DEMO:|`.+`\s*(やる夫|やらない夫|長門有希|長門|できる夫|涼宮ハルヒ|ハルヒ)\s*$|[-*]\s|\d+\.\s)', lines[i].strip()):
                body_lines.append(lines[i].strip())
                i += 1
            body_html = "<br>".join(format_inline(bl) for bl in body_lines)
            out.append(
                f'<div class="dialogue dialogue-{role}">'
                f'<div class="dlg-avatar"><span class="dlg-kaomoji">{html.escape(kaomoji)}</span><span class="dlg-name">{badge}</span></div>'
                f'<div class="dlg-bubble">{body_html}</div>'
                f'</div>'
            )
            continue

        if re.match(r'^([-*]|\d+\.)\s+', stripped):
            is_ol = bool(re.match(r'^\d+\.\s+', stripped))
            tag = "ol" if is_ol else "ul"
            items = []
            while i < n:
                lcur = lines[i]
                ls = lcur.strip()
                if not ls:
                    break
                indent = len(lcur) - len(lcur.lstrip(" "))
                m_top = re.match(r'^(?:\d+\.|[-*])\s+(.*)$', ls)
                if m_top and indent < 2:
                    items.append([m_top.group(1), []])
                    i += 1
                elif m_top and indent >= 2 and items:
                    items[-1][1].append(m_top.group(1))
                    i += 1
                elif indent >= 2 and items:
                    items[-1][0] += " " + ls
                    i += 1
                else:
                    break
            li_html = []
            for main_txt, sub_list in items:
                sub_html = ""
                if sub_list:
                    sub_html = "<ul>" + "".join(f"<li>{format_inline(s)}</li>" for s in sub_list) + "</ul>"
                li_html.append(f"<li>{format_inline(main_txt)}{sub_html}</li>")
            out.append(f'<{tag} class="md-list">{"".join(li_html)}</{tag}>')
            continue

        p_lines = []
        while i < n and lines[i].strip() and not re.match(r'^(#{1,3}\s|```|!\[|\$\$|>|---|\||<!--\s*DEMO:|`.+`\s*(やる夫|やらない夫|長門有希|長門|できる夫|涼宮ハルヒ|ハルヒ)\s*$|[-*]\s|\d+\.\s|<details>)', lines[i].strip()):
            p_lines.append(lines[i].strip())
            i += 1
        out.append(f'<p class="md-p">{"<br>".join(format_inline(pl) for pl in p_lines)}</p>')

    if include_chap_toc and (sub_toc or demo_toc or tip_toc):
        items_html = []
        for sid, title_raw in sub_toc:
            items_html.append(f'<li><a href="#{sid}">{format_inline(title_raw)}</a></li>')
        extras_html = []
        for did, dtitle in demo_toc:
            extras_html.append(f'<a class="chap-toc-pill demo" href="#{did}">🧪 {html.escape(dtitle)}</a>')
        for tid, ttitle in tip_toc:
            extras_html.append(f'<a class="chap-toc-pill tip" href="#{tid}">{format_inline(ttitle)}</a>')
        extras_block = f'<div class="chap-toc-extras">{"".join(extras_html)}</div>' if extras_html else ""
        toc_card = (
            '<nav class="chap-toc" aria-label="この章の目次">'
            '<div class="chap-toc-title">📑 この章の目次（クリックで各節へジャンプ）</div>'
            f'<ul class="chap-toc-list">{"".join(items_html)}</ul>'
            f'{extras_block}'
            '</nav>'
        )
        pos = toc_insert_idx if toc_insert_idx is not None else 0
        out.insert(pos, toc_card)

    return "\n".join(out), toc, used_demos

def split_into_sections(raw_md):
    """Split markdown into logical sections by top-level H2 headers."""
    lines = raw_md.splitlines()
    preamble = []
    sections = []
    cur_title = None
    cur_lines = []
    for l in lines:
        m = re.match(r'^##\s+(?!──)(.*)$', l.strip())
        if m:
            if cur_title is not None:
                sections.append((cur_title, "\n".join(cur_lines).strip()))
            cur_title = m.group(1).strip()
            cur_lines = [l]
        else:
            if cur_title is None:
                preamble.append(l)
            else:
                cur_lines.append(l)
    if cur_title is not None:
        sections.append((cur_title, "\n".join(cur_lines).strip()))
    return "\n".join(preamble).strip(), sections

SHARED_CSS = """
    :root {
      --bg: #f8fafc;
      --surface: #ffffff;
      --surface-2: #f1f5f9;
      --text: #0f172a;
      --text-muted: #475569;
      --border: #e2e8f0;
      --accent: #2563eb;
      --accent-soft: #eff6ff;
      --yaruo-bg: #fffbeb;
      --yaruo-border: #f59e0b;
      --yaruo-badge: #b45309;
      --yaranaio-bg: #eef2ff;
      --yaranaio-border: #4f46e5;
      --yaranaio-badge: #3730a3;
      --nagato-bg: #f5f3ff;
      --nagato-border: #8b5cf6;
      --nagato-badge: #6d28d9;
      --dekiruo-bg: #ecfdf5;
      --dekiruo-border: #10b981;
      --dekiruo-badge: #047857;
      --haruhi-bg: #fff1f2;
      --haruhi-border: #f43f5e;
      --haruhi-badge: #be123c;
      --code-bg: #0f172a;
      --code-fg: #e2e8f0;
      --inline-code-bg: #e2e8f0;
      --inline-code-fg: #b91c1c;
      --shadow: 0 4px 20px rgba(15, 23, 42, 0.06);
    }
    [data-theme="dark"] {
      --bg: #0b1120;
      --surface: #111827;
      --surface-2: #1e293b;
      --text: #f1f5f9;
      --text-muted: #94a3b8;
      --border: #334155;
      --accent: #60a5fa;
      --accent-soft: #172554;
      --yaruo-bg: #292013;
      --yaruo-border: #d97706;
      --yaruo-badge: #fbbf24;
      --yaranaio-bg: #171d36;
      --yaranaio-border: #6366f1;
      --yaranaio-badge: #a5b4fc;
      --nagato-bg: #1f1735;
      --nagato-border: #8b5cf6;
      --nagato-badge: #c4b5fd;
      --dekiruo-bg: #0e241d;
      --dekiruo-border: #10b981;
      --dekiruo-badge: #6ee7b7;
      --haruhi-bg: #2b1319;
      --haruhi-border: #f43f5e;
      --haruhi-badge: #fda4af;
      --code-bg: #020617;
      --code-fg: #e2e8f0;
      --inline-code-bg: #1e293b;
      --inline-code-fg: #fca5a5;
      --shadow: 0 4px 24px rgba(0, 0, 0, 0.45);
    }
    * { box-sizing: border-box; }
    html { scroll-behavior: smooth; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic", "Noto Sans JP", sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.78;
      font-size: 15.5px;
    }
    #progress-bar {
      position: fixed; top: 0; left: 0; height: 3px; width: 0%;
      background: linear-gradient(90deg, #2563eb, #06b6d4, #10b981);
      z-index: 1000; transition: width 0.08s linear;
    }
    .topbar {
      position: sticky; top: 0; z-index: 500;
      height: 54px; padding: 0 18px;
      background: color-mix(in srgb, var(--surface) 92%, transparent);
      backdrop-filter: blur(10px);
      border-bottom: 1px solid var(--border);
      display: flex; align-items: center; justify-content: space-between; gap: 10px;
    }
    .topbar-left { display: flex; align-items: center; gap: 9px; min-width: 0; }
    .brand-link {
      display: flex; align-items: center; gap: 9px;
      text-decoration: none; color: var(--text); min-width: 0;
    }
    .brand-link:hover { text-decoration: none; opacity: 0.88; }
    .brand {
      font-weight: 800; font-size: 14.5px; color: var(--text);
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .edition-pill {
      font-size: 10.5px; font-weight: 700; padding: 2.5px 8px; border-radius: 999px;
      background: #dcfce7; color: #166534; border: 1px solid #86efac;
      white-space: nowrap;
    }
    [data-theme="dark"] .edition-pill { background: #052e16; color: #86efac; border-color: #166534; }
    .topbar-actions { display: flex; align-items: center; gap: 7px; flex-shrink: 0; }
    .btn {
      background: var(--surface-2); color: var(--text); border: 1px solid var(--border);
      border-radius: 8px; padding: 5.5px 10px; font-size: 12px; font-weight: 600;
      cursor: pointer; transition: all 0.15s; text-decoration: none; display: inline-flex; align-items: center; gap: 4px;
    }
    .btn:hover { border-color: var(--accent); color: var(--accent); text-decoration: none; }
    .btn-primary {
      background: var(--accent); color: #fff; border-color: var(--accent);
    }
    .btn-primary:hover { opacity: 0.92; color: #fff; }
    #menu-toggle { display: none; }

    .layout {
      max-width: 1380px; margin: 0 auto;
      display: grid; grid-template-columns: 280px minmax(0, 1fr); gap: 28px;
      padding: 24px 24px 80px;
    }
    .sidebar {
      position: sticky; top: 74px; max-height: calc(100vh - 94px);
      overflow-y: auto; padding: 16px 14px;
      background: var(--surface); border: 1px solid var(--border);
      border-radius: 14px; box-shadow: var(--shadow);
    }
    .sidebar-title {
      font-size: 11px; font-weight: 800; text-transform: uppercase;
      letter-spacing: 0.06em; color: var(--text-muted); margin: 0 0 8px 8px;
    }
    .sidebar-sep { border: none; border-top: 1px solid var(--border); margin: 10px 4px; }
    .toc-link {
      display: block; padding: 6px 10px; margin: 2px 0;
      border-radius: 8px; text-decoration: none;
      color: var(--text-muted); font-size: 12.6px; line-height: 1.4;
      border-left: 3px solid transparent; transition: all 0.15s;
    }
    .toc-link:hover { background: var(--surface-2); color: var(--text); text-decoration: none; }
    .toc-link.active {
      background: var(--accent-soft); color: var(--accent);
      border-left-color: var(--accent); font-weight: 700;
    }

    .content {
      background: var(--surface); border: 1px solid var(--border);
      border-radius: 16px; padding: 34px 44px 52px;
      box-shadow: var(--shadow); min-width: 0;
    }
    .breadcrumb {
      font-size: 12.5px; color: var(--text-muted); margin-bottom: 14px;
      display: flex; align-items: center; gap: 6px; flex-wrap: wrap;
    }
    .doc-title {
      font-size: 27px; line-height: 1.3; margin: 0 0 8px;
      background: linear-gradient(120deg, #1d4ed8, #0f766e);
      -webkit-background-clip: text; -webkit-text-fill-color: transparent;
    }
    [data-theme="dark"] .doc-title {
      background: linear-gradient(120deg, #60a5fa, #34d399);
      -webkit-background-clip: text; -webkit-text-fill-color: transparent;
    }
    .doc-subtitle { font-size: 15px; color: var(--text-muted); font-weight: 600; margin: 0 0 22px; }
    .chapter-h2 {
      font-size: 23px; margin: 6px 0 8px; padding-bottom: 8px;
      border-bottom: 2px solid var(--accent); scroll-margin-top: 72px;
    }
    .all-page .chapter-h2 { margin-top: 42px; }
    .chapter-tagline {
      font-size: 14px; font-weight: 700; color: var(--accent);
      margin: -2px 0 18px;
    }
    .chapter-h3 { font-size: 17.5px; margin: 28px 0 10px; color: var(--text); scroll-margin-top: 76px; }
    .demo-card, .callout-tip { scroll-margin-top: 76px; }
    .chap-toc {
      margin: 14px 0 26px; padding: 15px 18px;
      background: var(--surface-2); border: 1px solid var(--border);
      border-left: 4px solid var(--accent); border-radius: 12px;
    }
    .chap-toc-title { font-size: 12.5px; font-weight: 800; color: var(--accent); margin-bottom: 9px; letter-spacing: 0.02em; }
    .chap-toc-list { margin: 0; padding-left: 20px; display: grid; gap: 5px; }
    .chap-toc-list li { font-size: 13.5px; line-height: 1.5; }
    .chap-toc-list a { color: var(--text); font-weight: 600; text-decoration: none; }
    .chap-toc-list a:hover { color: var(--accent); text-decoration: underline; }
    .chap-toc-extras { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 11px; padding-top: 10px; border-top: 1px dashed var(--border); }
    .chap-toc-pill {
      display: inline-flex; align-items: center; gap: 4px;
      font-size: 12px; font-weight: 700; padding: 4px 10px; border-radius: 999px;
      text-decoration: none; border: 1px solid var(--border);
      background: var(--surface); color: var(--text); transition: all 0.15s;
    }
    .chap-toc-pill:hover { border-color: var(--accent); color: var(--accent); text-decoration: none; }
    .chap-toc-pill.demo { border-color: #38bdf8; color: #0369a1; background: #f0f9ff; }
    [data-theme="dark"] .chap-toc-pill.demo { border-color: #0284c7; color: #7dd3fc; background: #082f49; }
    .chap-toc-pill.tip { border-color: #34d399; color: #047857; background: #ecfdf5; }
    [data-theme="dark"] .chap-toc-pill.tip { border-color: #059669; color: #6ee7b7; background: #064e3b; }
    .section-divider { border: none; border-top: 1px solid var(--border); margin: 32px 0; }
    .md-p { margin: 12px 0; }
    .md-list { margin: 10px 0 16px; padding-left: 24px; }
    .md-list li { margin: 6px 0; }
    .md-list ul { margin: 6px 0; padding-left: 20px; }
    code {
      background: var(--inline-code-bg); color: var(--inline-code-fg);
      padding: 1.5px 5.5px; border-radius: 5px; font-size: 0.89em;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    }
    a { color: var(--accent); text-decoration: none; }
    a:hover { text-decoration: underline; }

    /* Cover Cast & Chapter Cards */
    .cast-grid {
      display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 12px; margin: 18px 0 24px;
    }
    .cast-card {
      padding: 13px 15px;
      border-radius: 12px; border: 1px solid var(--border);
    }
    .cast-card.yaruo { background: var(--yaruo-bg); border-color: var(--yaruo-border); }
    .cast-card.yaranaio { background: var(--yaranaio-bg); border-color: var(--yaranaio-border); }
    .cast-card.nagato { background: var(--nagato-bg); border-color: var(--nagato-border); }
    .cast-card.dekiruo { background: var(--dekiruo-bg); border-color: var(--dekiruo-border); }
    .cast-card.haruhi { background: var(--haruhi-bg); border-color: var(--haruhi-border); }
    .cast-title { font-weight: 800; font-size: 13.8px; margin-bottom: 4px; }
    .cast-desc { font-size: 12.5px; color: var(--text-muted); line-height: 1.55; }

    .hero-actions {
      display: flex; gap: 12px; flex-wrap: wrap; margin: 18px 0 26px;
    }
    .hero-actions .btn { padding: 10px 18px; font-size: 14px; border-radius: 10px; }

    .chap-grid {
      display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
      gap: 14px; margin: 16px 0 24px;
    }
    .chap-card {
      display: block; padding: 16px 18px; border-radius: 12px;
      background: var(--surface-2); border: 1px solid var(--border);
      text-decoration: none; color: var(--text); transition: all 0.16s ease;
    }
    .chap-card:hover {
      border-color: var(--accent); transform: translateY(-2px);
      box-shadow: var(--shadow); text-decoration: none;
    }
    .chap-num {
      font-size: 11px; font-weight: 800; color: var(--accent);
      letter-spacing: 0.06em; text-transform: uppercase; margin-bottom: 4px;
    }
    .chap-name { font-size: 14.5px; font-weight: 800; line-height: 1.4; margin-bottom: 6px; }
    .chap-sub { font-size: 12.2px; color: var(--text-muted); line-height: 1.5; }

    /* Prev / Next Chapter Footer */
    .pager {
      display: grid; grid-template-columns: 1fr auto 1fr; gap: 12px;
      margin-top: 42px; padding-top: 24px; border-top: 1px solid var(--border);
      align-items: stretch;
    }
    .pager-card {
      display: flex; flex-direction: column; justify-content: center;
      padding: 13px 16px; border-radius: 12px;
      background: var(--surface-2); border: 1px solid var(--border);
      text-decoration: none; color: var(--text); transition: all 0.15s;
    }
    .pager-card:hover { border-color: var(--accent); color: var(--accent); text-decoration: none; }
    .pager-next { text-align: right; }
    .pager-home { align-items: center; padding: 13px 18px; font-weight: 700; font-size: 13px; }
    .pager-dir { font-size: 11px; font-weight: 800; color: var(--text-muted); margin-bottom: 3px; }
    .pager-title { font-size: 13.5px; font-weight: 700; line-height: 1.35; }

    /* Speech Cards: 5-character Yaruo-thread style */
    .dialogue {
      margin: 12px 0; border-radius: 11px; padding: 11px 16px;
      border-left: 4px solid; box-shadow: 0 1px 8px rgba(0,0,0,0.03);
    }
    .dialogue-yaruo { background: var(--yaruo-bg); border-color: var(--yaruo-border); }
    .dialogue-yaranaio { background: var(--yaranaio-bg); border-color: var(--yaranaio-border); }
    .dialogue-nagato { background: var(--nagato-bg); border-color: var(--nagato-border); }
    .dialogue-dekiruo { background: var(--dekiruo-bg); border-color: var(--dekiruo-border); }
    .dialogue-haruhi { background: var(--haruhi-bg); border-color: var(--haruhi-border); }
    .dlg-avatar { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 4px; }
    .dlg-kaomoji {
      font-family: "MS PGothic", "ＭＳ Ｐゴシック", ui-monospace, Menlo, Consolas, monospace;
      font-weight: 700; font-size: 13px; padding: 1px 7px;
      border-radius: 6px; background: var(--surface); border: 1px solid var(--border);
    }
    .dlg-name { font-size: 12.5px; font-weight: 800; }
    .dialogue-yaruo .dlg-name { color: var(--yaruo-badge); }
    .dialogue-yaranaio .dlg-name { color: var(--yaranaio-badge); }
    .dialogue-nagato .dlg-name { color: var(--nagato-badge); }
    .dialogue-dekiruo .dlg-name { color: var(--dekiruo-badge); }
    .dialogue-haruhi .dlg-name { color: var(--haruhi-badge); }
    .dlg-bubble { font-size: 15px; line-height: 1.72; }

    .callout {
      margin: 18px 0; padding: 14px 18px; border-radius: 10px;
      border: 1px solid var(--border); border-left: 4px solid var(--accent);
      background: var(--accent-soft);
    }
    .callout-badge {
      font-size: 11px; font-weight: 800; letter-spacing: 0.08em;
      color: var(--accent); margin-bottom: 6px;
    }
    .callout-tip { border-left-color: #0d9488; background: #f0fdfa; }
    .callout-tip .callout-badge { color: #0f766e; }
    [data-theme="dark"] .callout-tip { background: #042f2e; border-left-color: #2dd4bf; }
    [data-theme="dark"] .callout-tip .callout-badge { color: #5eead4; }

    .diagram-pre {
      background: var(--code-bg); color: var(--code-fg);
      padding: 16px 18px; border-radius: 10px; overflow-x: auto;
      font-size: 12.5px; line-height: 1.5; margin: 16px 0;
    }
    .diagram-pre code { background: none; color: inherit; padding: 0; font-size: inherit; }
    .mermaid-card {
      background: #ffffff; border: 1px solid var(--border);
      border-radius: 12px; padding: 18px; margin: 20px 0; overflow-x: auto; text-align: center;
    }

    .math-display {
      overflow-x: auto; padding: 12px 16px; margin: 16px 0;
      background: var(--surface-2); border-radius: 10px; text-align: center;
    }
    .katex { font-size: 1.04em; }

    .fig-card {
      margin: 24px 0; padding: 14px; border-radius: 12px;
      background: var(--surface-2); border: 1px solid var(--border);
    }
    .fig-img-wrap {
      position: relative; cursor: zoom-in; background: #ffffff;
      border-radius: 8px; overflow: hidden; border: 1px solid #e2e8f0;
      text-align: center;
    }
    .fig-img-wrap img {
      max-width: 100%; height: auto; display: block; margin: 0 auto;
      transition: transform 0.2s ease;
    }
    .fig-img-wrap:hover img { transform: scale(1.008); }
    .zoom-hint {
      position: absolute; right: 10px; bottom: 10px;
      background: rgba(15, 23, 42, 0.78); color: #fff;
      font-size: 11px; font-weight: 600; padding: 3px 8px; border-radius: 6px;
      opacity: 0; transition: opacity 0.15s;
    }
    .fig-img-wrap:hover .zoom-hint { opacity: 1; }
    .fig-card figcaption {
      margin-top: 10px; font-size: 13px; color: var(--text-muted); line-height: 1.65;
    }

    .table-wrap { overflow-x: auto; margin: 18px 0; border-radius: 10px; border: 1px solid var(--border); }
    table { width: 100%; border-collapse: collapse; font-size: 13.5px; }
    th { background: var(--surface-2); font-weight: 700; padding: 10px 12px; border-bottom: 2px solid var(--border); }
    td { padding: 9px 12px; border-bottom: 1px solid var(--border); vertical-align: top; }
    tr:last-child td { border-bottom: none; }

    .drill-details {
      margin: 8px 0 22px; border: 1px solid var(--border); border-radius: 10px;
      background: var(--surface-2); overflow: hidden;
    }
    .drill-details summary {
      padding: 10px 16px; cursor: pointer; font-weight: 700; font-size: 13.5px;
      background: var(--accent-soft); color: var(--accent); user-select: none;
    }
    .drill-details summary:hover { opacity: 0.9; }
    .drill-body { padding: 12px 18px 14px; background: var(--surface); border-top: 1px solid var(--border); }

    /* Interactive Toggleable Demo Cards */
    .demo-card {
      margin: 22px 0; border: 1.5px solid var(--accent); border-radius: 12px;
      background: var(--surface); overflow: hidden; box-shadow: var(--shadow);
    }
    .demo-card summary {
      display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
      padding: 12px 16px; cursor: pointer; user-select: none; list-style: none;
      background: var(--accent-soft); transition: filter 0.15s;
    }
    .demo-card summary::-webkit-details-marker { display: none; }
    .demo-card summary:hover { filter: brightness(0.97); }
    .demo-badge {
      display: inline-block; font-size: 11px; font-weight: 800; letter-spacing: 0.04em;
      padding: 3px 9px; border-radius: 999px; background: var(--accent); color: #ffffff;
      flex-shrink: 0;
    }
    .demo-title { font-weight: 800; font-size: 14.5px; color: var(--text); flex: 1; min-width: 180px; }
    .demo-cta {
      font-size: 12px; font-weight: 700; color: var(--accent);
      padding: 3px 10px; border-radius: 999px; border: 1px solid var(--accent);
      background: var(--surface); flex-shrink: 0;
    }
    .demo-body { padding: 14px 16px 16px; border-top: 1px solid var(--border); background: var(--surface); }
    .demo-hint {
      margin: 0 0 12px; font-size: 13px; color: var(--text-muted);
      background: var(--surface-2); padding: 8px 12px; border-radius: 8px;
      border-left: 3px solid var(--accent);
    }
    .demo-toolbar {
      display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 10px;
    }
    .demo-group {
      display: inline-flex; flex-wrap: wrap; align-items: center; gap: 6px;
      padding: 5px 8px; border-radius: 8px; background: var(--surface-2); border: 1px solid var(--border);
    }
    .demo-group-label { font-size: 11.5px; font-weight: 700; color: var(--text-muted); margin-right: 2px; }
    .demo-btn {
      font-family: inherit; font-size: 12.5px; font-weight: 700;
      padding: 5px 10px; border-radius: 7px; border: 1px solid var(--border);
      background: var(--surface); color: var(--text); cursor: pointer;
      transition: background 0.12s, border-color 0.12s, color 0.12s;
    }
    .demo-btn:hover { border-color: var(--accent); }
    .demo-btn.is-active { background: var(--accent); color: #ffffff; border-color: var(--accent); }
    .demo-btn.is-danger { background: #dc2626; color: #ffffff; border-color: #dc2626; }
    .demo-btn.is-success { background: #15803d; color: #ffffff; border-color: #15803d; }
    .demo-slider-wrap {
      display: inline-flex; align-items: center; gap: 8px; font-size: 12.5px; font-weight: 700;
      padding: 5px 10px; border-radius: 8px; background: var(--surface-2); border: 1px solid var(--border);
      color: var(--text);
    }
    .demo-slider-wrap input[type="range"] { width: 125px; accent-color: var(--accent); cursor: pointer; }
    .demo-val {
      font-family: "JetBrains Mono", monospace; font-size: 12px; font-weight: 800;
      color: var(--accent); min-width: 58px; text-align: right;
    }
    .demo-bit-row { display: flex; flex-wrap: wrap; gap: 5px; align-items: center; }
    .demo-bit-btn {
      width: 38px; height: 40px; border-radius: 8px; border: 1.5px solid var(--border);
      background: var(--surface); color: var(--text); cursor: pointer;
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      font-family: "JetBrains Mono", monospace; font-weight: 800; line-height: 1.1;
    }
    .demo-bit-btn small { font-size: 9px; font-weight: 600; opacity: 0.75; }
    .demo-bit-btn.bit-1 { background: #dbeafe; border-color: #2563eb; color: #1e3a8a; }
    .demo-bit-btn.bit-0 { background: #fee2e2; border-color: #dc2626; color: #991b1b; }
    [data-theme="dark"] .demo-bit-btn.bit-1 { background: #1e3a8a; border-color: #60a5fa; color: #dbeafe; }
    [data-theme="dark"] .demo-bit-btn.bit-0 { background: #7f1d1d; border-color: #f87171; color: #fee2e2; }
    .demo-canvas-wrap {
      width: 100%; border-radius: 8px; overflow: hidden;
      border: 1px solid var(--border); background: var(--surface-2);
    }
    .demo-canvas { display: block; width: 100%; }
    .demo-split {
      display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 10px; align-items: stretch;
    }
    .demo-metrics {
      display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: 8px; margin-top: 10px;
    }
    .demo-metric {
      padding: 8px 11px; border-radius: 8px; background: var(--surface-2);
      border: 1px solid var(--border);
    }
    .demo-metric-label { font-size: 11px; font-weight: 700; color: var(--text-muted); }
    .demo-metric-val {
      font-family: "JetBrains Mono", monospace; font-size: 14.5px; font-weight: 800;
      color: var(--text); margin-top: 2px;
    }
    .demo-metric.is-pass { border-color: #16a34a; background: rgba(22,163,74,0.10); }
    .demo-metric.is-pass .demo-metric-val { color: #15803d; }
    [data-theme="dark"] .demo-metric.is-pass .demo-metric-val { color: #4ade80; }
    .demo-metric.is-fail { border-color: #dc2626; background: rgba(220,38,38,0.10); }
    .demo-metric.is-fail .demo-metric-val { color: #dc2626; }
    [data-theme="dark"] .demo-metric.is-fail .demo-metric-val { color: #f87171; }
    .demo-metric.is-warn { border-color: #ea580c; background: rgba(234,88,12,0.10); }
    .demo-metric.is-warn .demo-metric-val { color: #c2410c; }
    [data-theme="dark"] .demo-metric.is-warn .demo-metric-val { color: #fb923c; }
    .demo-note {
      margin-top: 10px; padding: 9px 12px; border-radius: 8px; font-size: 12.8px; line-height: 1.55;
      background: var(--surface-2); border: 1px solid var(--border); color: var(--text);
    }
    .demo-note.is-pass { border-left: 4px solid #16a34a; }
    .demo-note.is-fail { border-left: 4px solid #dc2626; }
    .demo-note.is-warn { border-left: 4px solid #ea580c; }
    @media (max-width: 680px) {
      .demo-split { grid-template-columns: 1fr; }
      .demo-slider-wrap input[type="range"] { width: 100px; }
    }

    #lightbox {
      display: none; position: fixed; inset: 0; z-index: 2000;
      background: rgba(2, 6, 23, 0.92); padding: 28px;
      flex-direction: column; align-items: center; justify-content: center; gap: 14px;
      cursor: zoom-out;
    }
    #lightbox.open { display: flex; }
    #lightbox img {
      max-width: 96vw; max-height: 82vh; border-radius: 8px;
      background: #fff; box-shadow: 0 20px 60px rgba(0,0,0,0.6);
    }
    #lightbox-cap {
      color: #e2e8f0; font-size: 13.5px; max-width: 980px; text-align: center; line-height: 1.6;
    }
    #lightbox-cap a { color: #93c5fd; }
    #lightbox-cap code { background: #1e293b; color: #fca5a5; }

    @media (max-width: 960px) {
      .layout { grid-template-columns: 1fr; padding: 14px 12px 60px; }
      .content { padding: 22px 16px 40px; }
      #menu-toggle { display: inline-flex; }
      .sidebar {
        display: none; position: fixed; top: 54px; left: 0; right: 0;
        max-height: 70vh; z-index: 490; border-radius: 0 0 14px 14px;
      }
      .sidebar.open { display: block; }
      .edition-pill, .hide-sm { display: none !important; }
      .dialogue { padding: 12px 14px; }
      .pager { grid-template-columns: 1fr; }
      .pager-next { text-align: left; }
    }
"""

SHARED_JS = """
  <script>
    const root = document.documentElement;
    // Theme toggle
    const themeBtn = document.getElementById('theme-toggle');
    const savedTheme = localStorage.getItem('ddr-theme') || 'light';
    root.setAttribute('data-theme', savedTheme);
    themeBtn.textContent = savedTheme === 'dark' ? '☀️' : '🌙';
    themeBtn.addEventListener('click', () => {
      const next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      root.setAttribute('data-theme', next);
      localStorage.setItem('ddr-theme', next);
      themeBtn.textContent = next === 'dark' ? '☀️' : '🌙';
      window.dispatchEvent(new CustomEvent('ddr-theme-change', { detail: { theme: next } }));
    });

    // Mobile TOC toggle
    const sidebar = document.getElementById('sidebar');
    document.getElementById('menu-toggle').addEventListener('click', () => sidebar.classList.toggle('open'));
    sidebar.querySelectorAll('a').forEach(a => a.addEventListener('click', () => sidebar.classList.remove('open')));

    // Reading progress (& ScrollSpy on all.html)
    const bar = document.getElementById('progress-bar');
    const isAllPage = document.body.classList.contains('all-page');
    const headings = isAllPage ? Array.from(document.querySelectorAll('h2.chapter-h2')) : [];
    const tocLinks = isAllPage ? Array.from(document.querySelectorAll('.toc-link[href^="#"]')) : [];
    window.addEventListener('scroll', () => {
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      bar.style.width = (maxScroll > 0 ? (window.scrollY / maxScroll) * 100 : 0) + '%';
      if (isAllPage && headings.length) {
        let cur = headings[0]?.id;
        for (const h of headings) {
          if (h.getBoundingClientRect().top <= 110) cur = h.id;
        }
        tocLinks.forEach(a => a.classList.toggle('active', a.getAttribute('href') === '#' + cur));
      }
    }, { passive: true });

    // Lightbox (copies already KaTeX-rendered figcaption HTML!)
    const lb = document.getElementById('lightbox');
    const lbImg = document.getElementById('lightbox-img');
    const lbCap = document.getElementById('lightbox-cap');
    document.querySelectorAll('.fig-img-wrap').forEach(wrap => {
      wrap.addEventListener('click', () => {
        lbImg.src = wrap.dataset.zoomSrc;
        const figcap = wrap.closest('figure')?.querySelector('figcaption');
        lbCap.innerHTML = figcap ? figcap.innerHTML : '';
        lb.classList.add('open');
      });
    });
    lb.addEventListener('click', e => { if (e.target.tagName !== 'A') lb.classList.remove('open'); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') lb.classList.remove('open'); });
  </script>
"""

def build_shell(page_title, sidebar_html, main_html, active_file, include_mermaid=False, include_demos=False, body_class=""):
    mermaid_tag = ""
    if include_mermaid:
        mermaid_tag = """  <script type="module">
    import mermaid from 'https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs';
    mermaid.initialize({ startOnLoad: true, theme: 'default', securityLevel: 'loose' });
  </script>\n"""
    demos_tag = '  <script defer src="demos.js"></script>\n' if include_demos else ""

    all_btn = (
        '<a class="btn hide-sm" href="index.html">📚 章別表示</a>'
        if active_file == "all.html"
        else '<a class="btn hide-sm" href="all.html">📄 全章表示</a>'
    )

    return f"""<!DOCTYPE html>
<html lang="ja" data-theme="light">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>{html.escape(page_title)} | やる夫で学ぶ高速メモリ I/O</title>
  <!-- Google tag (gtag.js) -->
  <script async src="https://www.googletagmanager.com/gtag/js?id=G-VQHZ99LZFJ"></script>
  <script>
    window.dataLayer = window.dataLayer || [];
    function gtag(){{dataLayer.push(arguments);}}
    gtag('js', new Date());
    gtag('config', 'G-VQHZ99LZFJ');
  </script>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css">
  <style>{SHARED_CSS}</style>
</head>
<body class="{body_class}">
  <div id="progress-bar"></div>
  <header class="topbar">
    <div class="topbar-left">
      <button id="menu-toggle" class="btn">☰ 目次</button>
      <a class="brand-link" href="index.html">
        <span class="brand">やる夫で学ぶ高速メモリ I/O【全10章】</span>
      </a>
    </div>
    <div class="topbar-actions">
      {all_btn}
      <a class="btn hide-sm" href="ddr_memory_io_textbook.md" download>MD</a>
      <button id="theme-toggle" class="btn" title="ダーク／ライト切替">🌙</button>
    </div>
  </header>

  <div class="layout">
    <nav class="sidebar" id="sidebar" aria-label="目次">
      {sidebar_html}
    </nav>
    <main class="content">
      {main_html}
    </main>
  </div>

  <div id="lightbox" role="dialog" aria-modal="true">
    <img id="lightbox-img" src="" alt="">
    <div id="lightbox-cap"></div>
  </div>
{mermaid_tag}{SHARED_JS}{demos_tag}</body>
</html>
"""

def build_pager(prev_item, next_item):
    if prev_item:
        prev_html = (
            f'<a class="pager-card pager-prev" href="{prev_item[0]}">'
            f'<span class="pager-dir">← 前のページ</span>'
            f'<span class="pager-title">{html.escape(prev_item[1])}</span></a>'
        )
    else:
        prev_html = '<div></div>'
    home_html = '<a class="pager-card pager-home" href="index.html">📚 表紙・目次</a>'
    if next_item:
        next_html = (
            f'<a class="pager-card pager-next" href="{next_item[0]}">'
            f'<span class="pager-dir">次のページ →</span>'
            f'<span class="pager-title">{html.escape(next_item[1])}</span></a>'
        )
    else:
        next_html = '<div></div>'
    return f'<nav class="pager" aria-label="章ナビゲーション">{prev_html}{home_html}{next_html}</nav>'

def clean_plain(s):
    return re.sub(r'[`*]', '', s)

def main():
    _MATH_QUEUE.clear()
    raw_md = open(MD_PATH, encoding="utf-8").read()
    preamble_md, sections = split_into_sections(raw_md)

    # Identify sections by title:
    # 0: 目次（全 10 章）, 1: 全体ロードマップ, 2..11: 第1章..第10章, 12..14: 比較表 / ドリル / 参考文献
    toc_sec = None
    roadmap_sec = None
    chapters = []
    appendix_secs = []

    for title, sec_md in sections:
        if title.startswith("目次"):
            toc_sec = (title, sec_md)
        elif title.startswith("全体ロードマップ"):
            roadmap_sec = (title, sec_md)
        elif re.match(r'^第(\d+)章', title):
            cnum = int(re.match(r'^第(\d+)章', title).group(1))
            chapters.append((cnum, title, sec_md))
        else:
            appendix_secs.append((title, sec_md))

    assert len(chapters) >= 10, f"Expected >=10 chapters, got {len(chapters)}"

    # Extract concise summary line for each chapter from the TOC list in toc_sec
    chap_summaries = {}
    if toc_sec:
        for line in toc_sec[1].splitlines():
            m = re.match(r'^(\d+)\.\s+\*\*([^*]+)\*\*\s*──\s*(.*)$', line.strip())
            if m:
                chap_summaries[int(m.group(1))] = m.group(3).strip()

    # Build canonical page list for sidebar & pager
    # (filename, short_label, full_title)
    nav_pages = [("index.html", "🏠 表紙・全体ロードマップ", "表紙・全体ロードマップ")]
    for cnum, ctitle, _ in chapters:
        fname = f"ch{cnum:02d}.html"
        nav_pages.append((fname, clean_plain(ctitle), clean_plain(ctitle)))
    nav_pages.append(("appendix.html", "📊 比較表・卒業ドリル(20問)・参考文献", "全世代比較表・卒業ドリル(20問)・参考文献"))

    def make_multipage_sidebar(active_file):
        parts = ['<div class="sidebar-title">Chapters / 章別目次</div>']
        for fn, lbl, _ in nav_pages:
            cls = "toc-link active" if fn == active_file else "toc-link"
            parts.append(f'<a class="{cls}" href="{fn}">{html.escape(lbl)}</a>')
        parts.append('<hr class="sidebar-sep">')
        parts.append('<a class="toc-link" href="all.html">📄 全章まとめ表示（検索用）</a>')
        parts.append('<hr class="sidebar-sep">')
        parts.append('<div class="sidebar-title">Series / 姉妹編（全5冊）</div>')
        parts.append('<a class="toc-link" href="https://keio-csg.github.io/zundamon-analog/" target="_blank" rel="noopener">🎛️ ずんだもんと学ぶアナログ回路 ↗</a>')
        parts.append('<a class="toc-link" href="https://kentaroy47.github.io/yaruo-cpu-circuit/" target="_blank" rel="noopener">⚙️ CPU 回路編【全10章】↗</a>')
        parts.append('<a class="toc-link" href="https://kentaroy47.github.io/yaruo-dl-accelerator/" target="_blank" rel="noopener">🤖 DL アクセラレータ編【全10章】↗</a>')
        parts.append('<a class="toc-link" href="https://kentaroy47.github.io/thermodynamic-computing/" target="_blank" rel="noopener">🌡️ Thermodynamic Computing 編【全8章】↗</a>')
        parts.append('<a class="toc-link" href="https://kentaroy47.github.io/">← kentaroy47.github.io</a>')
        return "\n".join(parts)

    pages_raw = {}

    # 1. Cover page: index.html
    pre_html, _, _ = parse_markdown(preamble_md)
    road_html, _, _ = parse_markdown(roadmap_sec[1]) if roadmap_sec else ("", [], [])

    cast_html = """
    <div class="cast-grid">
      <div class="cast-card yaruo">
        <div class="cast-title"><code>（　＾ω＾）</code> やる夫</div>
        <div class="cast-desc">Verilog と 0/1 くらいしか知らない初心者。素朴な疑問をそのままぶつける。</div>
      </div>
      <div class="cast-card yaranaio">
        <div class="cast-title"><code>（　´_ゝ`）</code> やらない夫</div>
        <div class="cast-desc">高速メモリ I/O の回路屋。淡々と現実の物理とトランジスタ設計を説明する。</div>
      </div>
      <div class="cast-card nagato">
        <div class="cast-title"><code>川 ﾟ -ﾟ)</code> 長門有希</div>
        <div class="cast-desc">数式・物理定数・JEDEC 規格・歴史データの係。無表情で的確な数字を置いていく。</div>
      </div>
      <div class="cast-card dekiruo">
        <div class="cast-title"><code>（　･∀･）</code> できる夫</div>
        <div class="cast-desc">ちょい自信家なデジタル寄り若手。一見もっともらしい案を出してアナログの罠を踏む役。</div>
      </div>
      <div class="cast-card haruhi">
        <div class="cast-title"><code>ﾘ*´∀｀)</code> 涼宮ハルヒ</div>
        <div class="cast-desc">細かい理屈より「で、結局どうすりゃ速いのよ」と話を前に転がす突撃隊長。</div>
      </div>
    </div>
    <div class="hero-actions">
      <a class="btn btn-primary" href="ch00.html">🚀 第 0 章（5 分基礎）から始める →</a>
      <a class="btn" href="ch01.html">⚡ 第 1 章（伝送線路）へ進む</a>
      <a class="btn" href="appendix.html">📊 全世代比較表 ＆ 卒業ドリル（20問）</a>
      <a class="btn" href="all.html">📄 全章 1 ページで開く（Ctrl+F 検索）</a>
    </div>
    <div class="callout callout-note" style="margin-top:16px"><div class="callout-badge">SERIES / 回路教科書シリーズ（全5冊）</div><p class="md-p">姉妹編の <a href="https://keio-csg.github.io/zundamon-analog/" target="_blank" rel="noopener">🎛️ ずんだもんと学ぶアナログ回路</a>・<a href="https://kentaroy47.github.io/yaruo-cpu-circuit/" target="_blank" rel="noopener">⚙️ CPU 回路編【全10章】</a>・<a href="https://kentaroy47.github.io/yaruo-dl-accelerator/" target="_blank" rel="noopener">🤖 DL アクセラレータ編【全10章】</a>・<a href="https://kentaroy47.github.io/thermodynamic-computing/" target="_blank" rel="noopener">🌡️ Thermodynamic Computing 編【全8章】</a> もあわせてどうぞ！</p></div>
    """

    cards = ['<h2 class="chapter-h2">各章メニュー（第 0 章〜第 10 章 ＋ 付録）</h2><div class="chap-grid">']
    for cnum, ctitle, _ in chapters:
        fname = f"ch{cnum:02d}.html"
        sub = format_inline(chap_summaries.get(cnum, ""))
        num_lbl = "Chapter 00 · 初心者向け 5分基礎" if cnum == 0 else f"Chapter {cnum:02d}"
        cards.append(
            f'<a class="chap-card" href="{fname}">'
            f'<div class="chap-num">{num_lbl}</div>'
            f'<div class="chap-name">{format_inline(ctitle)}</div>'
            f'<div class="chap-sub">{sub}</div>'
            f'</a>'
        )
    cards.append(
        '<a class="chap-card" href="appendix.html">'
        '<div class="chap-num">Appendix</div>'
        '<div class="chap-name">全世代比較表・卒業実戦ドリル（全20問）・参考文献</div>'
        '<div class="chap-sub">DDR1〜HBM4 パラメータ一覧、1 問ずつ解答開閉できる実戦演習 20 問、JEDEC / IEEE 一次論文リスト</div>'
        '</a></div>'
    )

    index_main = pre_html + cast_html + road_html + "\n".join(cards)
    pages_raw["index.html"] = build_shell(
        "表紙・目次", make_multipage_sidebar("index.html"), index_main, "index.html", include_mermaid=True
    )

    # 2. Chapter pages: ch00.html .. ch10.html
    for pos, (cnum, ctitle, sec_md) in enumerate(chapters, 1):
        fname = f"ch{cnum:02d}.html"
        ch_body, _, ch_demos = parse_markdown(sec_md, include_chap_toc=True)
        crumb = f'<div class="breadcrumb"><a href="index.html">表紙・目次</a> <span>/</span> <span>第 {cnum} 章</span></div>'
        prev_item = nav_pages[pos - 1]
        next_item = nav_pages[pos + 1]
        pager = build_pager(prev_item, next_item)
        pages_raw[fname] = build_shell(
            clean_plain(ctitle), make_multipage_sidebar(fname), crumb + ch_body + pager, fname,
            include_mermaid=False, include_demos=bool(ch_demos)
        )

    # 3. Appendix page: appendix.html
    app_md = "\n\n---\n\n".join(sec_md for _, sec_md in appendix_secs)
    app_body, app_toc, app_demos = parse_markdown(app_md)
    app_toc_html = ""
    if app_toc:
        app_items = "".join(f'<li><a href="#{sid}">{html.escape(t)}</a></li>' for sid, t in app_toc)
        app_toc_html = (
            '<nav class="chap-toc" aria-label="このページの目次">'
            '<div class="chap-toc-title">📑 このページの目次（クリックで各セクションへジャンプ）</div>'
            f'<ul class="chap-toc-list">{app_items}</ul>'
            '</nav>'
        )
    app_crumb = '<div class="breadcrumb"><a href="index.html">表紙・目次</a> <span>/</span> <span>付録（比較表・演習・参考文献）</span></div>'
    app_pager = build_pager(nav_pages[-2], None)
    pages_raw["appendix.html"] = build_shell(
        "比較表・卒業ドリル・参考文献", make_multipage_sidebar("appendix.html"), app_crumb + app_toc_html + app_body + app_pager,
        "appendix.html", include_mermaid=False, include_demos=bool(app_demos)
    )

    # 4. Single-page complete edition: all.html
    all_body, all_toc, all_demos = parse_markdown(raw_md)
    all_sidebar_parts = [
        '<div class="sidebar-title">All-in-One / 全章目次</div>',
        '<a class="toc-link" href="index.html">📚 章別ページ版へ戻る</a>',
        '<hr class="sidebar-sep">',
    ]
    for sid, t in all_toc:
        all_sidebar_parts.append(f'<a class="toc-link" href="#{sid}">{html.escape(t)}</a>')
    all_sidebar_parts.extend([
        '<hr class="sidebar-sep">',
        '<div class="sidebar-title">Series / 姉妹編（全5冊）</div>',
        '<a class="toc-link" href="https://keio-csg.github.io/zundamon-analog/" target="_blank" rel="noopener">🎛️ ずんだもんと学ぶアナログ回路 ↗</a>',
        '<a class="toc-link" href="https://kentaroy47.github.io/yaruo-cpu-circuit/" target="_blank" rel="noopener">⚙️ CPU 回路編【全10章】↗</a>',
        '<a class="toc-link" href="https://kentaroy47.github.io/yaruo-dl-accelerator/" target="_blank" rel="noopener">🤖 DL アクセラレータ編【全10章】↗</a>',
        '<a class="toc-link" href="https://kentaroy47.github.io/thermodynamic-computing/" target="_blank" rel="noopener">🌡️ Thermodynamic Computing 編【全8章】↗</a>',
        '<a class="toc-link" href="https://kentaroy47.github.io/">← kentaroy47.github.io</a>',
    ])
    pages_raw["all.html"] = build_shell(
        "全章まとめ表示", "\n".join(all_sidebar_parts), all_body, "all.html",
        include_mermaid=True, include_demos=bool(all_demos), body_class="all-page"
    )

    # Batch-render EVERY math expression across ALL 14 pages in ONE real KaTeX call!
    pages_rendered = batch_render_katex(pages_raw)

    # Verify every referenced local image & demo exists
    all_imgs = set()
    for fn, content in pages_rendered.items():
        for im in re.findall(r'(?:src|href)="(images/[^"]+)"', content):
            all_imgs.add(im)
        open(os.path.join(SITE_DIR, fn), "w", encoding="utf-8").write(content)

    for im in sorted(all_imgs):
        full = os.path.join(SITE_DIR, im)
        assert os.path.exists(full), f"Missing image: {full}"

    if all_demos:
        demos_js_path = os.path.join(SITE_DIR, "demos.js")
        assert os.path.exists(demos_js_path), f"Missing demos.js: {demos_js_path}"
        demos_src = open(demos_js_path, encoding="utf-8").read()
        for did in sorted(set(all_demos)):
            assert f'"{did}"' in demos_src or f"'{did}'" in demos_src, f"Demo '{did}' not registered in demos.js!"

    print(f"Built {len(pages_rendered)} HTML pages, verified {len(all_imgs)} images, {len(set(all_demos))} interactive demos & {len(_MATH_QUEUE)} SSR KaTeX expressions (0 errors)!")
    for fn in sorted(pages_rendered):
        print(f"  - {fn:15s}: {len(pages_rendered[fn])//1024:3d} KB")

if __name__ == "__main__":
    main()
