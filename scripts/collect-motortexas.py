"""Collect unique upcoming flyers from motortexas.com/flyers/."""
from __future__ import annotations

import html as htmlmod
import re
import urllib.parse
import urllib.request
from datetime import date, timedelta
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

REPO = Path(__file__).resolve().parents[1]
WORK = REPO / "instagram-events" / "motortexas"
OUT_DIR = REPO / "instagram-events" / "motortexas-to-post"
LIST_URL = "http://www.motortexas.com/flyers/"
IMG_BASE = "http://www.motortexas.com/images-events/"
TODAY = date.today()
MAX_DATE = TODAY + timedelta(days=365)
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"}
SKIP_NAME = re.compile(
    r"(monthly|generic|cruise-night|cruise_night|promo\.jpg$)",
    re.I,
)
BLOCK_RE = re.compile(
    r"<img\s+src=['\"]\.\./images-events/([^'\"]+)['\"][^>]*>\s*</a>\s*"
    r"<p[^>]*>\s*(.*?)<br\s*/?>\s*(\d{1,2}/\d{1,2}/20\d{2})\s*</p>",
    re.I | re.S,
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


def filename_ok(name: str, ev_year: int) -> bool:
    if SKIP_NAME.search(name):
        return False
    years = [int(y) for y in re.findall(r"(?:19|20)\d{2}", name)]
    if years and all(y < ev_year for y in years):
        return False
    return True


def parse_events(raw: str) -> list[dict]:
    events = []
    for fname, title_html, date_txt in BLOCK_RE.findall(raw):
        title = strip_tags(title_html)
        try:
            m, d, y = [int(x) for x in date_txt.split("/")]
            ev_date = date(y, m, d)
        except ValueError:
            continue
        if ev_date <= TODAY or ev_date > MAX_DATE:
            continue
        if not filename_ok(fname, ev_date.year):
            continue
        city = fname.split("-", 1)[0].replace("_", " ")
        events.append(
            {
                "date": ev_date,
                "title": title,
                "fname": fname,
                "city": city,
                "url": IMG_BASE + urllib.parse.quote(fname),
            }
        )
    # dedupe by image filename
    seen = set()
    out = []
    for ev in events:
        key = ev["fname"].lower()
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
    html_path = WORK / "flyers.html"
    html_path.write_bytes(fetch(LIST_URL))
    raw = html_path.read_text(encoding="utf-8", errors="ignore")
    chosen = parse_events(raw)
    print(f"unique_upcoming={len(chosen)}")
    ok = 0
    for i, ev in enumerate(chosen, 1):
        out_name = (
            f"mtx-{ev['date'].isoformat()}-{slug(ev['city'])}-"
            f"{slug(ev['title'], 36)}-flyer.jpg"
        )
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
            banner = (
                f"{ev['title'][:90]}  |  {ev['date'].strftime('%b %d, %Y')}  |  "
                f"{ev['city'].title()}, TX"
            )
            banner_jpeg(src, dest, banner)
            print(f"OK {i:02d}/{len(chosen)} {out_name} ({dest.stat().st_size})")
            ok += 1
        except Exception as e:
            print(f"FAIL {ev['fname']}: {e}")
    print(f"saved={ok} dir={OUT_DIR}")


if __name__ == "__main__":
    main()
