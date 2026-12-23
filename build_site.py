#!/usr/bin/env python3
"""
Builds a self-contained, interactive GitHub Pages static web textbook (index.html)
from ddr_memory_io_textbook.md with:
  - BUILD-TIME KaTeX SSR (via Node.js + katex.min.js with throwOnError: true!)
    -> ZERO raw $...$ leaks, ZERO client-side JS race conditions, works even w/ JS disabled!
  - Styled やる夫 / やらない夫 speech cards
  - Fixed nested *italic* inside **bold** support
  - Lightbox clones already-rendered KaTeX <figcaption> HTML (ZERO raw TeX in zoomed captions!)
  - Mermaid.js diagrams, Sticky TOC + ScrollSpy + Progress bar + Dark/Light mode + Q1-Q10 accordion
"""
import os, re, html, json, subprocess

SITE_DIR = os.path.dirname(os.path.abspath(__file__))
MD_PATH  = os.path.join(SITE_DIR, "ddr_memory_io_textbook.md")
OUT_HTML = os.path.join(SITE_DIR, "index.html")
KATEX_JS = os.environ.get("KATEX_JS", "katex")

# Collect math expressions during parse, then batch-render via real KaTeX in one Node call!
_MATH_QUEUE = []

def queue_math(expr, display_mode=False):
    idx = len(_MATH_QUEUE)
    _MATH_QUEUE.append({"expr": expr, "display": display_mode})
    return f"\x01KATEX_{idx}\x01"

def render_all_katex(html_text):
    if not _MATH_QUEUE:
        return html_text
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
    for idx, khtml in enumerate(rendered_list):
        placeholder = f"\x01KATEX_{idx}\x01"
        if _MATH_QUEUE[idx]["display"]:
            html_text = html_text.replace(placeholder, f'<div class="math-display">{khtml}</div>')
        else:
            html_text = html_text.replace(placeholder, f'<span class="math-inline">{khtml}</span>')
    return html_text

def format_inline(text):
    """Inline Markdown formatting while protecting LaTeX ($...$), inline code (`...`), and links."""
    tokens = []
    def stash(s):
        idx = len(tokens)
        tokens.append(s)
        return f"\x00TOK{idx}\x00"

    # 1. Protect inline code `...`
    text = re.sub(r'`([^`\n]+)`', lambda m: stash(f"<code>{html.escape(m.group(1))}</code>"), text)

    # 2. Protect & queue inline math $...$ (not escaped \$ or $$)
    def repl_math(m):
        return stash(queue_math(m.group(1), display_mode=False))
    text = re.sub(r'(?<!\\)(?<!\$)\$(?!\$)([^$\n]+?)(?<!\\)\$(?!\$)', repl_math, text)

    # 3. Protect Markdown links [label](url)
    def repl_link(m):
        lbl = format_inline_simple(m.group(1))
        url = html.escape(m.group(2), quote=True)
        target = ' target="_blank" rel="noopener noreferrer"' if url.startswith("http") else ""
        return stash(f'<a href="{url}"{target}>{lbl}</a>')
    text = re.sub(r'\[([^\]]+)\]\(([^)]+)\)', repl_link, text)

    # 4. Escape remaining HTML safely (preserve intentional <br>)
    text = text.replace("<br>", "\x00BR\x00")
    text = html.escape(text)
    text = text.replace("\x00BR\x00", "<br>")

    # 5. Bold **...** (supports nested *italic* inside!) and italic *...*
    text = re.sub(r'\*\*((?:(?!\*\*).)+?)\*\*', r'<strong>\1</strong>', text)
    text = re.sub(r'(?<!\*)\*([^*\n]+)\*(?!\*)', r'<em>\1</em>', text)

    # Restore stashed tokens
    for i, val in enumerate(tokens):
        text = text.replace(f"\x00TOK{i}\x00", val)
    return text

def format_inline_simple(text):
    text = html.escape(text)
    text = re.sub(r'`([^`]+)`', lambda m: f"<code>{m.group(1)}</code>", text)
    text = re.sub(r'\*\*((?:(?!\*\*).)+?)\*\*', r'<strong>\1</strong>', text)
    text = re.sub(r'(?<!\*)\*([^*]+)\*(?!\*)', r'<em>\1</em>', text)
    return text

def parse_markdown(md):
    lines = md.splitlines()
    out = []
    toc = []
    i = 0
    n = len(lines)
    sec_counter = 0

    def is_table_sep(line):
        return bool(re.match(r'^\s*\|?[\s:\-]+\|[\s:\-|]+\|?\s*$', line))

    def parse_table_row(line):
        s = line.strip()
        if s.startswith("|"): s = s[1:]
        if s.endswith("|"): s = s[:-1]
        return [c.strip() for c in s.split("|")]

    while i < n:
        line = lines[i]
        stripped = line.strip()

        if not stripped:
            i += 1
            continue

        if re.match(r'^---+$', stripped):
            out.append('<hr class="section-divider">')
            i += 1
            continue

        # Fenced code block (mermaid or text/code)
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

        # Display Math $$...$$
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

        # Details / Summary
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
            inner_html, _ = parse_markdown("\n".join(inner_lines))
            out.append(f'<details class="drill-details"><summary>{summary_html}</summary><div class="drill-body">{inner_html}</div></details>')
            continue

        # Callout / Blockquote
        if stripped.startswith(">"):
            q_lines = []
            while i < n and lines[i].strip().startswith(">"):
                q_lines.append(re.sub(r'^>\s?', '', lines[i].strip()))
                i += 1
            alert_type = "note"
            if q_lines and re.match(r'^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]', q_lines[0]):
                alert_type = re.match(r'^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]', q_lines[0]).group(1).lower()
                q_lines = q_lines[1:]
            inner_html, _ = parse_markdown("\n".join(q_lines))
            label_map = {"note": "NOTE", "tip": "HISTORY / 小話", "important": "IMPORTANT", "warning": "WARNING", "caution": "CAUTION"}
            out.append(f'<div class="callout callout-{alert_type}"><div class="callout-badge">{label_map[alert_type]}</div>{inner_html}</div>')
            continue

        # Headings (# / ## / ###)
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
            else:
                if raw_title.startswith("──"):
                    out.append(f'<p class="chapter-tagline">{format_inline(raw_title)}</p>')
                else:
                    out.append(f'<h3 class="chapter-h3">{format_inline(raw_title)}</h3>')
            i += 1
            continue

        # Image with optional italic caption right below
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

        # Markdown Table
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

        # Speaker Dialogue Block: やる夫 or やらない夫 (greedy .+ for ` inside （　´_ゝ`）)
        m_spk = re.match(r'^`(.+)`\s*(やる夫|やらない夫)\s*$', stripped)
        if m_spk:
            kaomoji = m_spk.group(1)
            speaker = m_spk.group(2)
            role = "yaruo" if speaker == "やる夫" else "yaranaio"
            badge = "やる夫（初学者）" if role == "yaruo" else "やらない夫（高速 I/O 回路屋）"
            if role == "yaruo":
                is_shock = ("Σ" in kaomoji) or ("；" in kaomoji) or (";" in kaomoji)
                avatar_src = "images/avatar_yaruo_shock.png" if is_shock else "images/avatar_yaruo.png"
                avatar_alt = "やる夫（驚き）" if is_shock else "やる夫"
            else:
                avatar_src = "images/avatar_yaranaio.png"
                avatar_alt = "やらない夫（高速 I/O 回路屋）"
            i += 1
            body_lines = []
            while i < n and lines[i].strip() and not re.match(r'^(#{1,3}\s|```|!\[|\$\$|>|---|\||`.+`\s*(やる夫|やらない夫)\s*$|[-*]\s|\d+\.\s)', lines[i].strip()):
                body_lines.append(lines[i].strip())
                i += 1
            body_html = "<br>".join(format_inline(bl) for bl in body_lines)
            out.append(
                f'<div class="dialogue dialogue-{role}">'
                f'<img class="dlg-icon" src="{avatar_src}" alt="{avatar_alt}" width="54" height="54" loading="lazy">'
                f'<div class="dlg-main">'
                f'<div class="dlg-avatar"><span class="dlg-kaomoji">{html.escape(kaomoji)}</span><span class="dlg-name">{badge}</span></div>'
                f'<div class="dlg-bubble">{body_html}</div>'
                f'</div>'
                f'</div>'
            )
            continue

        # Unordered or Ordered List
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

        # Regular paragraph
        p_lines = []
        while i < n and lines[i].strip() and not re.match(r'^(#{1,3}\s|```|!\[|\$\$|>|---|\||`.+`\s*(やる夫|やらない夫)\s*$|[-*]\s|\d+\.\s|<details>)', lines[i].strip()):
            p_lines.append(lines[i].strip())
            i += 1
        out.append(f'<p class="md-p">{"<br>".join(format_inline(pl) for pl in p_lines)}</p>')

    return "\n".join(out), toc

def main():
    _MATH_QUEUE.clear()
    raw_md = open(MD_PATH, encoding="utf-8").read()
    body_html, toc = parse_markdown(raw_md)
    body_html = render_all_katex(body_html)

    # Verify every referenced image exists!
    imgs_ref = set(re.findall(r'src="(images/[^"]+)"', body_html))
    for im in sorted(imgs_ref):
        full = os.path.join(SITE_DIR, im)
        assert os.path.exists(full), f"Missing image: {full}"
    print(f"Verified {len(imgs_ref)} embedded images & {len(_MATH_QUEUE)} build-time SSR KaTeX expressions (0 errors)!")

    toc_html = "\n".join(
        f'<a class="toc-link" href="#{sid}">{html.escape(title)}</a>'
        for sid, title in toc
    )

    page = f"""<!DOCTYPE html>
<html lang="ja" data-theme="light">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>やる夫で学ぶ高速メモリ I/O【全10章・回路屋チュートリアル】</title>
  <link rel="icon" type="image/png" href="images/avatar_yaruo.png">
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css">
  <style>
    :root {{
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
      --code-bg: #0f172a;
      --code-fg: #e2e8f0;
      --inline-code-bg: #e2e8f0;
      --inline-code-fg: #b91c1c;
      --shadow: 0 4px 20px rgba(15, 23, 42, 0.06);
    }}
    [data-theme="dark"] {{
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
      --code-bg: #020617;
      --code-fg: #e2e8f0;
      --inline-code-bg: #1e293b;
      --inline-code-fg: #fca5a5;
      --shadow: 0 4px 24px rgba(0, 0, 0, 0.45);
    }}
    * {{ box-sizing: border-box; }}
    html {{ scroll-behavior: smooth; }}
    body {{
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic", "Noto Sans JP", sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.78;
      font-size: 15.5px;
    }}
    #progress-bar {{
      position: fixed; top: 0; left: 0; height: 3px; width: 0%;
      background: linear-gradient(90deg, #2563eb, #06b6d4, #10b981);
      z-index: 1000; transition: width 0.08s linear;
    }}
    .topbar {{
      position: sticky; top: 0; z-index: 500;
      height: 54px; padding: 0 20px;
      background: color-mix(in srgb, var(--surface) 92%, transparent);
      backdrop-filter: blur(10px);
      border-bottom: 1px solid var(--border);
      display: flex; align-items: center; justify-content: space-between; gap: 12px;
    }}
    .topbar-left {{ display: flex; align-items: center; gap: 10px; min-width: 0; }}
    .brand {{
      font-weight: 800; font-size: 15px; color: var(--text);
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }}
    .edition-pill {{
      font-size: 11px; font-weight: 700; padding: 3px 9px; border-radius: 999px;
      background: #dcfce7; color: #166534; border: 1px solid #86efac;
      white-space: nowrap;
    }}
    [data-theme="dark"] .edition-pill {{ background: #052e16; color: #86efac; border-color: #166534; }}
    .topbar-actions {{ display: flex; align-items: center; gap: 8px; }}
    .btn {{
      background: var(--surface-2); color: var(--text); border: 1px solid var(--border);
      border-radius: 8px; padding: 6px 11px; font-size: 12.5px; font-weight: 600;
      cursor: pointer; transition: all 0.15s;
    }}
    .btn:hover {{ border-color: var(--accent); color: var(--accent); }}
    #menu-toggle {{ display: none; }}

    .layout {{
      max-width: 1380px; margin: 0 auto;
      display: grid; grid-template-columns: 280px minmax(0, 1fr); gap: 28px;
      padding: 24px 24px 80px;
    }}
    .sidebar {{
      position: sticky; top: 74px; max-height: calc(100vh - 94px);
      overflow-y: auto; padding: 16px 14px;
      background: var(--surface); border: 1px solid var(--border);
      border-radius: 14px; box-shadow: var(--shadow);
    }}
    .sidebar-title {{
      font-size: 11.5px; font-weight: 800; text-transform: uppercase;
      letter-spacing: 0.06em; color: var(--text-muted); margin: 0 0 10px 8px;
    }}
    .toc-link {{
      display: block; padding: 6px 10px; margin: 2px 0;
      border-radius: 8px; text-decoration: none;
      color: var(--text-muted); font-size: 12.8px; line-height: 1.4;
      border-left: 3px solid transparent; transition: all 0.15s;
    }}
    .toc-link:hover {{ background: var(--surface-2); color: var(--text); }}
    .toc-link.active {{
      background: var(--accent-soft); color: var(--accent);
      border-left-color: var(--accent); font-weight: 700;
    }}

    .content {{
      background: var(--surface); border: 1px solid var(--border);
      border-radius: 16px; padding: 38px 46px 56px;
      box-shadow: var(--shadow); min-width: 0;
    }}
    .doc-title {{
      font-size: 28px; line-height: 1.3; margin: 0 0 8px;
      background: linear-gradient(120deg, #1d4ed8, #0f766e);
      -webkit-background-clip: text; -webkit-text-fill-color: transparent;
    }}
    [data-theme="dark"] .doc-title {{
      background: linear-gradient(120deg, #60a5fa, #34d399);
      -webkit-background-clip: text; -webkit-text-fill-color: transparent;
    }}
    .doc-subtitle {{ font-size: 15px; color: var(--text-muted); font-weight: 600; margin: 0 0 22px; }}
    .chapter-h2 {{
      font-size: 22px; margin: 44px 0 8px; padding-bottom: 8px;
      border-bottom: 2px solid var(--accent); scroll-margin-top: 72px;
    }}
    .chapter-tagline {{
      font-size: 14px; font-weight: 700; color: var(--accent);
      margin: -2px 0 18px;
    }}
    .chapter-h3 {{ font-size: 17.5px; margin: 28px 0 10px; color: var(--text); }}
    .section-divider {{ border: none; border-top: 1px solid var(--border); margin: 36px 0; }}
    .md-p {{ margin: 12px 0; }}
    .md-list {{ margin: 10px 0 16px; padding-left: 24px; }}
    .md-list li {{ margin: 6px 0; }}
    .md-list ul {{ margin: 6px 0; padding-left: 20px; }}
    code {{
      background: var(--inline-code-bg); color: var(--inline-code-fg);
      padding: 1.5px 5.5px; border-radius: 5px; font-size: 0.89em;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    }}
    a {{ color: var(--accent); text-decoration: none; }}
    a:hover {{ text-decoration: underline; }}

    .dialogue {{
      display: flex; align-items: flex-start; gap: 14px;
      margin: 18px 0; border-radius: 14px; padding: 14px 18px;
      border-left: 4px solid; box-shadow: 0 2px 10px rgba(0,0,0,0.035);
    }}
    .dialogue-yaruo {{ background: var(--yaruo-bg); border-color: var(--yaruo-border); }}
    .dialogue-yaranaio {{ background: var(--yaranaio-bg); border-color: var(--yaranaio-border); }}
    .dlg-icon {{
      width: 54px; height: 54px; border-radius: 50%; flex-shrink: 0;
      object-fit: cover; background: #fff;
      border: 2.5px solid var(--border); box-shadow: 0 2px 6px rgba(15,23,42,0.10);
      margin-top: 2px;
    }}
    .dialogue-yaruo .dlg-icon {{ border-color: var(--yaruo-border); }}
    .dialogue-yaranaio .dlg-icon {{ border-color: var(--yaranaio-border); }}
    .dlg-main {{ min-width: 0; flex: 1; }}
    .dlg-avatar {{ display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 5px; }}
    .dlg-kaomoji {{
      font-family: ui-monospace, Menlo, Consolas, monospace;
      font-weight: 700; font-size: 12.5px; padding: 1.5px 7px;
      border-radius: 6px; background: var(--surface); border: 1px solid var(--border);
    }}
    .dlg-name {{ font-size: 12.5px; font-weight: 800; }}
    .dialogue-yaruo .dlg-name {{ color: var(--yaruo-badge); }}
    .dialogue-yaranaio .dlg-name {{ color: var(--yaranaio-badge); }}
    .dlg-bubble {{ font-size: 15px; }}
    .brand-icon {{
      width: 28px; height: 28px; border-radius: 50%; object-fit: cover;
      border: 1.5px solid var(--yaruo-border); flex-shrink: 0;
    }}

    .callout {{
      margin: 18px 0; padding: 14px 18px; border-radius: 10px;
      border: 1px solid var(--border); border-left: 4px solid var(--accent);
      background: var(--accent-soft);
    }}
    .callout-badge {{
      font-size: 11px; font-weight: 800; letter-spacing: 0.08em;
      color: var(--accent); margin-bottom: 6px;
    }}
    .callout-tip {{
      border-left-color: #0d9488;
      background: #f0fdfa;
    }}
    .callout-tip .callout-badge {{ color: #0f766e; }}
    [data-theme="dark"] .callout-tip {{
      background: #042f2e;
      border-left-color: #2dd4bf;
    }}
    [data-theme="dark"] .callout-tip .callout-badge {{ color: #5eead4; }}

    .diagram-pre {{
      background: var(--code-bg); color: var(--code-fg);
      padding: 16px 18px; border-radius: 10px; overflow-x: auto;
      font-size: 12.5px; line-height: 1.5; margin: 16px 0;
    }}
    .diagram-pre code {{ background: none; color: inherit; padding: 0; font-size: inherit; }}
    .mermaid-card {{
      background: var(--surface-2); border: 1px solid var(--border);
      border-radius: 12px; padding: 18px; margin: 20px 0; overflow-x: auto; text-align: center;
    }}

    .math-display {{
      overflow-x: auto; padding: 12px 16px; margin: 16px 0;
      background: var(--surface-2); border-radius: 10px; text-align: center;
    }}
    .katex {{ font-size: 1.04em; }}

    .fig-card {{
      margin: 24px 0; padding: 14px; border-radius: 12px;
      background: var(--surface-2); border: 1px solid var(--border);
    }}
    .fig-img-wrap {{
      position: relative; cursor: zoom-in; background: #ffffff;
      border-radius: 8px; overflow: hidden; border: 1px solid #e2e8f0;
      text-align: center;
    }}
    .fig-img-wrap img {{
      max-width: 100%; height: auto; display: block; margin: 0 auto;
      transition: transform 0.2s ease;
    }}
    .fig-img-wrap:hover img {{ transform: scale(1.008); }}
    .zoom-hint {{
      position: absolute; right: 10px; bottom: 10px;
      background: rgba(15, 23, 42, 0.78); color: #fff;
      font-size: 11px; font-weight: 600; padding: 3px 8px; border-radius: 6px;
      opacity: 0; transition: opacity 0.15s;
    }}
    .fig-img-wrap:hover .zoom-hint {{ opacity: 1; }}
    .fig-card figcaption {{
      margin-top: 10px; font-size: 13px; color: var(--text-muted); line-height: 1.65;
    }}

    .table-wrap {{ overflow-x: auto; margin: 18px 0; border-radius: 10px; border: 1px solid var(--border); }}
    table {{ width: 100%; border-collapse: collapse; font-size: 13.5px; }}
    th {{ background: var(--surface-2); font-weight: 700; padding: 10px 12px; border-bottom: 2px solid var(--border); }}
    td {{ padding: 9px 12px; border-bottom: 1px solid var(--border); vertical-align: top; }}
    tr:last-child td {{ border-bottom: none; }}

    .drill-details {{
      margin: 18px 0; border: 1px solid var(--border); border-radius: 12px;
      background: var(--surface-2); overflow: hidden;
    }}
    .drill-details summary {{
      padding: 14px 18px; cursor: pointer; font-weight: 700;
      background: var(--accent-soft); color: var(--accent); user-select: none;
    }}
    .drill-body {{ padding: 14px 20px 18px; background: var(--surface); }}

    #lightbox {{
      display: none; position: fixed; inset: 0; z-index: 2000;
      background: rgba(2, 6, 23, 0.92); padding: 28px;
      flex-direction: column; align-items: center; justify-content: center; gap: 14px;
      cursor: zoom-out;
    }}
    #lightbox.open {{ display: flex; }}
    #lightbox img {{
      max-width: 96vw; max-height: 82vh; border-radius: 8px;
      background: #fff; box-shadow: 0 20px 60px rgba(0,0,0,0.6);
    }}
    #lightbox-cap {{
      color: #e2e8f0; font-size: 13.5px; max-width: 980px; text-align: center; line-height: 1.6;
    }}
    #lightbox-cap a {{ color: #93c5fd; }}
    #lightbox-cap code {{ background: #1e293b; color: #fca5a5; }}

    @media (max-width: 960px) {{
      .layout {{ grid-template-columns: 1fr; padding: 14px 12px 60px; }}
      .content {{ padding: 22px 18px 40px; }}
      #menu-toggle {{ display: inline-block; }}
      .sidebar {{
        display: none; position: fixed; top: 54px; left: 0; right: 0;
        max-height: 70vh; z-index: 490; border-radius: 0 0 14px 14px;
      }}
      .sidebar.open {{ display: block; }}
      .edition-pill {{ display: none; }}
      .dialogue {{ gap: 10px; padding: 12px 13px; }}
      .dlg-icon {{ width: 42px; height: 42px; }}
    }}
  </style>
</head>
<body>
  <div id="progress-bar"></div>
  <header class="topbar">
    <div class="topbar-left">
      <button id="menu-toggle" class="btn">☰ 目次</button>
      <img class="brand-icon" src="images/avatar_yaruo.png" alt="やる夫" width="28" height="28">
      <span class="brand">やる夫で学ぶ高速メモリ I/O【全10章】</span>
      <span class="edition-pill">OPEN EDITION (GENERIC CMOS)</span>
    </div>
    <div class="topbar-actions">
      <a class="btn" href="ddr_memory_io_textbook.md" download>MD ダウンロード</a>
      <button id="theme-toggle" class="btn">🌙 ダーク</button>
    </div>
  </header>

  <div class="layout">
    <nav class="sidebar" id="sidebar" aria-label="目次">
      <div class="sidebar-title">Chapters / 目次</div>
      {toc_html}
    </nav>
    <main class="content">
      {body_html}
    </main>
  </div>

  <div id="lightbox" role="dialog" aria-modal="true">
    <img id="lightbox-img" src="" alt="">
    <div id="lightbox-cap"></div>
  </div>

  <script type="module">
    import mermaid from 'https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs';
    mermaid.initialize({{ startOnLoad: true, theme: 'default', securityLevel: 'loose' }});
  </script>
  <script>
    const root = document.documentElement;
    const themeBtn = document.getElementById('theme-toggle');
    const savedTheme = localStorage.getItem('ddr-theme') || 'light';
    root.setAttribute('data-theme', savedTheme);
    themeBtn.textContent = savedTheme === 'dark' ? '☀️ ライト' : '🌙 ダーク';
    themeBtn.addEventListener('click', () => {{
      const next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      root.setAttribute('data-theme', next);
      localStorage.setItem('ddr-theme', next);
      themeBtn.textContent = next === 'dark' ? '☀️ ライト' : '🌙 ダーク';
    }});

    const sidebar = document.getElementById('sidebar');
    document.getElementById('menu-toggle').addEventListener('click', () => sidebar.classList.toggle('open'));
    sidebar.querySelectorAll('a').forEach(a => a.addEventListener('click', () => sidebar.classList.remove('open')));

    const bar = document.getElementById('progress-bar');
    const headings = Array.from(document.querySelectorAll('h2.chapter-h2'));
    const tocLinks = Array.from(document.querySelectorAll('.toc-link'));
    window.addEventListener('scroll', () => {{
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      bar.style.width = (maxScroll > 0 ? (window.scrollY / maxScroll) * 100 : 0) + '%';
      let cur = headings[0]?.id;
      for (const h of headings) {{
        if (h.getBoundingClientRect().top <= 110) cur = h.id;
      }}
      tocLinks.forEach(a => a.classList.toggle('active', a.getAttribute('href') === '#' + cur));
    }}, {{ passive: true }});

    // Image Zoom Lightbox (copies already KaTeX-rendered figcaption HTML!)
    const lb = document.getElementById('lightbox');
    const lbImg = document.getElementById('lightbox-img');
    const lbCap = document.getElementById('lightbox-cap');
    document.querySelectorAll('.fig-img-wrap').forEach(wrap => {{
      wrap.addEventListener('click', () => {{
        lbImg.src = wrap.dataset.zoomSrc;
        const figcap = wrap.closest('figure')?.querySelector('figcaption');
        lbCap.innerHTML = figcap ? figcap.innerHTML : '';
        lb.classList.add('open');
      }});
    }});
    lb.addEventListener('click', e => {{ if (e.target.tagName !== 'A') lb.classList.remove('open'); }});
    document.addEventListener('keydown', e => {{ if (e.key === 'Escape') lb.classList.remove('open'); }});
  </script>
</body>
</html>
"""
    open(OUT_HTML, "w", encoding="utf-8").write(page)
    print(f"Built {OUT_HTML} ({len(page)//1024} KB, {len(toc)} TOC sections)")

if __name__ == "__main__":
    main()
