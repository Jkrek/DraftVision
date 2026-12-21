"""Early-access sign-ups (dv_signups): validation, one row and one welcome
per address, owner-only listing and removal. SQLite in a temp file, a fake
mail sender — no network."""
import os
import sqlite3
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from flask import Flask

import dv_signups as su

_ENV = ("RESEND_API_KEY", "SIGNUP_FROM_EMAIL", "SIGNUP_REPLY_TO", "SIGNUP_NOTIFY_EMAIL", "ANALYTICS_KEY")


def _app():
    for k in _ENV:
        os.environ.pop(k, None)
    path = os.path.join(tempfile.mkdtemp(), "signups.db")
    app = Flask(__name__)
    su.init_app(app, get_conn=lambda: sqlite3.connect(path), placeholder=lambda: "?", use_postgres=False)
    return app.test_client()


def test_clean_accepts_a_normal_signup_and_normalises_it():
    ok, err = su.clean({"name": "  Ada   Quick ", "email": " Ada@Example.COM ", "role": "coach"})
    assert err is None and ok == ("Ada Quick", "ada@example.com", "coach", "form")
    assert su.clean({"name": "A", "email": "a@b.co", "role": "wizard"})[0][2] == "fan"
    assert su.clean({"name": "A", "email": "a@b.co", "source": "signin"})[0][3] == "signin"
    assert su.clean({"name": "A", "email": "a@b.co", "source": "other"})[0][3] == "form"


def test_clean_rejects_missing_name_and_bad_addresses():
    assert su.clean({"name": "", "email": "a@b.co"})[1]
    for bad in ("", "nope", "a@b", "a b@c.com", "@c.com", "x" * 250 + "@c.com"):
        assert su.clean({"name": "A", "email": bad})[1], bad
    assert su.clean(["not", "a", "dict"])[1]


def test_signup_is_stored_once_and_answers_the_same_both_times():
    c = _app()
    first = c.post("/api/signup", json={"name": "Ada Quick", "email": "ada@example.com", "role": "analyst"})
    again = c.post("/api/signup", json={"name": "Someone Else", "email": "ADA@example.com", "role": "fan"})
    assert first.status_code == again.status_code == 200
    assert first.get_json() == again.get_json() == {"ok": True}
    data = su.listing()
    assert data["total"] == 1 and data["emailed"] == 0 and data["email_configured"] is False
    assert data["signups"][0]["name"] == "Ada Quick" and data["signups"][0]["role"] == "analyst"


def test_first_sign_in_joins_the_same_list_and_a_later_form_signup_is_a_repeat():
    c = _app()
    assert c.post("/api/signup", json={"name": "Ada Quick", "email": "ada@example.com",
                                       "source": "signin"}).get_json() == {"ok": True}
    assert c.post("/api/signup", json={"name": "Ada", "email": "ada@example.com"}).get_json() == {"ok": True}
    data = su.listing()
    assert data["total"] == 1 and data["signups"][0]["source"] == "signin"


def test_bad_input_is_a_400_with_a_message_and_stores_nothing():
    c = _app()
    r = c.post("/api/signup", json={"name": "Ada", "email": "not-an-address"})
    assert r.status_code == 400 and r.get_json()["ok"] is False and r.get_json()["error"]
    assert su.listing()["total"] == 0


def test_honeypot_submission_is_accepted_but_not_stored():
    c = _app()
    r = c.post("/api/signup", json={"name": "Bot", "email": "bot@example.com", "website": "http://spam"})
    assert r.status_code == 200 and r.get_json() == {"ok": True}
    assert su.listing()["total"] == 0


def test_owner_endpoints_are_invisible_without_the_key():
    c = _app()
    assert c.get("/api/signups").status_code == 404           # no key configured
    os.environ["ANALYTICS_KEY"] = "s3cret"
    try:
        assert c.get("/api/signups").status_code == 404
        assert c.get("/api/signups?key=wrong").status_code == 404
        assert c.delete("/api/signups?key=wrong&email=a@b.co").status_code == 404
        c.post("/api/signup", json={"name": "Ada", "email": "ada@example.com"})
        got = c.get("/api/signups?key=s3cret").get_json()
        assert got["total"] == 1 and got["signups"][0]["email"] == "ada@example.com"
        gone = c.delete("/api/signups?key=s3cret&email=Ada@example.com").get_json()
        assert gone == {"ok": True, "deleted": True}
        assert c.get("/api/signups", headers={"X-Analytics-Key": "s3cret"}).get_json()["total"] == 0
    finally:
        os.environ.pop("ANALYTICS_KEY", None)


def test_welcome_is_sent_once_recorded_and_the_owner_is_told():
    _app()
    os.environ.update({"RESEND_API_KEY": "re_test", "SIGNUP_FROM_EMAIL": "Jared <j@mail.example.com>",
                       "SIGNUP_NOTIFY_EMAIL": "owner@example.com"})
    sent = []
    try:
        assert su.add("Ada Quick", "ada@example.com", "fan") is True
        assert su.add("Ada Quick", "ada@example.com", "fan") is False
        su.send_welcome("Ada Quick", "ada@example.com", "fan",
                        post=lambda to, subject, text, key: sent.append((to, subject, text, key)))
        assert [m[0] for m in sent] == ["ada@example.com", "owner@example.com"]
        to, subject, text, key = sent[0]
        assert text.startswith("Hi Ada,") and "/predict" in text and 'Reply "remove"' in text
        assert len(text.split()) < 110, "the welcome email is meant to be short"
        assert key == "dv-welcome-ada@example.com"
        row = su.listing()["signups"][0]
        assert row["welcome_sent_at"] and row["welcome_error"] is None
    finally:
        for k in _ENV:
            os.environ.pop(k, None)


def test_a_failed_send_is_recorded_not_raised():
    _app()
    os.environ.update({"RESEND_API_KEY": "re_test", "SIGNUP_FROM_EMAIL": "Jared <j@mail.example.com>"})
    try:
        su.add("Ada", "ada@example.com", "fan")
        su.send_welcome("Ada", "ada@example.com", "fan", post=lambda *a: "HTTP 403: domain not verified")
        row = su.listing()["signups"][0]
        assert row["welcome_sent_at"] is None and "403" in row["welcome_error"]
    finally:
        for k in _ENV:
            os.environ.pop(k, None)


def test_no_email_is_attempted_until_it_is_configured():
    _app()
    su.add("Ada", "ada@example.com", "fan")
    su.send_welcome("Ada", "ada@example.com", "fan", post=lambda *a: (_ for _ in ()).throw(AssertionError("sent")))
    assert su._post_email("a@b.co", "s", "t", "k") == "email not configured"


if __name__ == "__main__":
    for name, fn in sorted(globals().items()):
        if name.startswith("test_") and callable(fn):
            fn()
            print(f"ok  {name}")
    print("all sign-up tests passed")
