"""Server-side page shell (dv_pages): per-route titles, fallback content,
404s for unknown addresses, and the player sitemap. Offline — no Flask, no
models, no network."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import dv_pages as pg

INDEX = """<!doctype html><html lang="en"><head><meta charset="utf-8"/>
<meta name="description" content="generic"/>
<meta property="og:title" content="generic"/>
<meta property="og:description" content="generic"/>
<title>generic</title></head><body><noscript>x</noscript><div id="root"></div></body></html>"""

BOARD = [
    {"name": "Ada Quick", "team": "Texas Longhorns", "position": "QB", "draft_class": 2027,
     "grade": "A+", "success_probability": 80.04, "draft_grade": "Top 5 Pick"},
    {"name": "Cy <b>Rush</b>", "team": "Rice Owls", "position": "EDGE", "draft_class": 2028,
     "grade": "B", "success_probability": 30.0, "draft_grade": "3rd Round"},
]


def test_known_route_gets_its_own_title_and_description():
    doc, status = pg.render(INDEX, "backtest", BOARD)
    assert status == 200
    assert "<title>Backtest" in doc and "· DraftVision</title>" in doc
    assert 'content="generic"' not in doc
    assert '<link rel="canonical" href="https://draft.jkrek.com/backtest"/>' in doc


def test_home_title_has_no_suffix_and_lists_the_board():
    doc, status = pg.render(INDEX, "", BOARD)
    assert status == 200
    assert "<title>DraftVision — a machine-learned NFL draft board</title>" in doc
    assert '<a href="/player/ada-quick-texas-longhorns">Ada Quick</a>' in doc
    assert '<link rel="canonical" href="https://draft.jkrek.com"/>' in doc


def test_player_page_names_the_player():
    doc, status = pg.render(INDEX, "player/ada-quick-texas-longhorns", BOARD)
    assert status == 200
    assert "<title>Ada Quick draft projection — QB · Texas Longhorns · DraftVision</title>" in doc
    assert "80.0% NFL success probability" in doc
    assert "<dt>Model grade</dt><dd>A+</dd>" in doc


def test_player_text_is_escaped():
    doc, _ = pg.render(INDEX, "player/" + pg.player_slug("Cy <b>Rush</b>", "Rice Owls"), BOARD)
    assert "<b>Rush</b>" not in doc
    assert "Cy &lt;b&gt;Rush&lt;/b&gt;" in doc


def test_unknown_player_and_unknown_page_are_404_and_not_indexed():
    for path in ("player/nobody-here", "nope", "leaderboard/extra"):
        doc, status = pg.render(INDEX, path, BOARD)
        assert status == 404, path
        assert '<meta name="robots" content="noindex"/>' in doc
        assert "rel=\"canonical\"" not in doc


def test_router_only_routes_and_team_pages_are_200():
    for path in ("edge", "insights", "team-needs/CIN", "sign-up", "/futures/"):
        assert pg.render(INDEX, path, BOARD)[1] == 200, path


def test_fallback_sits_inside_root_for_react_to_replace():
    doc, _ = pg.render(INDEX, "futures", BOARD)
    assert '<div id="root"><div id="dv-shell"><h1>' in doc
    assert doc.count('id="dv-shell"') == 1


def test_slug_matches_the_frontend():
    assert pg.player_slug("A.J. Holmes Jr.", "Texas Tech Red Raiders") == "aj-holmes-jr-texas-tech-red-raiders"
    assert pg.player_slug("Trey'Dez Green", "LSU Tigers") == "treydez-green-lsu-tigers"


def test_every_route_in_the_metadata_has_a_title_and_a_description():
    meta = pg.page_meta()
    assert "/" in meta and "/sign-up" in meta
    for path, (title, desc) in meta.items():
        assert title and desc and len(desc) <= 200, path


def test_sitemap_adds_player_pages_once():
    base = '<?xml version="1.0"?>\n<urlset>\n  <url><loc>https://draft.jkrek.com/</loc></url>\n</urlset>'
    xml = pg.sitemap(base, BOARD + [BOARD[0]])
    assert xml.count("/player/ada-quick-texas-longhorns") == 1
    assert xml.count("<url>") == 3
    assert pg.sitemap("not a sitemap", BOARD) == "not a sitemap"


if __name__ == "__main__":
    for name, fn in sorted(globals().items()):
        if name.startswith("test_") and callable(fn):
            fn()
            print(f"ok  {name}")
    print("all page-shell tests passed")
