"""Collect unique upcoming flyers from coolcruiserscarclub.com/car-show-calendar/."""
from __future__ import annotations

import re
import urllib.request
from datetime import date, timedelta
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

REPO = Path(__file__).resolve().parents[1]
WORK = REPO / "instagram-events" / "coolcruisers"
OUT_DIR = REPO / "instagram-events" / "coolcruisers-to-post"
LIST_URL = "https://coolcruiserscarclub.com/car-show-calendar/"
TODAY = date.today()
MAX_DATE = TODAY + timedelta(days=365)
# Keep the UA short — longer Chrome UAs trigger schannel close_notify failures
# against this host when fetching via Windows curl.
UA = {
    "User-Agent": "Mozilla/5.0 MeetmapFlyerCollector/1.0",
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
    "Connection": "close",
}
MONTH_HEAD = re.compile(
    r"<h[1-4][^>]*>\s*(?:<[^>]+>\s*)*"
    r"(JANUARY|FEBRUARY|MARCH|APRIL|MAY|JUNE|JULY|AUGUST|SEPTEMBER|OCTOBER|NOVEMBER|DECEMBER)"
    r"\s+(20\d{2})",
    re.I,
)
IMG_RE = re.compile(
    r'(?:src|href)="(https://coolcruiserscarclub\.com/wp-content/uploads/\d{4}/\d{2}/[^"]+\.(?:jpe?g|png|pdf))"',
    re.I,
)
SIZE_SUFFIX = re.compile(r"-\d{2,4}x\d{2,4}(?=\.(?:jpe?g|png)$)", re.I)
SKIP_NAME = re.compile(r"(cool23|cropped-|site-icon|logo|c-c-red)", re.I)
# city-MMDDYY.jpg  e.g. carlinville-073127.jpg → 2027-07-31
DATE_IN_NAME = re.compile(r"(?:^|-)(\d{2})(\d{2})(\d{2})(?:-|\.|$)", re.I)


def slug(s: str, n: int = 40) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")
    return s[:n].strip("-") or "event"


def fetch(url: str) -> bytes:
    import shutil
    import subprocess
    import tempfile
    import time

    last_err: Exception | None = None
    curl = shutil.which("curl.exe") or shutil.which("curl")
    for attempt in range(4):
        if curl:
            tmp_path = Path(tempfile.mktemp(prefix="coolcruiser-", suffix=".bin"))
            try:
                # Temp path must not stay open on Windows or curl can't write it.
                subprocess.run(
                    [
                        curl,
                        "-fsSL",
                        "--max-time",
                        "60",
                        "-A",
                        UA["User-Agent"],
                        "-o",
                        str(tmp_path),
                        url,
                    ],
                    check=True,
                    capture_output=True,
                )
                data = tmp_path.read_bytes()
                if data:
                    return data
            except Exception as e:
                last_err = e
            finally:
                tmp_path.unlink(missing_ok=True)
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=60) as resp:
                return resp.read()
        except Exception as e:
            last_err = e
            time.sleep(1.2 * (attempt + 1))
    raise last_err or RuntimeError(f"fetch failed: {url}")


def canonical(url: str) -> str:
    name = url.split("/")[-1]
    name = SIZE_SUFFIX.sub("", name)
    return url.rsplit("/", 1)[0] + "/" + name


def parse_date_from_name(name: str, section_year: int | None) -> date | None:
    m = DATE_IN_NAME.search(Path(name).stem)
    if not m:
        return None
    mm, dd, yy = int(m.group(1)), int(m.group(2)), int(m.group(3))
    year = 2000 + yy if yy < 100 else yy
    # Prefer section year when it matches the 2-digit year
    if section_year and section_year % 100 == yy:
        year = section_year
    try:
        return date(year, mm, dd)
    except ValueError:
        return None


def parse_events(raw: str) -> list[dict]:
    heads = list(MONTH_HEAD.finditer(raw))
    events = []
    for idx, head in enumerate(heads):
        section_year = int(head.group(2))
        start = head.end()
        end = heads[idx + 1].start() if idx + 1 < len(heads) else len(raw)
        chunk = raw[start:end]
        for url in IMG_RE.findall(chunk):
            url = canonical(url.split()[0])
            name = url.split("/")[-1]
            if SKIP_NAME.search(name):
                continue
            if SIZE_SUFFIX.search(name):
                continue
            dt = parse_date_from_name(name, section_year)
            if not dt or dt <= TODAY or dt > MAX_DATE:
                continue
            stem = Path(name).stem
            city = re.sub(r"-?\d{6}$", "", stem).strip("-") or "event"
            events.append(
                {
                    "date": dt,
                    "url": url,
                    "fname": name,
                    "city": city,
                    "title": city.replace("-", " ").title(),
                }
            )
    # Also catch orphan flyer images outside month chunks (rare).
    if not events:
        for url in IMG_RE.findall(raw):
            url = canonical(url.split()[0])
            name = url.split("/")[-1]
            if SKIP_NAME.search(name) or SIZE_SUFFIX.search(name):
                continue
            dt = parse_date_from_name(name, None)
            if not dt or dt <= TODAY or dt > MAX_DATE:
                continue
            stem = Path(name).stem
            city = re.sub(r"-?\d{6}$", "", stem).strip("-") or "event"
            events.append(
                {
                    "date": dt,
                    "url": url,
                    "fname": name,
                    "city": city,
                    "title": city.replace("-", " ").title(),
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
    html_path = WORK / "car-show-calendar.html"
    html_path.write_bytes(fetch(LIST_URL))
    raw = html_path.read_text(encoding="utf-8", errors="ignore")
    chosen = parse_events(raw)
    print(f"unique_upcoming={len(chosen)}")
    ok = 0
    for i, ev in enumerate(chosen, 1):
        out_name = (
            f"cc-{ev['date'].isoformat()}-{slug(ev['city'])}-flyer.jpg"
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
            banner = f"{ev['title']}  |  {ev['date'].strftime('%b %d, %Y')}"
            to_jpeg(src, dest, banner)
            print(f"OK {i:02d}/{len(chosen)} {out_name} ({dest.stat().st_size})")
            ok += 1
        except Exception as e:
            print(f"FAIL {ev['fname']}: {e}")
    print(f"saved={ok} dir={OUT_DIR}")


if __name__ == "__main__":
    main()
