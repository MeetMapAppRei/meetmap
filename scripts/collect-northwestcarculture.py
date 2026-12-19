"""Collect upcoming PNW flyers from northwestcarculture.com (Tribe Events API)."""
from __future__ import annotations

import html as htmlmod
import json
import re
import urllib.parse
import urllib.request
from datetime import date, timedelta
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

REPO = Path(__file__).resolve().parents[1]
WORK = REPO / "instagram-events" / "northwestcarculture"
OUT_DIR = REPO / "instagram-events" / "northwestcarculture-to-post"
API = "https://northwestcarculture.com/wp-json/tribe/events/v1/events"
TODAY = date.today()
MAX_DATE = TODAY + timedelta(days=365)
UA = {"User-Agent": "Mozilla/5.0 MeetmapFlyerCollector/1.0"}
PNW_STATE = re.compile(
    r"\b(WA|OR|ID|Washington|Oregon|Idaho)\b",
    re.I,
)
SKIP_REGION = re.compile(
    r"\b(BC|B\.C\.|Canada|Kentucky|California|Nevada|Mississippi|Utah|Pomona|Louisville|Reno)\b",
    re.I,
)
MEDIA_RE = re.compile(
    r"https://northwestcarculture\.com/wp-content/uploads/[^\s\"'<>]+\.(?:jpe?g|png|pdf)",
    re.I,
)
SIZE_SUFFIX = re.compile(r"-scaled(?=\.(?:jpe?g|png)$)|-\d{2,4}x\d{2,4}(?=\.(?:jpe?g|png)$)", re.I)


def slug(s: str, n: int = 40) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")
    return s[:n].strip("-") or "event"


def clean(s: str) -> str:
    s = htmlmod.unescape(s or "")
    s = re.sub(r"<[^>]+>", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def fetch(url: str) -> bytes:
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=60) as resp:
        return resp.read()


def fetch_json(url: str) -> dict:
    return json.loads(fetch(url).decode("utf-8", "replace"))


def prefer_full_url(url: str) -> str:
    return SIZE_SUFFIX.sub("", url)


def venue_blob(ev: dict) -> str:
    venue = ev.get("venue") or {}
    if not isinstance(venue, dict):
        return str(venue or "")
    parts = [
        venue.get("venue") or "",
        venue.get("address") or "",
        venue.get("city") or "",
        venue.get("state") or "",
        venue.get("zip") or "",
    ]
    return " ".join(clean(p) for p in parts if p)


def is_pnw_us(blob: str) -> bool:
    if not blob:
        return False
    if SKIP_REGION.search(blob) and not PNW_STATE.search(blob):
        return False
    # Explicit non-US Canada even if WA-like names appear
    if re.search(r"\b(BC|B\.C\.|Canada)\b", blob, re.I):
        return False
    return bool(PNW_STATE.search(blob))


def parse_events(payload: dict) -> list[dict]:
    events = []
    seen = set()
    for ev in payload.get("events") or []:
        title = clean(ev.get("title") or "")
        start = str(ev.get("start_date") or "")[:10]
        try:
            y, m, d = [int(x) for x in start.split("-")]
            ev_date = date(y, m, d)
        except ValueError:
            continue
        if ev_date <= TODAY or ev_date > MAX_DATE:
            continue
        blob = f"{title} {venue_blob(ev)}"
        if not is_pnw_us(blob):
            continue
        desc = ev.get("description") or ""
        media = MEDIA_RE.findall(desc)
        if not media:
            continue
        url = prefer_full_url(media[0])
        key = url.lower()
        if key in seen:
            continue
        seen.add(key)
        city = ""
        venue = ev.get("venue") or {}
        if isinstance(venue, dict):
            city = clean(venue.get("city") or "")
            if not city:
                # Often "Rathdrum, Idaho" is stuffed into venue name.
                city = clean(venue.get("venue") or "")
        events.append(
            {
                "date": ev_date,
                "title": title,
                "city": city or "Pacific Northwest",
                "url": url,
                "fname": urllib.parse.unquote(url.rstrip("/").split("/")[-1]),
            }
        )
    events.sort(key=lambda e: (e["date"], e["title"]))
    return events


def to_jpeg(src: Path, dest: Path, banner: str) -> None:
    tmp = dest.with_suffix(".raw.jpg")
    if src.suffix.lower() == ".pdf":
        import fitz

        doc = fitz.open(src)
        pix = doc[0].get_pixmap(matrix=fitz.Matrix(1.8, 1.8), alpha=False)
        pix.save(str(tmp))
        doc.close()
    else:
        Image.open(src).convert("RGB").save(tmp, "JPEG", quality=90)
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
    qs = urllib.parse.urlencode(
        {
            "per_page": 50,
            "start_date": TODAY.isoformat(),
            "end_date": MAX_DATE.isoformat(),
        }
    )
    url = f"{API}?{qs}"
    payload = fetch_json(url)
    (WORK / "events.json").write_text(json.dumps(payload, indent=2), encoding="utf-8")
    chosen = parse_events(payload)
    print(f"api_events={payload.get('total')} unique_upcoming={len(chosen)}")
    ok = 0
    for i, ev in enumerate(chosen, 1):
        out_name = (
            f"nwcc-{ev['date'].isoformat()}-{slug(ev['title'])}-flyer.jpg"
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
                try:
                    src.write_bytes(fetch(ev["url"]))
                except Exception:
                    # Prefer full-res URL; fall back to WordPress -scaled variant.
                    alt = re.sub(
                        r"(\.(?:jpe?g|png))$",
                        r"-scaled\1",
                        ev["url"],
                        flags=re.I,
                    )
                    if alt == ev["url"]:
                        raise
                    src.write_bytes(fetch(alt))
            banner = (
                f"{ev['title'][:80]}  |  {ev['date'].strftime('%b %d, %Y')}  |  "
                f"{ev['city'][:40]}"
            )
            to_jpeg(src, dest, banner)
            print(f"OK {i:02d}/{len(chosen)} {out_name} ({dest.stat().st_size})")
            ok += 1
        except Exception as e:
            print(f"FAIL {ev['fname']}: {e}")
    print(f"saved={ok} dir={OUT_DIR}")


if __name__ == "__main__":
    main()
