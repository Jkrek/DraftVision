"""Early-access sign-ups: store them, show them to the owner, send one short
welcome email.

The /sign-up form used to answer "You're on the list" without sending the
name or address anywhere. This module is the list.

  POST   /api/signup              {name, email, role} -> {"ok": true}
  GET    /api/signups?key=…       owner only (ANALYTICS_KEY): counts + rows
  DELETE /api/signups?key=…&email= owner only: remove one address

Storage is the app database (Postgres in production, SQLite locally) through
the same get_conn/placeholder pair dv_analytics uses. Only name, address,
role and timestamps are kept — no IP, no user agent.

Email goes through Resend's HTTP API and is OFF until RESEND_API_KEY and
SIGNUP_FROM_EMAIL are set; without them a sign-up is still stored and shown
on /insights, it just gets no email. One welcome per address, ever: a repeat
submission of the same address changes nothing and sends nothing.

Environment:
  RESEND_API_KEY        Resend API key (sending access is enough)
  SIGNUP_FROM_EMAIL     e.g. "Jared at DraftVision <jared@mail.jkrek.com>" —
                        the domain must be verified in Resend
  SIGNUP_REPLY_TO       where replies go (default: the from address)
  SIGNUP_NOTIFY_EMAIL   optional: gets a one-line note for each new sign-up
  ANALYTICS_KEY         gate for the owner endpoints (same key as /insights)
"""
import hmac
import os
import re
import threading
from datetime import datetime, timezone

import requests
from flask import jsonify, request

RESEND_URL = "https://api.resend.com/emails"
SITE_URL = "https://draft.jkrek.com"
ROLES = {"fan", "analyst", "coach", "media", "dev"}
SOURCES = {"form", "signin"}   # the /sign-up form, or a first sign-in (AuthButton.js)
MAX_NAME, MAX_EMAIL = 80, 254
_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]{2,}$")

_get_conn = None
_placeholder = None
_use_postgres = False


def _now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S")


def _init_schema() -> None:
    conn = _get_conn()
    try:
        cur = conn.cursor()
        id_col = ("id SERIAL PRIMARY KEY" if _use_postgres
                  else "id INTEGER PRIMARY KEY AUTOINCREMENT")
        cur.execute(
            f"""
            CREATE TABLE IF NOT EXISTS signups (
                {id_col},
                email TEXT NOT NULL UNIQUE,
                name TEXT,
                role TEXT,
                created_at TEXT,
                welcome_sent_at TEXT,
                welcome_error TEXT
            )
            """
        )
        conn.commit()
        # Additive column (2026-12): how the person joined — 'form' or 'signin'.
        try:
            if _use_postgres:
                cur.execute("ALTER TABLE signups ADD COLUMN IF NOT EXISTS source TEXT")
            else:
                cur.execute("ALTER TABLE signups ADD COLUMN source TEXT")
            conn.commit()
        except Exception:
            conn.rollback()  # SQLite: column already exists
    finally:
        conn.close()


# ── Validation ────────────────────────────────────────────────────────────────
def clean(payload) -> tuple:
    """-> ((name, email, role, source), None) or (None, message)."""
    if not isinstance(payload, dict):
        return None, "Send a name and an email address."
    name = " ".join(str(payload.get("name") or "").split())[:MAX_NAME]
    email = str(payload.get("email") or "").strip().lower()
    role = str(payload.get("role") or "fan").strip().lower()
    if not name:
        return None, "Enter your name."
    if len(email) > MAX_EMAIL or not _EMAIL_RE.match(email):
        return None, "Enter a valid email address."
    if role not in ROLES:
        role = "fan"
    source = str(payload.get("source") or "form").strip().lower()
    if source not in SOURCES:
        source = "form"
    return (name, email, role, source), None


# ── Storage ───────────────────────────────────────────────────────────────────
def add(name: str, email: str, role: str, source: str = "form") -> bool:
    """Insert one sign-up. True if the address is new, False if it was
    already on the list (nothing is changed in that case)."""
    ph = _placeholder()
    conn = _get_conn()
    try:
        cur = conn.cursor()
        cur.execute(f"SELECT 1 FROM signups WHERE email = {ph}", (email,))
        if cur.fetchone():
            return False
        try:
            cur.execute(
                f"INSERT INTO signups (email, name, role, source, created_at) "
                f"VALUES ({ph}, {ph}, {ph}, {ph}, {ph})",
                (email, name, role, source, _now_iso()),
            )
            conn.commit()
        except Exception:
            conn.rollback()   # lost a race with the same address: it is on the list
            return False
        return True
    finally:
        conn.close()


def _mark_welcome(email: str, error) -> None:
    ph = _placeholder()
    conn = _get_conn()
    try:
        cur = conn.cursor()
        if error:
            cur.execute(f"UPDATE signups SET welcome_error = {ph} WHERE email = {ph}",
                        (str(error)[:300], email))
        else:
            cur.execute(f"UPDATE signups SET welcome_sent_at = {ph}, welcome_error = NULL "
                        f"WHERE email = {ph}", (_now_iso(), email))
        conn.commit()
    finally:
        conn.close()


def listing(limit: int = 500) -> dict:
    ph = _placeholder()
    conn = _get_conn()
    try:
        cur = conn.cursor()
        cur.execute("SELECT COUNT(*) FROM signups")
        total = int(cur.fetchone()[0])
        cur.execute("SELECT COUNT(*) FROM signups WHERE welcome_sent_at IS NOT NULL")
        emailed = int(cur.fetchone()[0])
        cur.execute(
            "SELECT email, name, role, source, created_at, welcome_sent_at, welcome_error "
            f"FROM signups ORDER BY created_at DESC, id DESC LIMIT {ph}", (int(limit),))
        cols = ("email", "name", "role", "source", "created_at", "welcome_sent_at", "welcome_error")
        rows = [dict(zip(cols, r)) for r in cur.fetchall()]
    finally:
        conn.close()
    return {"total": total, "emailed": emailed, "email_configured": email_configured(), "signups": rows}


def remove(email: str) -> bool:
    ph = _placeholder()
    conn = _get_conn()
    try:
        cur = conn.cursor()
        cur.execute(f"DELETE FROM signups WHERE email = {ph}", (str(email or "").strip().lower(),))
        deleted = cur.rowcount > 0
        conn.commit()
        return deleted
    finally:
        conn.close()


# ── Email ─────────────────────────────────────────────────────────────────────
def email_configured() -> bool:
    return bool(os.getenv("RESEND_API_KEY", "").strip() and os.getenv("SIGNUP_FROM_EMAIL", "").strip())


def welcome_message(name: str) -> tuple:
    """-> (subject, plain-text body). Short on purpose: two asks, one reply."""
    first = (name or "").split(" ")[0] or "there"
    subject = "You're on the DraftVision list. One quick ask"
    body = (
        f"Hi {first},\n\n"
        "Thanks for signing up for DraftVision. Two things would help me most:\n\n"
        f"1. Run one player through the model: {SITE_URL}/predict\n"
        "2. Reply to this email with one thing that confused you, or one thing you want next.\n\n"
        "I read every reply, and I'll write again when there is a new feature to test.\n\n"
        "Jared\n\n"
        f"You are getting this because you signed up at {SITE_URL.split('//')[1]}. "
        "Reply \"remove\" and I will delete your address.\n"
    )
    return subject, body


def _post_email(to: str, subject: str, text: str, idempotency_key: str):
    """Send one plain-text email through Resend. Returns None on success or
    an error string. Never raises."""
    key = os.getenv("RESEND_API_KEY", "").strip()
    sender = os.getenv("SIGNUP_FROM_EMAIL", "").strip()
    if not (key and sender):
        return "email not configured"
    body = {"from": sender, "to": [to], "subject": subject, "text": text}
    reply_to = os.getenv("SIGNUP_REPLY_TO", "").strip()
    if reply_to:
        body["reply_to"] = reply_to
    try:
        resp = requests.post(
            RESEND_URL, json=body, timeout=10,
            headers={"Authorization": f"Bearer {key}", "Idempotency-Key": idempotency_key[:256]},
        )
    except requests.RequestException as exc:
        return f"request failed: {exc.__class__.__name__}"
    if 200 <= resp.status_code < 300:
        return None
    return f"HTTP {resp.status_code}: {resp.text[:200]}"


def send_welcome(name: str, email: str, role: str, post=None, source: str = "form") -> None:
    """Welcome the new address, then tell the owner. Runs off the request
    thread; every failure is recorded on the row, never raised."""
    post = post or _post_email
    if not email_configured():
        return
    subject, text = welcome_message(name)
    error = post(email, subject, text, f"dv-welcome-{email}")
    try:
        _mark_welcome(email, error)
    except Exception as exc:
        print(f"[dv_signups] could not record welcome state: {exc}")
    owner = os.getenv("SIGNUP_NOTIFY_EMAIL", "").strip()
    if owner:
        how = "signed in for the first time on" if source == "signin" else "signed up for"
        note = (f"{name} <{email}> ({role}) just {how} DraftVision.\n"
                f"Welcome email: {'failed: ' + error if error else 'sent'}.\n\n"
                f"Full list: {SITE_URL}/insights\n")
        post(owner, f"DraftVision sign-up: {name}", note, f"dv-notify-{email}")


# ── Routes ────────────────────────────────────────────────────────────────────
def _owner_ok() -> bool:
    configured = os.getenv("ANALYTICS_KEY", "").strip()
    supplied = request.args.get("key") or request.headers.get("X-Analytics-Key") or ""
    return bool(configured) and hmac.compare_digest(supplied.encode(), configured.encode())


def _signup():
    payload = request.get_json(silent=True) or {}
    # Honeypot: a field no person sees or fills. Bots that fill every input
    # get the normal answer and are not stored.
    if str(payload.get("website") or "").strip():
        return jsonify({"ok": True})
    cleaned, error = clean(payload)
    if error:
        return jsonify({"ok": False, "error": error}), 400
    name, email, role, source = cleaned
    try:
        is_new = add(name, email, role, source)
    except Exception as exc:
        print(f"[dv_signups] store failed: {exc}")
        return jsonify({"ok": False, "error": "Could not save your sign-up. Try again in a minute."}), 503
    if is_new:
        threading.Thread(target=send_welcome, args=(name, email, role),
                         kwargs={"source": source},
                         name="dv-signup-welcome", daemon=True).start()
    # Same answer whether or not the address was already listed, so the form
    # cannot be used to test who has signed up.
    return jsonify({"ok": True})


def _signups_admin():
    if not _owner_ok():
        return jsonify({"error": "not found"}), 404   # invisible without the key
    if request.method == "DELETE":
        return jsonify({"ok": True, "deleted": remove(request.args.get("email") or "")})
    return jsonify(listing())


def init_app(app, get_conn, placeholder, use_postgres) -> None:
    global _get_conn, _placeholder, _use_postgres
    _get_conn, _placeholder, _use_postgres = get_conn, placeholder, use_postgres
    try:
        _init_schema()
    except Exception as exc:
        print(f"[dv_signups] schema init failed: {exc}")
    app.add_url_rule("/api/signup", "dv_signup", _signup, methods=["POST"])
    app.add_url_rule("/api/signups", "dv_signups_admin", _signups_admin, methods=["GET", "DELETE"])
    print(f"[dv_signups] initialized (welcome email {'on' if email_configured() else 'off'})")
