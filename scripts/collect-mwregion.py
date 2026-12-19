"""Collect upcoming car-show flyers from mwregion.com/comp_flyers.html."""
from __future__ import annotations

import html as htmlmod
import re
import urllib.parse
import urllib.request
from datetime import date, timedelta
from pathlib import Path

import fitz
from PIL import Image, ImageDraw, ImageFont

REPO = Path(__file__).resolve().parents[1]
WORK = REPO / "instagram-events" / "mwregion"
OUT_DIR = REPO / "instagram-events" / "mwregion-to-post"
LIST_URL = "https://www.mwregion.com/comp_flyers.html"
TODAY = date.today()
MAX_DATE = TODAY + timedelta(days=365)
UA = {"User-Agent": "Mozilla/5.0 MeetmapFlyerCollector/1.0"}
KEEP = re.compile(r"car show|concours|kids car show", re.I)
SKIP = re.compile(r"autocross|rallye|banquet|meeting|convention|fundraiser autocross", re.I)
LINK_RE = re.compile(
    r'href=["\'](https?://(?:www\.)?mwregion\.com/Flyers/[^"\']+\.pdf)["\'][^>]*>(.*?)</a>',
    re.I | re.S,
)
# flyer2026_09-20CS.pdf / flyer2026_04-11-12.pdf / flyer2026_10-31-11-01REV.pdf
DATE_RE = re.compile(
    r"flyer(20\d{2})_(\d{1,2})-(\d{1,2})(?:-\d{1,2}(?:-\d{1,2})?)?",
    re.I,
)


def slug(s: str, n: int = 40) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")
    return s[:n].strip("-") or "event"


def strip_tags(s: str) -> str:
    s = re.sub(r"<[^>]+>", " ", s)
    s = htmlmod.unescape(s).replace("\xa0", " ")
    return re.sub(r"\s+", " ", s).strip()


def fetch(url: str) -> bytes:
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=60) as resp:
        return resp.read()


def parse_events(raw: str) -> list[dict]:
    events = []
    seen = set()
    for url, text_html in LINK_RE.findall(raw):
        title = strip_tags(text_html)
        if SKIP.search(title) and not KEEP.search(title):
            continue
        if not KEEP.search(title):
            continue
        name = url.rstrip("/").split("/")[-1]
        m = DATE_RE.search(name)
        if not m:
            continue
        year, month, day = int(m.group(1)), int(m.group(2)), int(m.group(3))
        try:
            ev_date = date(year, month, day)
        except ValueError:
            continue
        if ev_date <= TODAY or ev_date > MAX_DATE:
            continue
        key = url.lower()
        if key in seen:
            continue
        seen.add(key)
        events.append(
            {
                "date": ev_date,
                "title": title,
                "url": url,
                "fname": name,
            }
        )
    events.sort(key=lambda e: (e["date"], e["title"]))
    return events


def to_jpeg(src: Path, dest: Path, banner: str) -> None:
    tmp = dest.with_suffix(".raw.jpg")
    doc = fitz.open(src)
    pix = doc[0].get_pixmap(matrix=fitz.Matrix(1.8, 1.8), alpha=False)
    pix.save(str(tmp))
    doc.close()
    img = Image.open(tmp).convert("RGB")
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
    tmp.unlink(missing_ok=True)


def main() -> None:
    WORK.mkdir(parents=True, exist_ok=True)
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    html_path = WORK / "comp_flyers.html"
    html_path.write_bytes(fetch(LIST_URL))
    raw = html_path.read_text(encoding="utf-8", errors="ignore")
    chosen = parse_events(raw)
    print(f"unique_upcoming={len(chosen)} window=<{MAX_DATE.isoformat()}")
    ok = 0
    for i, ev in enumerate(chosen, 1):
        out_name = f"mwr-{ev['date'].isoformat()}-{slug(ev['title'])}-flyer.jpg"
        dest = OUT_DIR / out_name
        if dest.exists() and dest.stat().st_size > 8000:
            print(f"SKIP exists {out_name}")
            ok += 1
            continue
        src = WORK / "src" / ev["fname"]
        src.parent.mkdir(exist_ok=True)
        try:
            if not src.exists() or src.stat().st_size < 2000:
                src.write_bytes(fetch(ev["url"]))
            banner = f"{ev['title'][:90]}  |  {ev['date'].strftime('%b %d, %Y')}  |  Midwest"
            to_jpeg(src, dest, banner)
            print(f"OK {i:02d}/{len(chosen)} {out_name} ({dest.stat().st_size})")
            ok += 1
        except Exception as e:
            print(f"FAIL {ev['fname']}: {e}")
    print(f"saved={ok} dir={OUT_DIR}")


if __name__ == "__main__":
    main()
