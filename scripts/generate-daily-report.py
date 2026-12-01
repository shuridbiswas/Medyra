#!/usr/bin/env python3
"""Render one PNG summarising today's development activity, and post it to Discord.

Reads only the GitHub REST API. No AI calls, no estimates: every number comes from
issues, pull requests, Actions runs, deployments or commit statuses. A metric that
cannot be read is rendered as "Not available" rather than guessed or zeroed.

Environment:
  GITHUB_TOKEN               read-only token (the Actions token is enough)
  GITHUB_REPOSITORY          "owner/repo"; defaults to shuridbiswas/Medyra
  DISCORD_WEBHOOK_DAILY      optional; without it the PNG is written and nothing is sent
  REPORT_TZ                  IANA zone, default America/Toronto
  REPORT_BRANCH              branch whose CI and deployments are reported, default dev
  REPORT_OUT                 output path, default daily-report.png
  REPORT_REQUIRE_LOCAL_HOUR  if set, exit without doing anything unless the local hour
                             matches. GitHub cron is UTC only, so the workflow fires at
                             both candidate UTC hours and this gate keeps the one that is
                             21:00 locally. Leave unset for manual runs.

Exit code is 0 unless the PNG itself could not be written. A Discord failure is logged
and ignored on purpose: a chat outage must not fail a build.
"""

from __future__ import annotations

import json
import mimetypes
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from PIL import Image, ImageDraw, ImageFont

API = "https://api.github.com"
UA = "medyra-daily-report"

# Brand palette, converted from the oklch tokens in src/app/globals.css. Keep in sync by
# hand: this script cannot read CSS custom properties.
INK = "#251616"
SAND = "#FBF2F3"
CLAY = "#EBA0A5"
MAROON_500 = "#C33D53"
MAROON_700 = "#821829"
MAROON_900 = "#271516"
BG = "#140C0D"  # darker than maroon-900, same hue family
PANEL = "#1F1213"
HAIRLINE = "#3A2225"
# Status colours. Not brand tokens: they exist so pass and fail are distinguishable at a
# glance, which the maroon ramp alone cannot do.
OK = "#5FA97E"
WARN = "#D9A14A"

W, H = 1080, 1350
PAD = 56

UNAVAILABLE = "Not available"


# --------------------------------------------------------------------------- GitHub


def _request(path: str, token: str) -> tuple[object | None, dict[str, str]]:
    """GET one API path. Returns (parsed body, headers) or (None, {}) on any failure."""
    url = path if path.startswith("http") else f"{API}{path}"
    headers = {
        "Accept": "application/vnd.github+json",
        "User-Agent": UA,
        "X-GitHub-Api-Version": "2022-11-28",
    }
    # An empty Bearer header is rejected outright, so send none. Unauthenticated reads
    # still work on a public repository, which is what makes local testing possible.
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(url, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            return json.loads(resp.read().decode("utf-8")), dict(resp.headers)
    except (urllib.error.URLError, urllib.error.HTTPError, ValueError, OSError) as exc:
        # Never print the URL with its query: it is harmless here, but keeping logs free
        # of request detail is the habit worth having.
        print(f"  api failed ({type(exc).__name__}) for {url.split('?')[0]}", file=sys.stderr)
        return None, {}


def _paged(path: str, token: str, max_pages: int = 5) -> list[dict] | None:
    """Follow Link rel=next up to max_pages. None means the first page failed."""
    out: list[dict] = []
    url = path
    for _ in range(max_pages):
        body, headers = _request(url, token)
        if body is None:
            return out or None
        if not isinstance(body, list):
            return None
        out.extend(body)
        link = headers.get("Link", "")
        nxt = None
        for part in link.split(","):
            if 'rel="next"' in part and "<" in part:
                nxt = part[part.index("<") + 1 : part.index(">")]
        if not nxt:
            break
        url = nxt
    return out


# ----------------------------------------------------------------------- collection


@dataclass
class Report:
    repo: str
    branch: str
    local_day: str
    tz_label: str
    done_today: int | None = None
    in_progress: int | None = None
    remaining: int | None = None
    total_tracked: int | None = None
    closed_all_time: int | None = None
    done_names: list[str] = field(default_factory=list)
    active_names: list[str] = field(default_factory=list)
    failed_runs: int | None = None
    failed_names: list[str] = field(default_factory=list)
    prs_awaiting: int | None = None
    blocked: int | None = None
    deploy_line: str = UNAVAILABLE

    @property
    def progress(self) -> float | None:
        if not self.total_tracked:
            return None
        return (self.closed_all_time or 0) / self.total_tracked


def short(title: str, limit: int = 40) -> str:
    title = " ".join(title.split())
    return title if len(title) <= limit else title[: limit - 1].rstrip() + "…"


def collect(repo: str, branch: str, token: str, day_start: datetime, day_end: datetime,
            local_day: str, tz_label: str) -> Report:
    r = Report(repo=repo, branch=branch, local_day=local_day, tz_label=tz_label)

    # Issues. The REST issues endpoint also returns pull requests, so they are filtered
    # out by the pull_request key; a PR is not a task on the board.
    open_issues = _paged(f"/repos/{repo}/issues?state=open&per_page=100", token)
    if open_issues is not None:
        issues = [i for i in open_issues if "pull_request" not in i]
        active = [i for i in issues if i.get("assignees")]
        r.in_progress = len(active)
        r.remaining = len(issues) - len(active)
        r.active_names = [short(i.get("title", "")) for i in active[:5]]
        r.blocked = sum(
            1
            for i in issues
            if any("blocked" in (lbl.get("name") or "").lower() for lbl in i.get("labels", []))
        )

    closed = _paged(
        f"/repos/{repo}/issues?state=closed&per_page=100&sort=updated&direction=desc", token
    )
    if closed is not None:
        closed_issues = [i for i in closed if "pull_request" not in i]
        r.closed_all_time = len(closed_issues)
        today = []
        for i in closed_issues:
            raw = i.get("closed_at")
            if not raw:
                continue
            when = datetime.fromisoformat(raw.replace("Z", "+00:00"))
            if day_start <= when < day_end:
                today.append(i)
        r.done_today = len(today)
        r.done_names = [short(i.get("title", "")) for i in today[:5]]
        if r.remaining is not None and r.in_progress is not None:
            r.total_tracked = r.in_progress + r.remaining + r.closed_all_time

    # Failed Actions runs on the reported branch, today.
    runs, _ = _request(
        f"/repos/{repo}/actions/runs?branch={urllib.parse.quote(branch)}&per_page=100", token
    )
    if isinstance(runs, dict) and isinstance(runs.get("workflow_runs"), list):
        failed = []
        for run in runs["workflow_runs"]:
            if run.get("conclusion") not in ("failure", "timed_out", "startup_failure"):
                continue
            raw = run.get("created_at")
            if not raw:
                continue
            when = datetime.fromisoformat(raw.replace("Z", "+00:00"))
            if day_start <= when < day_end:
                failed.append(run)
        r.failed_runs = len(failed)
        r.failed_names = [short(run.get("name", "workflow"), 28) for run in failed[:3]]

    # Open pull requests with no approving review.
    prs = _paged(f"/repos/{repo}/pulls?state=open&per_page=100", token)
    if prs is not None:
        waiting = 0
        for pr in prs:
            if pr.get("draft"):
                continue
            reviews = _paged(f"/repos/{repo}/pulls/{pr['number']}/reviews?per_page=100", token)
            if reviews is None:
                continue
            if not any(rev.get("state") == "APPROVED" for rev in reviews):
                waiting += 1
        r.prs_awaiting = waiting

    r.deploy_line = latest_deploy(repo, branch, token)
    return r


def latest_deploy(repo: str, branch: str, token: str) -> str:
    """Most recent successful deployment, by GitHub deployment or by commit status."""
    deployments = _paged(f"/repos/{repo}/deployments?per_page=20", token, max_pages=1)
    for dep in deployments or []:
        statuses = _paged(f"/repos/{repo}/deployments/{dep['id']}/statuses?per_page=10",
                          token, max_pages=1)
        for st in statuses or []:
            if st.get("state") == "success":
                env = dep.get("environment") or "deployment"
                when = (st.get("created_at") or "")[:10]
                return f"{env} · {when}" if when else env

    # Netlify also reports through commit statuses on the branch head.
    combined, _ = _request(
        f"/repos/{repo}/commits/{urllib.parse.quote(branch)}/status", token
    )
    if isinstance(combined, dict):
        for st in combined.get("statuses", []):
            ctx = (st.get("context") or "").lower()
            if "netlify" in ctx and st.get("state") == "success":
                when = (st.get("updated_at") or st.get("created_at") or "")[:10]
                return f"{st.get('context')} · {when}" if when else str(st.get("context"))
    return UNAVAILABLE


# -------------------------------------------------------------------------- drawing


def load_font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    """First usable TTF wins. The runner has DejaVu; Windows is for local testing.

    shortcut: the brand faces (Plus Jakarta Sans, Inter) are not installed on the
    runner, so the image is not typographically on-brand. Upgrade by committing a
    licensed TTF and naming it first here.
    """
    names = (
        [
            "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
            "C:/Windows/Fonts/segoeuib.ttf",
            "C:/Windows/Fonts/arialbd.ttf",
        ]
        if bold
        else [
            "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
            "C:/Windows/Fonts/segoeui.ttf",
            "C:/Windows/Fonts/arial.ttf",
        ]
    )
    for name in names:
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    print("  no TTF found, falling back to the bitmap font", file=sys.stderr)
    return ImageFont.load_default(size)


def num(value: int | None) -> str:
    return UNAVAILABLE if value is None else str(value)


def panel(d: ImageDraw.ImageDraw, box: tuple[int, int, int, int]) -> None:
    d.rounded_rectangle(box, radius=22, fill=PANEL, outline=HAIRLINE, width=1)


def render(r: Report, out: str) -> str:
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)

    f_mark = load_font(40, bold=True)
    f_h1 = load_font(34, bold=True)
    f_h2 = load_font(22, bold=True)
    f_big = load_font(82, bold=True)
    f_body = load_font(24)
    f_small = load_font(19)
    f_tiny = load_font(16)

    y = PAD
    d.text((PAD, y), "MEDYRA", font=f_mark, fill=SAND)
    d.text((PAD, y + 50), "Daily development report", font=f_h1, fill=CLAY)
    d.text((W - PAD, y + 8), r.local_day, font=f_body, fill=SAND, anchor="ra")
    d.text((W - PAD, y + 44), f"{r.tz_label} · {r.branch}", font=f_small, fill=CLAY, anchor="ra")
    y += 108
    d.line([(PAD, y), (W - PAD, y)], fill=MAROON_700, width=3)
    y += 34

    # Three headline counts.
    cols = [("DONE TODAY", num(r.done_today)), ("IN PROGRESS", num(r.in_progress)),
            ("REMAINING", num(r.remaining))]
    cw = (W - 2 * PAD - 2 * 16) // 3
    for i, (label, value) in enumerate(cols):
        x = PAD + i * (cw + 16)
        panel(d, (x, y, x + cw, y + 190))
        d.text((x + 24, y + 26), label, font=f_tiny, fill=CLAY)
        fnt = f_big if value != UNAVAILABLE else f_h2
        d.text((x + 24, y + 70), value, font=fnt, fill=SAND)
    y += 214

    # Overall progress.
    panel(d, (PAD, y, W - PAD, y + 132))
    d.text((PAD + 24, y + 24), "OVERALL PROGRESS", font=f_tiny, fill=CLAY)
    pct = r.progress
    if pct is None:
        d.text((PAD + 24, y + 62), UNAVAILABLE, font=f_h2, fill=SAND)
        d.text((PAD + 24, y + 96), "no tracked issues to measure", font=f_tiny, fill=CLAY)
    else:
        d.text((W - PAD - 24, y + 52), f"{round(pct * 100)}%", font=f_h1, fill=SAND, anchor="ra")
        d.text((PAD + 24, y + 58),
               f"{r.closed_all_time} of {r.total_tracked} issues closed", font=f_small, fill=SAND)
        bx0, bx1 = PAD + 24, W - PAD - 24
        by = y + 98
        d.rounded_rectangle((bx0, by, bx1, by + 18), radius=9, fill=HAIRLINE)
        fill_to = bx0 + int((bx1 - bx0) * max(0.0, min(1.0, pct)))
        if fill_to > bx0 + 2:
            d.rounded_rectangle((bx0, by, fill_to, by + 18), radius=9, fill=MAROON_500)
    y += 156

    # Two lists side by side.
    lw = (W - 2 * PAD - 16) // 2
    lh = 268
    for i, (title, items, empty) in enumerate(
        [("COMPLETED TODAY", r.done_names, "nothing closed today"),
         ("ACTIVE NOW", r.active_names, "nothing assigned")]
    ):
        x = PAD + i * (lw + 16)
        panel(d, (x, y, x + lw, y + lh))
        d.text((x + 24, y + 24), title, font=f_tiny, fill=CLAY)
        ly = y + 60
        if items:
            for name in items:
                d.ellipse((x + 24, ly + 9, x + 32, ly + 17), fill=MAROON_500)
                d.text((x + 44, ly), name, font=f_small, fill=SAND)
                ly += 38
        else:
            d.text((x + 24, ly), empty, font=f_small, fill=CLAY)
    y += lh + 24

    # Status strip.
    panel(d, (PAD, y, W - PAD, y + 196))
    d.text((PAD + 24, y + 24), "NEEDS ATTENTION", font=f_tiny, fill=CLAY)
    rows = [
        ("Failed builds and tests today", num(r.failed_runs),
         WARN if (r.failed_runs or 0) > 0 else OK),
        ("Pull requests awaiting your approval", num(r.prs_awaiting),
         WARN if (r.prs_awaiting or 0) > 0 else OK),
        ("Blocked tasks", num(r.blocked), WARN if (r.blocked or 0) > 0 else OK),
    ]
    ry = y + 62
    for label, value, colour in rows:
        d.text((PAD + 24, ry), label, font=f_small, fill=SAND)
        d.text((W - PAD - 24, ry), value, font=f_h2, fill=colour, anchor="ra")
        ry += 42
    if r.failed_names:
        d.text((PAD + 24, ry - 4), "failing: " + ", ".join(r.failed_names),
               font=f_tiny, fill=CLAY)
    y += 220

    # Latest deployment.
    panel(d, (PAD, y, W - PAD, y + 112))
    d.text((PAD + 24, y + 24), "LATEST SUCCESSFUL DEPLOY", font=f_tiny, fill=CLAY)
    d.text((PAD + 24, y + 58), r.deploy_line, font=f_body, fill=SAND)

    # Footer.
    d.line([(PAD, H - 92), (W - PAD, H - 92)], fill=HAIRLINE, width=1)
    d.text((PAD, H - 62), f"github.com/{r.repo}", font=f_small, fill=CLAY)
    d.text((W - PAD, H - 60),
           "Counts read from GitHub. No estimates.", font=f_tiny, fill=CLAY, anchor="ra")

    img.save(out, "PNG", optimize=True)
    return out


# -------------------------------------------------------------------------- Discord


def post_to_discord(webhook: str, png: str, caption: str) -> bool:
    boundary = uuid.uuid4().hex
    with open(png, "rb") as fh:
        blob = fh.read()
    ctype = mimetypes.guess_type(png)[0] or "image/png"
    parts: list[bytes] = []

    def field(name: str, value: str) -> None:
        parts.append(
            f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"\r\n\r\n'
            f"{value}\r\n".encode()
        )

    field("payload_json", json.dumps({"content": caption, "allowed_mentions": {"parse": []}}))
    parts.append(
        f'--{boundary}\r\nContent-Disposition: form-data; name="files[0]"; '
        f'filename="{os.path.basename(png)}"\r\nContent-Type: {ctype}\r\n\r\n'.encode()
    )
    parts.append(blob)
    parts.append(f"\r\n--{boundary}--\r\n".encode())

    req = urllib.request.Request(
        webhook,
        data=b"".join(parts),
        headers={
            "Content-Type": f"multipart/form-data; boundary={boundary}",
            "User-Agent": UA,
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            print(f"  discord accepted the report (HTTP {resp.status})")
            return True
    except (urllib.error.URLError, urllib.error.HTTPError, OSError) as exc:
        # The webhook URL is a secret. Report the class of failure and nothing else.
        status = getattr(exc, "code", "no response")
        print(f"  discord post failed ({status}); the image is still in the run artifacts",
              file=sys.stderr)
        return False


# ------------------------------------------------------------------------------ main


def main() -> int:
    repo = os.environ.get("GITHUB_REPOSITORY") or "shuridbiswas/Medyra"
    branch = os.environ.get("REPORT_BRANCH") or "dev"
    out = os.environ.get("REPORT_OUT") or "daily-report.png"
    tz_name = os.environ.get("REPORT_TZ") or "America/Toronto"
    token = os.environ.get("GITHUB_TOKEN") or ""

    tz = ZoneInfo(tz_name)
    now = datetime.now(tz)

    gate = os.environ.get("REPORT_REQUIRE_LOCAL_HOUR")
    if gate:
        if not gate.isdigit():
            print(f"REPORT_REQUIRE_LOCAL_HOUR is not a number: {gate!r}", file=sys.stderr)
            return 1
        if now.hour != int(gate):
            # Plain ASCII: this line is read in consoles that are not UTF-8.
            print(f"local time is {now:%H:%M %Z}, not {gate}:00 - skipping this run")
            return 0

    midnight = now.replace(hour=0, minute=0, second=0, microsecond=0)
    day_start = midnight.astimezone(ZoneInfo("UTC"))
    day_end = (midnight + timedelta(days=1)).astimezone(ZoneInfo("UTC"))
    local_day = now.strftime("%A %d %B %Y")
    tz_label = now.strftime("%Z")

    print(f"reporting {repo}@{branch} for {local_day} ({tz_label})")
    if not token:
        print("GITHUB_TOKEN is empty; falling back to unauthenticated reads, which work "
              "only on a public repository and are rate limited", file=sys.stderr)

    report = collect(repo, branch, token, day_start, day_end, local_day, tz_label)
    render(report, out)
    print(f"wrote {out}")

    webhook = os.environ.get("DISCORD_WEBHOOK_DAILY") or ""
    if not webhook:
        print("DISCORD_WEBHOOK_DAILY is not set; nothing was sent")
        return 0

    caption = (
        f"**Medyra · {local_day}**\n"
        f"Done today {num(report.done_today)} · in progress {num(report.in_progress)} · "
        f"remaining {num(report.remaining)}\n"
        f"<https://github.com/{repo}>"
    )
    post_to_discord(webhook, out, caption)
    return 0


if __name__ == "__main__":
    sys.exit(main())
