"""Server-side page shell for the React app.

The app is a client-rendered single page, so without this every URL returned
the same empty document: one generic <title>, no content, and a 200 for
addresses that do not exist. Link previews, crawlers that do not run scripts
and anyone on a slow connection saw nothing.

render(index_html, path, prospects) returns (html, status):
  * a per-route <title>, description, canonical and Open Graph tags
    (the same table the browser uses: src/lib/pageMeta.json);
  * a small readable fallback inside #root (React replaces it on mount) —
    the page's heading and summary, and for a player page his grade,
    success probability and projection;
  * 404 for an unknown address or an unknown player (the React app shows its
    not-found page).
Pure functions, no Flask import: tests/test_pages.py runs it offline.
"""
import html
import json
import os
import re

SITE = "DraftVision"
ORIGIN = "https://draft.jkrek.com"
_HERE = os.path.dirname(os.path.abspath(__file__))
_META_PATH = os.path.join(_HERE, "src", "lib", "pageMeta.json")

NOT_FOUND = ("Page not found",
             "This address does not match a DraftVision page. The board, predictions and the "
             "model's track record are one link away.")

# Routes the React router knows that carry no metadata of their own.
_OTHER_ROUTES = {"/edge", "/insights"}

_NAV = [("/leaderboard", "Model Board"), ("/big-board", "Big Board"), ("/predict", "Predict"),
        ("/compare", "Compare"), ("/mock-draft", "Mock Draft"), ("/draft-room", "AI Draft Room"),
        ("/team-needs", "Depth charts"),
        ("/futures", "Futures"), ("/backtest", "Backtest")]

_meta_cache = {"mtime": None, "meta": {}}


def page_meta() -> dict:
    """path -> [title, description]; reloaded when the JSON changes."""
    try:
        mtime = os.path.getmtime(_META_PATH)
        if mtime != _meta_cache["mtime"]:
            with open(_META_PATH, encoding="utf-8") as fh:
                _meta_cache["meta"] = json.load(fh)
            _meta_cache["mtime"] = mtime
    except (OSError, ValueError):
        pass
    return _meta_cache["meta"]


def player_slug(name, team) -> str:
    """Same slug as src/lib/edgeData.js playerSlug and dv_edge._player_slug."""
    s = f"{name or ''}-{team or ''}".lower()
    s = re.sub(r"\s+", "-", s)
    return re.sub(r"[^a-z0-9-]", "", s)


_slug_index = {"key": None, "index": {}}


def find_player(slug: str, prospects: list):
    """The prospect row for a /player/<slug> address, or None. The index is
    rebuilt only when the prospect list object changes (weekly reload)."""
    key = id(prospects)
    if _slug_index["key"] != key:
        index = {}
        for p in prospects or []:
            index.setdefault(player_slug(p.get("name"), p.get("team")), p)
        _slug_index["key"], _slug_index["index"] = key, index
        _slug_index["ref"] = prospects  # hold the list so its id cannot be reused
    return _slug_index["index"].get(slug)


def _fmt_prob(v):
    try:
        return f"{float(v):.1f}%"
    except (TypeError, ValueError):
        return None


def _player_page(p: dict):
    name = str(p.get("name") or "Prospect")
    pos, team = str(p.get("position") or ""), str(p.get("team") or "")
    prob, grade, proj = _fmt_prob(p.get("success_probability")), p.get("grade"), p.get("draft_grade")
    cls = p.get("draft_class")
    who = " · ".join(x for x in (pos, team) if x)
    title = f"{name} draft projection" + (f" — {who}" if who else "")
    facts = []
    if grade:
        facts.append(f"model grade {grade}")
    if prob:
        facts.append(f"{prob} NFL success probability")
    if proj:
        facts.append(f"projection: {proj}")
    if cls:
        facts.append(f"{cls} draft class")
    desc = f"{name}" + (f", {who}" if who else "") + (": " + ", ".join(facts) + "." if facts else ".")
    desc += " Graded weekly by the DraftVision model."
    rows = [("Position", pos), ("School", team), ("Model grade", grade),
            ("NFL success probability", prob), ("Projection", proj), ("Draft class", cls)]
    body = "<dl>" + "".join(
        f"<dt>{html.escape(k)}</dt><dd>{html.escape(str(v))}</dd>" for k, v in rows if v) + "</dl>"
    return title, desc, body


def _board_list(prospects: list, n: int = 25) -> str:
    items = []
    for p in (prospects or [])[:n]:
        name, team = p.get("name"), p.get("team")
        if not name:
            continue
        prob = _fmt_prob(p.get("success_probability"))
        label = " · ".join(str(x) for x in (p.get("position"), team, prob) if x)
        items.append(f'<li><a href="/player/{player_slug(name, team)}">{html.escape(str(name))}</a>'
                     f' <span>{html.escape(label)}</span></li>')
    return f"<ol>{''.join(items)}</ol>" if items else ""


def resolve(path: str, prospects: list):
    """-> (title, description, extra_body_html, status) for a request path."""
    path = "/" + (path or "").strip("/")
    meta = page_meta()
    if path in meta:
        title, desc = meta[path]
        extra = _board_list(prospects) if path in ("/", "/leaderboard") else ""
        return (title if path == "/" else f"{title} · {SITE}"), desc, extra, 200
    if path.startswith("/team-needs/") and "/team-needs" in meta:
        title, desc = meta["/team-needs"]
        return f"{title} · {SITE}", desc, "", 200
    if path.startswith("/player/"):
        p = find_player(path[len("/player/"):], prospects)
        if p:
            title, desc, body = _player_page(p)
            return f"{title} · {SITE}", desc, body, 200
        return (f"Player not found · {SITE}",
                "No graded prospect matches this link. The board may have been rebuilt since it was shared.",
                "", 404)
    if path in _OTHER_ROUTES:
        return SITE, meta.get("/", ["", ""])[1], "", 200
    return f"{NOT_FOUND[0]} · {SITE}", NOT_FOUND[1], "", 404


_SHELL_STYLE = (
    "<style>#dv-shell{max-width:720px;margin:0 auto;padding:96px 24px;"
    "font-family:Inter,system-ui,sans-serif;color:var(--color-neutral-400,#5B6470)}"
    "#dv-shell h1{font-size:28px;font-weight:500;line-height:1.2;margin:0 0 12px;"
    "color:var(--color-text,#16181D)}#dv-shell p{font-size:15px;line-height:1.6;margin:0 0 20px}"
    "#dv-shell nav a,#dv-shell li a{color:inherit;margin-right:14px}"
    "#dv-shell ol,#dv-shell dl{font-size:14px;line-height:1.9;padding-left:20px}"
    "#dv-shell dl{padding:0;display:grid;grid-template-columns:auto 1fr;gap:0 16px}"
    "#dv-shell dd{margin:0;color:var(--color-text,#16181D)}</style>"
)


def _set_tag(doc: str, pattern: str, replacement: str) -> str:
    out, n = re.subn(pattern, lambda _m: replacement, doc, count=1, flags=re.S)
    return out if n else doc.replace("</head>", f"    {replacement}\n  </head>", 1)


def render(index_html: str, path: str, prospects: list):
    """Fill the built index.html for one request path -> (html, status)."""
    title, desc, extra, status = resolve(path, prospects)
    t, d = html.escape(title, quote=True), html.escape(desc, quote=True)
    clean = "/" + (path or "").strip("/")
    url = ORIGIN + ("" if clean == "/" else clean)

    doc = index_html
    doc = _set_tag(doc, r"<title>.*?</title>", f"<title>{t}</title>")
    doc = _set_tag(doc, r'<meta\s+name="description"\s+content="[^"]*"\s*/?>',
                   f'<meta name="description" content="{d}"/>')
    doc = _set_tag(doc, r'<meta\s+property="og:title"\s+content="[^"]*"\s*/?>',
                   f'<meta property="og:title" content="{t}"/>')
    doc = _set_tag(doc, r'<meta\s+property="og:description"\s+content="[^"]*"\s*/?>',
                   f'<meta property="og:description" content="{d}"/>')
    head_extra = f'<meta property="og:url" content="{html.escape(url, quote=True)}"/>'
    if status == 200:
        head_extra += f'<link rel="canonical" href="{html.escape(url, quote=True)}"/>'
    else:
        head_extra += '<meta name="robots" content="noindex"/>'
    doc = doc.replace("</head>", head_extra + _SHELL_STYLE + "</head>", 1)

    heading = title.rsplit(f" · {SITE}", 1)[0]
    nav = "".join(f'<a href="{href}">{html.escape(label)}</a>' for href, label in _NAV)
    shell = (f'<div id="dv-shell"><h1>{html.escape(heading)}</h1><p>{html.escape(desc)}</p>'
             f'{extra}<nav aria-label="Pages">{nav}</nav></div>')
    doc = re.sub(r'<div id="root">\s*</div>', lambda _m: f'<div id="root">{shell}</div>', doc, count=1)
    return doc, status


def sitemap(base_xml: str, prospects: list, n: int = 400) -> str:
    """The static sitemap plus the top-n player pages."""
    seen, urls = set(), []
    for p in (prospects or [])[:n]:
        slug = player_slug(p.get("name"), p.get("team"))
        if slug and slug not in seen:
            seen.add(slug)
            urls.append(f"  <url><loc>{ORIGIN}/player/{slug}</loc><changefreq>weekly</changefreq></url>")
    if not urls or "</urlset>" not in base_xml:
        return base_xml
    return base_xml.replace("</urlset>", "\n".join(urls) + "\n</urlset>", 1)
