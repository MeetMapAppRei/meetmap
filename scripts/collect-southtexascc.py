"""Collect unique upcoming car-show flyers from southtexascc.com/schedule."""
from __future__ import annotations

import html as htmlmod
import re
import urllib.parse
import urllib.request
from datetime import date, timedelta
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

REPO = Path(__file__).resolve().parents[1]
WORK = REPO / "instagram-events" / "southtexascc"
OUT_DIR = REPO / "instagram-events" / "southtexascc-to-post"
LIST_URL = "https://southtexascc.com/schedule"
TODAY = date.today()
MAX_DATE = TODAY + timedelta(days=365)
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"}
MONTHS = {
    "january": 1,
    "february": 2,
    "march": 3,
    "april": 4,
    "may": 5,
    "june": 6,
    "july": 7,
    "august": 8,
    "september": 9,
    "october": 10,
    "november": 11,
    "december": 12,
}
SPLIT_RE = re.compile(
    r"(SATURDAY|SUNDAY|FRIDAY|THURSDAY|WEDNESDAY|MONDAY|TUESDAY)\s+"
    r"(NOVEMBER|DECEMBER|JANUARY|FEBRUARY|MARCH|APRIL|MAY|JUNE|JULY|AUGUST|SEPTEMBER|OCTOBER)\s+"
    r"(\d{1,2})(?:st|nd|rd|th)?",
    re.I,
)
RECURRING_RE = re.compile(
    r"\b(every|each)\s+(sunday|monday|tuesday|wednesday|thursday|friday|saturday|month)\b|"
    r"\b\d+(st|nd|rd|th)\s+(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b|"
    r"cruise-?in schedule",
    re.I,
)
SKIP_IMG = re.compile(r"transparent_placeholder|script\.js|\.js$", re.I)


def slug(s: str, n: int = 40) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")
    return s[:n].strip("-") or "event"


def clean_text(s: str) -> str:
    s = htmlmod.unescape(s).replace("\xa0", " ")
    return re.sub(r"\s+", " ", s).strip()


def fetch(url: str) -> bytes:
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=60) as resp:
        return resp.read()


def resolve_date(month_name: str, day: int) -> date | None:
    month = MONTHS.get(month_name.lower())
    if not month:
        return None
    year = TODAY.year
    try:
        d = date(year, month, day)
    except ValueError:
        return None
    if d < TODAY:
        try:
            d = date(year + 1, month, day)
        except ValueError:
            return None
    return d


def original_wsimg(url: str) -> str:
    if url.startswith("//"):
        url = "https:" + url
    return re.split(r"/:/", url, maxsplit=1)[0]


def pick_title_and_venue(texts: list[str]) -> tuple[str, str]:
    title = ""
    venue = ""
    scored: list[tuple[int, str]] = []
    for raw_t in texts:
        t = re.sub(
            r"\s*(Registration|Reg\.?)\b.*$",
            "",
            raw_t,
            flags=re.I,
        ).strip(" -:")
        if not t:
            continue
        low = t.lower()
        if re.search(
            r"entry fee|\$\d+|awards|judging|trophies|pre register|"
            r"free for spectators|register day of|all vehicles welcome|"
            r"best (?:paint|of show)|from classics|performance cars|"
            r"best interior|participants choice",
            low,
        ):
            continue
        if re.search(r"@|\.com|register online|no entry|top\s+\d+", low):
            continue
        is_venue = bool(
            re.search(
                r"\d{2,5}\s+\S+|boulevard|blvd|rd\.|road|street|ave|"
                r"high school|shrine|resort|tx\b|texas\b",
                low,
            )
        ) and not re.search(r"car show|coffee,\s*cars|toy drive|ultimate", low)
        if is_venue and not venue:
            venue = t
            continue
        score = 0
        if re.search(r"car show|cars?\s*&\s*coffee|toy drive|coffee,\s*cars", low):
            score += 6
        if re.search(r"annual|veterans|church|festival|ultimate", low):
            score += 4
        if re.search(r"downtown\s+\w+", low):
            score += 2
        if 10 <= len(t) <= 90:
            score += 1
        if score:
            scored.append((score, t))
    if scored:
        scored.sort(key=lambda x: (-x[0], len(x[1])))
        title = scored[0][1]
    if not title and venue:
        title = f"Car Show at {venue}"
    return title or "South Texas Car Show", venue


def parse_events(raw: str) -> list[dict]:
    # Only the dated car-show portion (before recurring cruise-in lists).
    cut = re.search(r"South Texas Cruise-in Schedule|Weekly Cruise-Ins", raw, re.I)
    if cut:
        raw = raw[: cut.start()]

    parts = SPLIT_RE.split(raw)
    events = []
    i = 1
    while i + 3 < len(parts):
        _dow, month, day_s, body = parts[i], parts[i + 1], parts[i + 2], parts[i + 3]
        i += 4
        # Truncate before recurring cruise-in blocks that follow a dated show.
        body = re.split(
            r"(?:1st|2nd|3rd|4th)\s+Sunday|Weekly Cruise|Cruise-in Schedule|"
            r"Every\s+Saturday|of Each Month|of the Month",
            body,
            maxsplit=1,
            flags=re.I,
        )[0]
        if RECURRING_RE.search(body[:800]):
            continue
        try:
            day = int(day_s)
        except ValueError:
            continue
        ev_date = resolve_date(month, day)
        if not ev_date or ev_date <= TODAY or ev_date > MAX_DATE:
            continue
        imgs = re.findall(r'data-srclazy="([^"]+)"', body, re.I)
        imgs = [original_wsimg(u) for u in imgs if "isteam/ip/" in u and not SKIP_IMG.search(u)]
        imgs = [u for u in imgs if u.lower().endswith((".jpg", ".jpeg", ".png", ".gif", ".webp"))]
        if not imgs:
            continue
        texts = [clean_text(t) for t in re.findall(r">([^<>]{8,120})</", body)]
        texts = [t for t in texts if t]
        title, venue = pick_title_and_venue(texts)
        url = imgs[0]
        fname = urllib.parse.unquote(url.rstrip("/").split("/")[-1])
        events.append(
            {
                "date": ev_date,
                "title": title,
                "venue": venue,
                "url": url,
                "fname": fname,
            }
        )

    seen = set()
    out = []
    for ev in events:
        key = ev["url"].lower()
        if key in seen:
            continue
        seen.add(key)
        out.append(ev)
    out.sort(key=lambda e: (e["date"], e["title"]))
    return out


def banner_jpeg(src: Path, dest: Path, banner: str) -> None:
    img = Image.open(src).convert("RGB")
    w, h = img.size
    max_w = 1600
    if w > max_w:
        nh = int(h * max_w / w)
        img = img.resize((max_w, nh), Image.Resampling.LANCZOS)
        w, h = img.size
    bh = max(64, int(h * 0.07))
    out = Image.new("RGB", (w, h + bh), (18, 18, 18))
    out.paste(img, (0, 0))
    draw = ImageDraw.Draw(out)
    try:
        font = ImageFont.truetype("segoeui.ttf", max(16, int(bh * 0.36)))
    except OSError:
        font = ImageFont.load_default()
    bbox = draw.textbbox((0, 0), banner, font=font)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    draw.text(((w - tw) / 2, h + (bh - th) / 2), banner, fill="white", font=font)
    out.save(dest, "JPEG", quality=85, optimize=True)


def main() -> None:
    WORK.mkdir(parents=True, exist_ok=True)
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    html_path = WORK / "schedule.html"
    html_path.write_bytes(fetch(LIST_URL))
    raw = html_path.read_text(encoding="utf-8", errors="ignore")
    chosen = parse_events(raw)
    print(f"unique_upcoming={len(chosen)}")
    ok = 0
    for i, ev in enumerate(chosen, 1):
        out_name = (
            f"stx-{ev['date'].isoformat()}-{slug(ev['title'], 40)}-flyer.jpg"
        )
        dest = OUT_DIR / out_name
        if dest.exists() and dest.stat().st_size > 8000:
            print(f"SKIP exists {out_name}")
            ok += 1
            continue
        safe = slug(Path(ev["fname"]).stem, 50) + Path(ev["fname"]).suffix.lower()
        src = WORK / "src" / safe
        src.parent.mkdir(exist_ok=True)
        try:
            if not src.exists() or src.stat().st_size < 2000:
                src.write_bytes(fetch(ev["url"]))
            loc = ev["venue"] or "Texas"
            banner = f"{ev['title'][:80]}  |  {ev['date'].strftime('%b %d, %Y')}  |  {loc[:60]}"
            banner_jpeg(src, dest, banner)
            print(f"OK {i:02d}/{len(chosen)} {out_name} ({dest.stat().st_size})")
            ok += 1
        except Exception as e:
            print(f"FAIL {ev['fname']}: {e}")
    print(f"saved={ok} dir={OUT_DIR}")


if __name__ == "__main__":
    main()
