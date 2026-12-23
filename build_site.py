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
  - Classic Yaruo-DSP inspired 3-mode Icon Switcher persisted via localStorage:
      pixel (default 32x32 retro pixel-art) / illust (vector avatars) / aa (kaomoji only)
  - Lightbox zooming with already KaTeX-rendered figcaption HTML
  - Responsive sticky sidebar TOC, reading progress bar, Dark/Light theme toggle
"""
import os, re, html, json, subprocess

SITE_DIR = os.path.dirname(os.path.abspath(__file__))
MD_PATH  = os.path.join(SITE_DIR, "ddr_memory_io_textbook.md")
KATEX_JS = os.environ.get("KATEX_JS", "katex")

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
            inner_html, _ = parse_markdown("\n".join(inner_lines))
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
            inner_html, _ = parse_markdown("\n".join(q_lines))
            label_map = {"note": "NOTE", "tip": "HISTORY / 小話", "important": "IMPORTANT", "warning": "WARNING", "caution": "CAUTION"}
            out.append(f'<div class="callout callout-{alert_type}"><div class="callout-badge">{label_map[alert_type]}</div>{inner_html}</div>')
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
            else:
                if raw_title.startswith("──"):
                    out.append(f'<p class="chapter-tagline">{format_inline(raw_title)}</p>')
                else:
                    out.append(f'<h3 class="chapter-h3">{format_inline(raw_title)}</h3>')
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

        # Speaker Dialogue Block with dual icon layers (pixel default + vector illust + pure AA toggle!)
        m_spk = re.match(r'^`(.+)`\s*(やる夫|やらない夫)\s*$', stripped)
        if m_spk:
            kaomoji = m_spk.group(1)
            speaker = m_spk.group(2)
            role = "yaruo" if speaker == "やる夫" else "yaranaio"
            badge = "やる夫（初学者）" if role == "yaruo" else "やらない夫（高速 I/O 回路屋）"
            if role == "yaruo":
                is_shock = ("Σ" in kaomoji) or ("；" in kaomoji) or (";" in kaomoji)
                px_src = "images/icon_yaruo_shock_px.png" if is_shock else "images/icon_yaruo_px.png"
                il_src = "images/avatar_yaruo_shock.png" if is_shock else "images/avatar_yaruo.png"
                alt = "やる夫（驚き）" if is_shock else "やる夫"
            else:
                px_src = "images/icon_yaranaio_px.png"
                il_src = "images/avatar_yaranaio.png"
                alt = "やらない夫（高速 I/O 回路屋）"
            i += 1
            body_lines = []
            while i < n and lines[i].strip() and not re.match(r'^(#{1,3}\s|```|!\[|\$\$|>|---|\||`.+`\s*(やる夫|やらない夫)\s*$|[-*]\s|\d+\.\s)', lines[i].strip()):
                body_lines.append(lines[i].strip())
                i += 1
            body_html = "<br>".join(format_inline(bl) for bl in body_lines)
            out.append(
                f'<div class="dialogue dialogue-{role}">'
                f'<img class="dlg-icon icon-px" src="{px_src}" alt="{alt}" width="44" height="44" loading="lazy">'
                f'<img class="dlg-icon icon-il" src="{il_src}" alt="{alt}" width="54" height="54" loading="lazy">'
                f'<div class="dlg-main">'
                f'<div class="dlg-avatar"><span class="dlg-kaomoji">{html.escape(kaomoji)}</span><span class="dlg-name">{badge}</span></div>'
                f'<div class="dlg-bubble">{body_html}</div>'
                f'</div>'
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
        while i < n and lines[i].strip() and not re.match(r'^(#{1,3}\s|```|!\[|\$\$|>|---|\||`.+`\s*(やる夫|やらない夫)\s*$|[-*]\s|\d+\.\s|<details>)', lines[i].strip()):
            p_lines.append(lines[i].strip())
            i += 1
        out.append(f'<p class="md-p">{"<br>".join(format_inline(pl) for pl in p_lines)}</p>')

    return "\n".join(out), toc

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
    .brand-icon {
      width: 28px; height: 28px; flex-shrink: 0; object-fit: contain;
    }
    .brand-icon.icon-px { image-rendering: pixelated; }
    .brand-icon.icon-il { border-radius: 50%; border: 1.5px solid var(--yaruo-border); }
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

    /* Icon Mode Visibility Rules (pixel / illust / aa) */
    [data-icon-style="pixel"] .icon-il { display: none !important; }
    [data-icon-style="illust"] .icon-px { display: none !important; }
    [data-icon-style="aa"] .dlg-icon,
    [data-icon-style="aa"] .brand-icon,
    [data-icon-style="aa"] .cast-icon { display: none !important; }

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
    .chapter-h3 { font-size: 17.5px; margin: 28px 0 10px; color: var(--text); }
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
      display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
      gap: 14px; margin: 20px 0 24px;
    }
    .cast-card {
      display: flex; align-items: center; gap: 14px; padding: 14px 16px;
      border-radius: 12px; border: 1px solid var(--border);
    }
    .cast-card.yaruo { background: var(--yaruo-bg); border-color: var(--yaruo-border); }
    .cast-card.yaranaio { background: var(--yaranaio-bg); border-color: var(--yaranaio-border); }
    .cast-icon { width: 52px; height: 52px; flex-shrink: 0; object-fit: contain; }
    .cast-icon.icon-px { image-rendering: pixelated; }
    .cast-icon.icon-il { border-radius: 50%; border: 2px solid var(--border); }
    .cast-title { font-weight: 800; font-size: 14px; margin-bottom: 3px; }
    .cast-desc { font-size: 12.8px; color: var(--text-muted); line-height: 1.5; }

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

    /* Speech Cards: やる夫 & やらない夫 */
    .dialogue {
      display: flex; align-items: flex-start; gap: 14px;
      margin: 18px 0; border-radius: 14px; padding: 14px 18px;
      border-left: 4px solid; box-shadow: 0 2px 10px rgba(0,0,0,0.035);
    }
    .dialogue-yaruo { background: var(--yaruo-bg); border-color: var(--yaruo-border); }
    .dialogue-yaranaio { background: var(--yaranaio-bg); border-color: var(--yaranaio-border); }
    .dlg-icon { flex-shrink: 0; margin-top: 2px; }
    .dlg-icon.icon-px {
      width: 44px; height: 44px; image-rendering: pixelated; object-fit: contain;
      background: transparent;
    }
    .dlg-icon.icon-il {
      width: 54px; height: 54px; border-radius: 50%; object-fit: cover; background: #fff;
      border: 2.5px solid var(--border); box-shadow: 0 2px 6px rgba(15,23,42,0.10);
    }
    .dialogue-yaruo .dlg-icon.icon-il { border-color: var(--yaruo-border); }
    .dialogue-yaranaio .dlg-icon.icon-il { border-color: var(--yaranaio-border); }
    .dlg-main { min-width: 0; flex: 1; }
    .dlg-avatar { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 5px; }
    .dlg-kaomoji {
      font-family: "MS PGothic", "ＭＳ Ｐゴシック", ui-monospace, Menlo, Consolas, monospace;
      font-weight: 700; font-size: 12.5px; padding: 1.5px 7px;
      border-radius: 6px; background: var(--surface); border: 1px solid var(--border);
    }
    .dlg-name { font-size: 12.5px; font-weight: 800; }
    .dialogue-yaruo .dlg-name { color: var(--yaruo-badge); }
    .dialogue-yaranaio .dlg-name { color: var(--yaranaio-badge); }
    .dlg-bubble { font-size: 15px; }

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
      background: var(--surface-2); border: 1px solid var(--border);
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
      margin: 18px 0; border: 1px solid var(--border); border-radius: 12px;
      background: var(--surface-2); overflow: hidden;
    }
    .drill-details summary {
      padding: 14px 18px; cursor: pointer; font-weight: 700;
      background: var(--accent-soft); color: var(--accent); user-select: none;
    }
    .drill-body { padding: 14px 20px 18px; background: var(--surface); }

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
      .dialogue { gap: 10px; padding: 12px 13px; }
      .dlg-icon.icon-px { width: 36px; height: 36px; }
      .dlg-icon.icon-il { width: 42px; height: 42px; }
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
    });

    // Icon Style toggle (pixel [default, Yaruo-DSP tribute] -> illust -> aa)
    const iconModes = ['pixel', 'illust', 'aa'];
    const iconLabels = { pixel: '👾 ドット', illust: '🎨 イラスト', aa: '📝 AAのみ' };
    const iconBtn = document.getElementById('icon-toggle');
    let curIcon = localStorage.getItem('ddr-icon-style') || 'pixel';
    if (!iconModes.includes(curIcon)) curIcon = 'pixel';
    root.setAttribute('data-icon-style', curIcon);
    iconBtn.textContent = iconLabels[curIcon];
    iconBtn.addEventListener('click', () => {
      curIcon = iconModes[(iconModes.indexOf(curIcon) + 1) % iconModes.length];
      root.setAttribute('data-icon-style', curIcon);
      localStorage.setItem('ddr-icon-style', curIcon);
      iconBtn.textContent = iconLabels[curIcon];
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

def build_shell(page_title, sidebar_html, main_html, active_file, include_mermaid=False, body_class=""):
    mermaid_tag = ""
    if include_mermaid:
        mermaid_tag = """  <script type="module">
    import mermaid from 'https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs';
    mermaid.initialize({ startOnLoad: true, theme: 'default', securityLevel: 'loose' });
  </script>\n"""

    all_btn = (
        '<a class="btn hide-sm" href="index.html">📚 章別表示</a>'
        if active_file == "all.html"
        else '<a class="btn hide-sm" href="all.html">📄 全章表示</a>'
    )

    return f"""<!DOCTYPE html>
<html lang="ja" data-theme="light" data-icon-style="pixel">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>{html.escape(page_title)} | やる夫で学ぶ高速メモリ I/O</title>
  <link rel="icon" type="image/png" href="images/icon_yaruo_px.png">
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css">
  <style>{SHARED_CSS}</style>
</head>
<body class="{body_class}">
  <div id="progress-bar"></div>
  <header class="topbar">
    <div class="topbar-left">
      <button id="menu-toggle" class="btn">☰ 目次</button>
      <a class="brand-link" href="index.html">
        <img class="brand-icon icon-px" src="images/icon_yaruo_px.png" alt="やる夫" width="28" height="28">
        <img class="brand-icon icon-il" src="images/avatar_yaruo.png" alt="やる夫" width="28" height="28">
        <span class="brand">やる夫で学ぶ高速メモリ I/O【全10章】</span>
      </a>
      <span class="edition-pill">OPEN EDITION</span>
    </div>
    <div class="topbar-actions">
      {all_btn}
      <button id="icon-toggle" class="btn" title="アイコン表示切替（ドット絵 / イラスト / AAのみ）">👾 ドット</button>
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
{mermaid_tag}{SHARED_JS}
</body>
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
        elif re.match(r'^第\d+章', title):
            chapters.append((title, sec_md))
        else:
            appendix_secs.append((title, sec_md))

    assert len(chapters) == 10, f"Expected 10 chapters, got {len(chapters)}"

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
    for idx, (ctitle, _) in enumerate(chapters, 1):
        fname = f"ch{idx:02d}.html"
        nav_pages.append((fname, clean_plain(ctitle), clean_plain(ctitle)))
    nav_pages.append(("appendix.html", "📊 比較表・卒業ドリル・参考文献", "全世代比較表・卒業ドリル・参考文献"))

    def make_multipage_sidebar(active_file):
        parts = ['<div class="sidebar-title">Chapters / 章別目次</div>']
        for fn, lbl, _ in nav_pages:
            cls = "toc-link active" if fn == active_file else "toc-link"
            parts.append(f'<a class="{cls}" href="{fn}">{html.escape(lbl)}</a>')
        parts.append('<hr class="sidebar-sep">')
        parts.append('<a class="toc-link" href="all.html">📄 全章まとめ表示（検索用）</a>')
        return "\n".join(parts)

    pages_raw = {}

    # 1. Cover page: index.html
    pre_html, _ = parse_markdown(preamble_md)
    road_html, _ = parse_markdown(roadmap_sec[1]) if roadmap_sec else ("", [])

    cast_html = """
    <div class="cast-grid">
      <div class="cast-card yaruo">
        <img class="cast-icon icon-px" src="images/icon_yaruo_px.png" alt="やる夫" width="52" height="52">
        <img class="cast-icon icon-il" src="images/avatar_yaruo.png" alt="やる夫" width="52" height="52">
        <div>
          <div class="cast-title">やる夫 <code>（　＾ω＾）</code>（初学者）</div>
          <div class="cast-desc">デジタルの 0/1 と基本の Verilog しか知らない生徒役。読者の素朴な疑問を代弁して容赦なくツッコミを入れる。</div>
        </div>
      </div>
      <div class="cast-card yaranaio">
        <img class="cast-icon icon-px" src="images/icon_yaranaio_px.png" alt="やらない夫" width="52" height="52">
        <img class="cast-icon icon-il" src="images/avatar_yaranaio.png" alt="やらない夫" width="52" height="52">
        <div>
          <div class="cast-title">やらない夫 <code>（　´_ゝ`）</code>（高速 I/O 回路屋）</div>
          <div class="cast-desc">アナログ／ミックスドシグナルの現役解説役。波形・回路図・一次論文と歴史小話で物理の芯まで案内する。</div>
        </div>
      </div>
    </div>
    <div class="hero-actions">
      <a class="btn btn-primary" href="ch01.html">🚀 第 1 章から読み始める →</a>
      <a class="btn" href="appendix.html">📊 全世代比較表 ＆ 卒業ドリル</a>
      <a class="btn" href="all.html">📄 全章 1 ページで開く（Ctrl+F 検索）</a>
    </div>
    """

    cards = ['<h2 class="chapter-h2">各章メニュー（全 10 章 ＋ 付録）</h2><div class="chap-grid">']
    for idx, (ctitle, _) in enumerate(chapters, 1):
        fname = f"ch{idx:02d}.html"
        sub = format_inline(chap_summaries.get(idx, ""))
        cards.append(
            f'<a class="chap-card" href="{fname}">'
            f'<div class="chap-num">Chapter {idx:02d}</div>'
            f'<div class="chap-name">{format_inline(ctitle)}</div>'
            f'<div class="chap-sub">{sub}</div>'
            f'</a>'
        )
    cards.append(
        '<a class="chap-card" href="appendix.html">'
        '<div class="chap-num">Appendix</div>'
        '<div class="chap-name">全世代比較表・卒業実戦ドリル（全10問）・参考文献</div>'
        '<div class="chap-sub">DDR1〜HBM4 パラメータ一覧、折りたたみ解答付き実戦演習、JEDEC / IEEE 一次論文リスト</div>'
        '</a></div>'
    )

    index_main = pre_html + cast_html + road_html + "\n".join(cards)
    pages_raw["index.html"] = build_shell(
        "表紙・目次", make_multipage_sidebar("index.html"), index_main, "index.html", include_mermaid=True
    )

    # 2. Chapter pages: ch01.html .. ch10.html
    for idx, (ctitle, sec_md) in enumerate(chapters, 1):
        fname = f"ch{idx:02d}.html"
        ch_body, _ = parse_markdown(sec_md)
        crumb = f'<div class="breadcrumb"><a href="index.html">表紙・目次</a> <span>/</span> <span>第 {idx} 章</span></div>'
        prev_item = nav_pages[idx - 1]  # index.html for ch01, ch(k-1) for ch(k)
        next_item = nav_pages[idx + 1]  # ch(k+1) or appendix.html
        pager = build_pager(prev_item, next_item)
        pages_raw[fname] = build_shell(
            clean_plain(ctitle), make_multipage_sidebar(fname), crumb + ch_body + pager, fname, include_mermaid=False
        )

    # 3. Appendix page: appendix.html
    app_md = "\n\n---\n\n".join(sec_md for _, sec_md in appendix_secs)
    app_body, _ = parse_markdown(app_md)
    app_crumb = '<div class="breadcrumb"><a href="index.html">表紙・目次</a> <span>/</span> <span>付録（比較表・演習・参考文献）</span></div>'
    app_pager = build_pager(nav_pages[-2], None)
    pages_raw["appendix.html"] = build_shell(
        "比較表・卒業ドリル・参考文献", make_multipage_sidebar("appendix.html"), app_crumb + app_body + app_pager, "appendix.html", include_mermaid=False
    )

    # 4. Single-page complete edition: all.html
    all_body, all_toc = parse_markdown(raw_md)
    all_sidebar_parts = [
        '<div class="sidebar-title">All-in-One / 全章目次</div>',
        '<a class="toc-link" href="index.html">📚 章別ページ版へ戻る</a>',
        '<hr class="sidebar-sep">',
    ]
    for sid, t in all_toc:
        all_sidebar_parts.append(f'<a class="toc-link" href="#{sid}">{html.escape(t)}</a>')
    pages_raw["all.html"] = build_shell(
        "全章まとめ表示", "\n".join(all_sidebar_parts), all_body, "all.html", include_mermaid=True, body_class="all-page"
    )

    # Batch-render EVERY math expression across ALL 13 pages in ONE real KaTeX call!
    pages_rendered = batch_render_katex(pages_raw)

    # Verify every referenced local image exists
    all_imgs = set()
    for fn, content in pages_rendered.items():
        for im in re.findall(r'(?:src|href)="(images/[^"]+)"', content):
            all_imgs.add(im)
        open(os.path.join(SITE_DIR, fn), "w", encoding="utf-8").write(content)

    for im in sorted(all_imgs):
        full = os.path.join(SITE_DIR, im)
        assert os.path.exists(full), f"Missing image: {full}"

    print(f"Built {len(pages_rendered)} HTML pages, verified {len(all_imgs)} images & {len(_MATH_QUEUE)} SSR KaTeX expressions (0 errors)!")
    for fn in sorted(pages_rendered):
        print(f"  - {fn:15s}: {len(pages_rendered[fn])//1024:3d} KB")

if __name__ == "__main__":
    main()
