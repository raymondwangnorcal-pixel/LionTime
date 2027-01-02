#!/usr/bin/env python3
"""Scrape the seven LionHour library cards from their official hours sources."""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
import tempfile
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Callable, Optional
from zoneinfo import ZoneInfo

import requests
from bs4 import BeautifulSoup

BASE_URL = "https://hours.library.columbia.edu/locations"
BARNARD_HOLIDAY_URL = "https://library.barnard.edu/visit/hours"
EASTERN = ZoneInfo("America/New_York")
HEADERS = {"User-Agent": "LionHour/1.0 (Columbia University student project)"}

# These identifiers are deliberately independent. id joins scraped data to the
# existing frontend card; slug belongs to Columbia; venue_id belongs to LionHour.
DISPLAYED_LIBRARIES = [
    {"id": "butler_24", "slug": "butler-24", "venue_id": "butler", "name": "Butler Library"},
    {"id": "science_engineering", "slug": "science-engineering", "venue_id": "noco", "name": "NoCo Library"},
    {"id": "lehman", "slug": "lehman", "venue_id": "lehman", "name": "Lehman Social Sciences Library"},
    {"id": "business", "slug": "business", "venue_id": "uris", "name": "Uris Library"},
    {
        "id": "avery",
        "slug": "avery",
        "venue_id": "avery",
        "name": "Avery Library",
        "note": "Service desk closes 15 min before the library",
    },
    {"id": "math", "slug": "math", "venue_id": "math", "name": "Mathematics Library"},
    {
        "id": "barnard",
        "slug": "barnard",
        "venue_id": "milstein",
        "name": "Milstein Library",
        "holiday_url": BARNARD_HOLIDAY_URL,
        "note": "CU/BC ID swipe required; holiday closures come from Barnard Library",
    },
]
DISPLAYED_LIBRARY_IDS = {library["id"] for library in DISPLAYED_LIBRARIES}
EMBEDDED_FALLBACK_LIBRARY_IDS = {"lehman", "business"}
# Libraries whose published hours may run past midnight with any close time.
UNRESTRICTED_OVERNIGHT_LIBRARY_IDS = {"butler_24", "business"}
# Any other library may close after midnight, but only in the small hours
# (e.g. NoCo's 9 AM–3 AM midterm schedule). A close later than this that is at
# or before the opening time is a source error (DEC-0008's 9 PM–5 PM case).
LATE_NIGHT_CLOSE_LIMIT = "06:00"
EMBEDDED_FALLBACK_REASON = "unapproved-overnight-hours"
# Columbia's hours calendar sometimes publishes a 9 AM opening as 9 PM: a 9 AM–5 PM
# early-closure day as "9:00PM-5:00PM" (Lehman on 2026-08-20, Avery on 2026-11-02)
# and a regular 9 AM–11 PM day as "9:00PM-11:00PM" (Avery on 2026-12-17). No
# displayed library opens at 9 PM, so a 9 PM opening whose close falls between
# 9 AM and 9 PM (the inverted case) or later that evening (a two-hour sliver) is
# corrected to 9 AM for every displayed library. Any other inverted interval is
# still rejected.
MERIDIEM_ANOMALY = {"open": "21:00", "close": "17:00"}
MERIDIEM_CORRECTED_HOURS = {"open": "09:00", "close": "17:00"}
MERIDIEM_SLIP_OPEN = "21:00"
MERIDIEM_SLIP_CORRECTED_OPEN = "09:00"


def _correct_meridiem_slip(interval: Optional[dict[str, str]]) -> Optional[dict[str, str]]:
    if interval is None or interval.get("open") != MERIDIEM_SLIP_OPEN:
        return interval
    close = interval.get("close", "")
    if MERIDIEM_SLIP_CORRECTED_OPEN < close <= "24:00" and close != MERIDIEM_SLIP_OPEN:
        return {"open": MERIDIEM_SLIP_CORRECTED_OPEN, "close": close}
    return interval
LEHMAN_MERIDIEM_ANOMALY = MERIDIEM_ANOMALY
LEHMAN_CORRECTED_HOURS = MERIDIEM_CORRECTED_HOURS

MANIFEST_SCHEMA_VERSION = 1
FIXABLE_FAILURE_CODES = ("parse", "missing-content")
MAX_DETAIL_LENGTH = 400
MAX_EVIDENCE_BYTES = 8 * 1024 * 1024


class ScrapeManifest:
    """Per-source outcomes plus the raw page for failures (docs/automated-fix.md §3.1).

    Mirrors lib/scrape-manifest.js: one entry per source, evidence kept only for
    failures, written to SCRAPE_EVIDENCE_DIR (or an explicit directory) before the
    scraper decides its exit code. With no directory it is in-memory only.
    """

    def __init__(self, category: str = "library", directory: Optional[Path] = None, env: Optional[dict] = None):
        self.category = category
        self.directory = directory
        self.env = os.environ if env is None else env
        self.sources: list[dict] = []
        self._pending: list[tuple[str, bytes]] = []
        self.written: Optional[dict] = None

    @staticmethod
    def _detail(value) -> Optional[str]:
        if value is None:
            return None
        text = re.sub(r"[\r\n\t]+", " ", str(value)).strip()[:MAX_DETAIL_LENGTH]
        return text or None

    @staticmethod
    def _stem(source_id: str) -> str:
        return re.sub(r"-+", "-", re.sub(r"[^A-Za-z0-9_-]+", "-", str(source_id))).strip("-") or "source"

    def record(self, source_id: str, result: str, *, source_url: Optional[str] = None,
               failure_code: Optional[str] = None, detail=None, evidence: Optional[str] = None,
               extension: str = "html") -> dict:
        failed = result != "success"
        item = {
            "sourceId": str(source_id),
            "sourceUrl": source_url,
            "result": "failure" if failed else "success",
            "failureCode": (failure_code or "unexpected") if failed else None,
            "detail": self._detail(detail),
            "attemptedAt": datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z"),
            "evidencePath": None,
            "evidenceSha256": None,
            "evidenceBytes": None,
            "pagePath": None,
            "pageSha256": None,
        }
        if not failed and evidence:
            # Kept for the schedule-notice check (lib/schedule-notices.js, DEC-0104).
            data = evidence.encode("utf-8")
            if len(data) <= MAX_EVIDENCE_BYTES:
                item["pagePath"] = f"pages/{self._stem(item['sourceId'])}.{extension.lstrip('.')}"
                item["pageSha256"] = hashlib.sha256(data).hexdigest()
                if self.directory is not None:
                    self._pending.append((item["pagePath"], data))
        if failed and evidence:
            data = evidence.encode("utf-8")
            item["evidenceSha256"] = hashlib.sha256(data).hexdigest()
            item["evidenceBytes"] = len(data)
            if len(data) <= MAX_EVIDENCE_BYTES:
                filename = f"{self._stem(item['sourceId'])}.{extension.lstrip('.')}"
                item["evidencePath"] = filename
                if self.directory is not None:
                    self._pending.append((filename, data))
            else:
                item["detail"] = self._detail(f"{item['detail'] or ''} (evidence {len(data)} bytes exceeds capture limit; hash only)")
        self.sources.append(item)
        return item

    def to_dict(self) -> dict:
        failed = [item for item in self.sources if item["result"] == "failure"]
        attempt = self.env.get("GITHUB_RUN_ATTEMPT")
        return {
            "schemaVersion": MANIFEST_SCHEMA_VERSION,
            "category": self.category,
            "generated": datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z"),
            "commit": self.env.get("GITHUB_SHA") or None,
            "runId": self.env.get("GITHUB_RUN_ID") or None,
            "runAttempt": int(attempt) if attempt and attempt.isdigit() else None,
            "summary": {
                "total": len(self.sources),
                "succeeded": len(self.sources) - len(failed),
                "failed": len(failed),
                "fixable": [item["sourceId"] for item in failed if item["failureCode"] in FIXABLE_FAILURE_CODES],
            },
            "sources": [dict(item) for item in self.sources],
        }

    def write(self) -> dict:
        manifest = self.to_dict()
        if self.directory is not None:
            self.directory.mkdir(parents=True, exist_ok=True)
            for filename, data in self._pending:
                (self.directory / filename).parent.mkdir(parents=True, exist_ok=True)
                (self.directory / filename).write_bytes(data)
            self._pending.clear()
            (self.directory / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
        self.written = manifest
        return manifest


def manifest_from_env() -> ScrapeManifest:
    directory = os.environ.get("SCRAPE_EVIDENCE_DIR")
    return ScrapeManifest("library", Path(directory) if directory else None)


# The most recent fetch failure per slug, so scrape_library can name the reason in the
# manifest without changing the fetcher contract (fetchers return a soup or None).
_FETCH_FAILURES: dict[str, tuple[str, str]] = {}


def _classify_request_error(exc: Exception) -> str:
    if isinstance(exc, requests.Timeout):
        return "timeout"
    if isinstance(exc, requests.HTTPError):
        status = getattr(getattr(exc, "response", None), "status_code", None)
        return "challenge" if status in (403, 429) else "navigation"
    return "navigation"


TIME_RE = re.compile(r"^(\d{1,2}):(\d{2})\s*([AaPp][Mm])$")
RANGE_RE = re.compile(
    r"(\d{1,2}:\d{2}\s*[AaPp][Mm])\s*[-–—]\s*(\d{1,2}:\d{2}\s*[AaPp][Mm])"
)
ISO_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
CANONICAL_TIME_RE = re.compile(r"^(?:[01]\d|2[0-3]):[0-5]\d$")


class ScheduleParseError(ValueError):
    """Raised when source markup contains hours that are not understood."""


def parse_time(value: str) -> str:
    """Convert a 12-hour clock value to canonical 24-hour HH:MM."""
    match = TIME_RE.fullmatch(value.strip())
    if not match:
        raise ScheduleParseError(f"unrecognized time: {value!r}")
    hour, minute, meridiem = int(match.group(1)), int(match.group(2)), match.group(3).upper()
    if hour < 1 or hour > 12 or minute > 59:
        raise ScheduleParseError(f"invalid time: {value!r}")
    if meridiem == "AM":
        hour = 0 if hour == 12 else hour
    elif hour != 12:
        hour += 12
    return f"{hour:02d}:{minute:02d}"


def parse_hours_text(text: str) -> Optional[dict[str, str]]:
    """Parse hours text, distinguishing a real closure from a parse failure."""
    normalized = " ".join(text.split())
    if normalized.casefold() == "closed":
        return None
    if normalized.casefold() == "tbd":
        return None
    if re.match(r"(?i)open\s+24\s+hours", normalized):
        return {"open": "00:00", "close": "00:00"}
    match = RANGE_RE.search(normalized)
    if not match:
        raise ScheduleParseError(f"unrecognized hours text: {normalized!r}")
    return {"open": parse_time(match.group(1)), "close": parse_time(match.group(2))}


def apply_day_note(hours: dict[str, str], note: str) -> dict[str, str]:
    """Apply a cell note that moves an all-day opening.

    Butler on 2026-11-28 read "Open 24 hours on 11/28/2026" with the note "Building Open
    24 Hours Beginning 11AM": it reopened at 11 AM after Thanksgiving, but the note was
    ignored and the whole day showed as open from midnight. Only a 24-hour day with an
    explicit "beginning <time>" note is changed; every other note is left alone.
    """
    if hours != {"open": "00:00", "close": "00:00"}:
        return hours
    match = re.search(r"(?i)\bbeginning\s+(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*([AP])\.?\s*M\.?", " ".join(note.split()))
    if not match:
        return hours
    opening = parse_time(f"{match.group(1)}:{match.group(2) or '00'}{match.group(3).upper()}M")
    return {"open": opening, "close": "00:00"}


def fetch_library_page(slug: str, date_value: Optional[str] = None) -> Optional[BeautifulSoup]:
    url = f"{BASE_URL}/{slug}"
    if date_value:
        url = f"{url}?date={date_value}"
    try:
        response = requests.get(url, headers=HEADERS, timeout=20)
        response.raise_for_status()
    except requests.RequestException as exc:
        print(f"[ERROR] Failed to fetch {slug}: {exc}", file=sys.stderr)
        _FETCH_FAILURES[slug] = (_classify_request_error(exc), str(exc))
        return None
    _FETCH_FAILURES.pop(slug, None)
    return BeautifulSoup(response.text, "html.parser")


def fetch_barnard_holiday_page() -> Optional[BeautifulSoup]:
    try:
        response = requests.get(BARNARD_HOLIDAY_URL, headers=HEADERS, timeout=20)
        response.raise_for_status()
    except requests.RequestException as exc:
        print(f"[ERROR] Failed to fetch Barnard holiday hours: {exc}", file=sys.stderr)
        _FETCH_FAILURES["barnard-holiday"] = (_classify_request_error(exc), str(exc))
        return None
    _FETCH_FAILURES.pop("barnard-holiday", None)
    return BeautifulSoup(response.text, "html.parser")


def extract_schedule_from_page(soup: BeautifulSoup) -> dict[str, Optional[dict[str, str]]]:
    """Extract ISO-dated calendar cells from Columbia's location page."""
    schedule: dict[str, Optional[dict[str, str]]] = {}
    for cell in soup.select("td"):
        date_element = cell.select_one(".fulldate")
        date_value = date_element.get_text(strip=True) if date_element else cell.get("data-date")
        if not date_value or not ISO_DATE_RE.fullmatch(date_value):
            continue
        hours_element = cell.select_one(".day-hours")
        if hours_element is None:
            raise ScheduleParseError(f"{date_value}: missing .day-hours")
        hours = parse_hours_text(hours_element.get_text(" ", strip=True))
        note_element = cell.select_one(".day-note")
        if hours is not None and note_element is not None:
            hours = apply_day_note(hours, note_element.get_text(" ", strip=True))
        schedule[date_value] = hours
    if not schedule:
        raise ScheduleParseError("no dated calendar cells found")
    return schedule


def extract_barnard_holiday_closures(
    soup: BeautifulSoup,
    reference_date: datetime,
) -> set[str]:
    """Return exact ISO closure dates from Barnard's holiday table.

    A closure row never prints its year ("Monday, January 18"), so each row's year
    is the one that makes its stated weekday correct. The candidate years come
    from the schedule heading above the table when it names one ("Summer 2026
    Hours"). Barnard also posts headings with no year ("Intersession (January 4 -
    January 18)"); then the candidates are last year, this year and next year.
    Within three consecutive years a month, day and weekday match at most one, so
    a row still resolves to a single date, and a row whose weekday matches none
    is rejected as before. Last year is included so that a winter closure which
    began in December still resolves when the page is read in early January.
    """
    holiday_heading = next(
        (
            heading
            for heading in soup.find_all(["h2", "h3"])
            if re.search(
                r"\bUpcoming\s+Holidays\s+and\s+Library\s+Closures\b",
                heading.get_text(" ", strip=True),
                re.IGNORECASE,
            )
        ),
        None,
    )
    if holiday_heading is None:
        raise ScheduleParseError("Barnard holiday closure heading is missing")

    schedule_heading = holiday_heading.find_previous(["h2", "h3"])
    years = {
        int(value)
        for value in re.findall(r"\b20\d{2}\b", schedule_heading.get_text(" ", strip=True) if schedule_heading else "")
    }
    reference_year = reference_date.astimezone(EASTERN).year
    if not years:
        years = {reference_year - 1, reference_year, reference_year + 1}
    elif not any(abs(year - reference_year) <= 1 for year in years):
        raise ScheduleParseError("Barnard holiday closures are not bounded to the current schedule year")

    table = holiday_heading.find_next("table")
    if table is None:
        raise ScheduleParseError("Barnard holiday closure table is missing")
    headers = [cell.get_text(" ", strip=True).casefold() for cell in table.find_all("th")]
    if "library closed" not in headers:
        raise ScheduleParseError("Barnard holiday closure table identity is missing")

    _WEEKDAY = r"(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)"
    _MONTH = (
        r"(?:January|February|March|April|May|June|July|August|"
        r"September|October|November|December)"
    )
    same_month_re = re.compile(
        rf"({_WEEKDAY}),\s+({_MONTH})\s+(\d{{1,2}})"
        rf"(?:\s*[–—-]\s*(\d{{1,2}}))?$",
        re.IGNORECASE,
    )
    cross_month_re = re.compile(
        rf"({_WEEKDAY}),\s+({_MONTH})\s+(\d{{1,2}})"
        rf"\s*[–—-]\s*{_WEEKDAY},\s+({_MONTH})\s+(\d{{1,2}})$",
        re.IGNORECASE,
    )

    def _resolve_start(month_name: str, day: int, weekday: str) -> date:
        """Resolve the start date of a range using the weekday to disambiguate the year."""
        for year in sorted(years):
            try:
                candidate = datetime.strptime(f"{month_name} {day} {year}", "%B %d %Y").date()
            except ValueError:
                continue
            if candidate.strftime("%A").casefold() == weekday.casefold():
                return candidate
        raise ScheduleParseError(f"Barnard holiday weekday is ambiguous or incorrect for {month_name} {day}")

    closures: set[str] = set()
    for row in table.find_all("tr"):
        cells = row.find_all("td")
        if not cells:
            continue
        label = " ".join(cells[0].get_text(" ", strip=True).split())
        label = re.sub(r"[\u2010\u2011\u2012\u2013\u2014\u2015\u2212\uFE58\uFE63\uFF0D]", "-", label)
        label = label.encode("ascii", "ignore").decode("ascii")
        label = " ".join(label.split())
        m_same = same_month_re.fullmatch(label)
        m_cross = cross_month_re.fullmatch(label) if not m_same else None
        if m_same:
            weekday, month, day_start_s, day_end_s = m_same.groups()
            start = _resolve_start(month, int(day_start_s), weekday)
            for day_value in range(int(day_start_s), int(day_end_s or day_start_s) + 1):
                closures.add(start.replace(day=day_value).isoformat())
        elif m_cross:
            weekday, month_start, day_start_s, month_end, day_end_s = m_cross.groups()
            start = _resolve_start(month_start, int(day_start_s), weekday)
            end_year = start.year
            end = datetime.strptime(f"{month_end} {day_end_s} {end_year}", "%B %d %Y").date()
            if end < start:
                end = end.replace(year=end_year + 1)
            cursor = start
            while cursor <= end:
                closures.add(cursor.isoformat())
                cursor += timedelta(days=1)
        else:
            raise ScheduleParseError(f"unrecognized Barnard holiday date: {label!r}")
    return closures


def _sunday_on_or_before(value: date) -> date:
    return value - timedelta(days=(value.weekday() + 1) % 7)


def _week_block(date_hours: dict, start: date, label: str) -> dict:
    return {
        "label": label,
        "start": start.isoformat(),
        "end": (start + timedelta(days=6)).isoformat(),
        "hours": {
            str(index): date_hours.get((start + timedelta(days=index)).isoformat())
            for index in range(7)
        },
    }


def dates_to_weekly_schedule(date_hours: dict, reference_date: datetime) -> list[dict]:
    """Create exact Sunday–Saturday current and, when present, upcoming blocks."""
    if not date_hours:
        return []
    current_start = _sunday_on_or_before(reference_date.date())
    schedules = [_week_block(date_hours, current_start, "Current")]
    next_start = current_start + timedelta(days=7)
    next_dates = {(next_start + timedelta(days=index)).isoformat() for index in range(7)}
    if any(day in date_hours for day in next_dates):
        schedules.append(_week_block(date_hours, next_start, "Upcoming"))
    return schedules


def _normalize_known_source_anomalies(
    library_id: str,
    date_hours: dict[str, Optional[dict[str, str]]],
) -> dict[str, Optional[dict[str, str]]]:
    """Apply only explicitly approved corrections (a 9 AM opening published as 9 PM)."""
    if library_id not in DISPLAYED_LIBRARY_IDS:
        return date_hours
    return {
        date_value: _correct_meridiem_slip(interval)
        for date_value, interval in date_hours.items()
    }


def _fallback_entry(definition: dict, reference_date: datetime) -> dict:
    start = _sunday_on_or_before(reference_date.date())
    entry = {
        "id": definition["id"],
        "name": definition["name"],
        "url": f"{BASE_URL}/{definition['slug']}",
        "note": definition.get("note") or "Hours unavailable — check Columbia Libraries website",
        "temporarilyClosed": False,
        "schedules": [_week_block({}, start, "Unknown")],
        "scrapeFailed": True,
    }
    if definition.get("holiday_url"):
        entry["holidayUrl"] = definition["holiday_url"]
    return entry


def _embedded_fallback_entry(definition: dict) -> dict:
    """Tell clients to retain the checked-in schedule for a known source anomaly."""
    return {
        "id": definition["id"],
        "name": definition["name"],
        "url": f"{BASE_URL}/{definition['slug']}",
        "note": definition.get("note"),
        "temporarilyClosed": False,
        "useEmbeddedFallback": True,
        "fallbackReason": EMBEDDED_FALLBACK_REASON,
        "schedules": [],
    }


def is_approved_interval(library_id: str, interval: dict[str, str]) -> bool:
    """True unless the close is at or before the open in a way no library publishes."""
    close, opening = interval["close"], interval["open"]
    if close == "00:00" or close > opening:
        return True
    if library_id in UNRESTRICTED_OVERNIGHT_LIBRARY_IDS:
        return True
    return close <= LATE_NIGHT_CLOSE_LIMIT and close < opening


def _has_unapproved_overnight(library_id: str, schedules: list[dict]) -> bool:
    return any(
        interval is not None and not is_approved_interval(library_id, interval)
        for schedule in schedules
        for interval in schedule["hours"].values()
    )


def scrape_library(
    definition: dict,
    reference_date: datetime,
    fetcher: Callable = fetch_library_page,
    holiday_fetcher: Callable = fetch_barnard_holiday_page,
    manifest: Optional[ScrapeManifest] = None,
) -> dict:
    """Fetch and parse one configured library without publishing guessed hours.

    Every outcome — including the fallback entries that keep the payload publishable —
    is recorded in the manifest so a silent 6/7 run is still visible (R14).
    """
    manifest = manifest if manifest is not None else ScrapeManifest("library")
    source_id = definition["id"]
    source_url = f"{BASE_URL}/{definition['slug']}"

    def fail(code: str, detail: str, evidence: Optional[str] = None) -> dict:
        manifest.record(source_id, "failure", source_url=source_url, failure_code=code, detail=detail, evidence=evidence)
        return _fallback_entry(definition, reference_date)

    soup = fetcher(definition["slug"], reference_date.date().isoformat())
    if soup is None:
        code, detail = _FETCH_FAILURES.get(definition["slug"], ("navigation", "fetch returned nothing"))
        return fail(code, detail)
    page_html = str(soup)
    page_text = soup.get_text(" ", strip=True).casefold()
    temporarily_closed = any(
        phrase in page_text
        for phrase in ("currently closed", "temporarily closed", "closed for renovation", "closed for upgrades")
    )
    try:
        date_hours = extract_schedule_from_page(soup)
    except ScheduleParseError as exc:
        if not temporarily_closed:
            print(f"[ERROR] Failed to parse {definition['slug']}: {exc}", file=sys.stderr)
            return fail("parse", f"{definition['slug']}: {exc}", page_html)
        date_hours = {}
    date_hours = _normalize_known_source_anomalies(definition["id"], date_hours)
    if definition.get("holiday_url"):
        holiday_soup = holiday_fetcher()
        if holiday_soup is None:
            code, detail = _FETCH_FAILURES.get("barnard-holiday", ("navigation", "holiday fetch returned nothing"))
            manifest.record("barnard-holiday", "failure", source_url=definition["holiday_url"], failure_code=code, detail=detail)
            return fail(code, f"Barnard holiday source unavailable: {detail}")
        try:
            holiday_closures = extract_barnard_holiday_closures(holiday_soup, reference_date)
        except ScheduleParseError as exc:
            print(f"[ERROR] Failed to parse Barnard holiday hours: {exc}", file=sys.stderr)
            manifest.record("barnard-holiday", "failure", source_url=definition["holiday_url"],
                            failure_code="parse", detail=str(exc), evidence=str(holiday_soup))
            return fail("parse", f"Barnard holiday hours: {exc}")
        manifest.record("barnard-holiday", "success", source_url=definition["holiday_url"], evidence=str(holiday_soup))
        date_hours = {
            date_value: None if date_value in holiday_closures else interval
            for date_value, interval in date_hours.items()
        }
        # A closure date with no cell on the primary calendar page (e.g. the first
        # day of a week Columbia hasn't rendered yet) was silently dropped: it
        # never became a date_hours key, so dates_to_weekly_schedule saw nothing
        # for that week and skipped it, reading the closure notice right past it.
        for date_value in holiday_closures:
            date_hours.setdefault(date_value, None)
    if temporarily_closed and any(interval is not None for interval in date_hours.values()):
        # A closure phrase on a page whose calendar still lists open days is a
        # dated closure, not a temporary closure of the whole library: NoCo's
        # December 2026 calendar marks only Dec 22-23 "CLOSED FOR RENOVATION",
        # and treating the phrase as page-wide rejected every library snapshot
        # from Dec 5. The dated cells already read "Closed" for those days.
        temporarily_closed = False
    start = _sunday_on_or_before(reference_date.date())
    schedules = (
        [_week_block({}, start, "Temporarily Closed")]
        if temporarily_closed and not date_hours
        else dates_to_weekly_schedule(date_hours, reference_date)
    )
    if not schedules:
        return fail("missing-content", "page parsed but produced no weekly schedule", page_html)
    if (
        definition["id"] in EMBEDDED_FALLBACK_LIBRARY_IDS
        and _has_unapproved_overnight(definition["id"], schedules)
    ):
        manifest.record(source_id, "failure", source_url=source_url, failure_code="parse",
                        detail="unapproved overnight interval; embedded fallback schedule used", evidence=page_html)
        return _embedded_fallback_entry(definition)
    manifest.record(source_id, "success", source_url=source_url, evidence=page_html)
    entry = {
        "id": definition["id"],
        "name": definition["name"],
        "url": f"{BASE_URL}/{definition['slug']}",
        "note": definition.get("note"),
        "temporarilyClosed": temporarily_closed,
        "schedules": schedules,
    }
    if definition.get("holiday_url"):
        entry["holidayUrl"] = definition["holiday_url"]
    return entry


def build_payload(
    reference_date: datetime,
    fetcher: Callable = fetch_library_page,
    holiday_fetcher: Callable = fetch_barnard_holiday_page,
    manifest: Optional[ScrapeManifest] = None,
) -> dict:
    if reference_date.tzinfo is None:
        reference_date = reference_date.replace(tzinfo=EASTERN)
    reference_date = reference_date.astimezone(EASTERN)
    return {
        "schemaVersion": 1,
        "generated": reference_date.isoformat(timespec="seconds"),
        "generatedDisplay": reference_date.strftime("%B %-d, %Y at %-I:%M %p"),
        "libraries": [
            scrape_library(item, reference_date, fetcher, holiday_fetcher, manifest=manifest)
            for item in DISPLAYED_LIBRARIES
        ],
    }


def validate_publishable_payload(payload: object, required_ids: set[str]) -> list[str]:
    """Return validation errors; an empty list means the snapshot is safe to publish."""
    errors: list[str] = []
    if not isinstance(payload, dict):
        return ["payload must be an object"]
    if payload.get("schemaVersion") != 1:
        errors.append("schemaVersion must be 1")
    try:
        generated = datetime.fromisoformat(payload.get("generated", ""))
        if generated.tzinfo is None:
            raise ValueError
        generated_day = generated.astimezone(EASTERN).date()
    except (TypeError, ValueError):
        errors.append("generated must be a timezone-aware ISO timestamp")
        generated_day = None

    libraries = payload.get("libraries")
    if not isinstance(libraries, list):
        return errors + ["libraries must be an array"]
    seen: set[str] = set()
    for library in libraries:
        if not isinstance(library, dict):
            errors.append("library must be an object")
            continue
        library_id = library.get("id")
        if not isinstance(library_id, str):
            errors.append("library id must be a string")
            continue
        if library_id in seen:
            errors.append(f"duplicate library: {library_id}")
        seen.add(library_id)
        if library.get("scrapeFailed") is True:
            errors.append(f"{library_id}: scrape failed")
        if not isinstance(library.get("temporarilyClosed"), bool):
            errors.append(f"{library_id}: temporarilyClosed must be boolean")
        url = library.get("url", "")
        if not isinstance(url, str) or not url.startswith(f"{BASE_URL}/"):
            errors.append(f"{library_id}: invalid Columbia hours URL")
        holiday_url = library.get("holidayUrl")
        if library_id == "barnard":
            if url != f"{BASE_URL}/barnard":
                errors.append("barnard: invalid primary hours URL")
            if holiday_url != BARNARD_HOLIDAY_URL:
                errors.append("barnard: invalid holiday hours URL")
        elif "holidayUrl" in library:
            errors.append(f"{library_id}: only barnard may use holidayUrl")
        use_embedded_fallback = library.get("useEmbeddedFallback", False)
        if not isinstance(use_embedded_fallback, bool):
            errors.append(f"{library_id}: useEmbeddedFallback must be boolean")
            use_embedded_fallback = False
        if use_embedded_fallback:
            if library_id not in EMBEDDED_FALLBACK_LIBRARY_IDS:
                errors.append(f"{library_id}: embedded fallback is not allowed")
            if library.get("fallbackReason") != EMBEDDED_FALLBACK_REASON:
                errors.append(f"{library_id}: invalid fallback reason")
            if library.get("temporarilyClosed") is not False:
                errors.append(f"{library_id}: fallback cannot be temporarily closed")
            if library.get("schedules") != []:
                errors.append(f"{library_id}: fallback schedules must be empty")
            continue
        if "fallbackReason" in library:
            errors.append(f"{library_id}: fallback reason requires embedded fallback")
        schedules = library.get("schedules")
        if not isinstance(schedules, list) or not schedules:
            errors.append(f"{library_id}: schedules must be a non-empty array")
            continue
        active = None
        for schedule in schedules:
            if not isinstance(schedule, dict):
                continue
            try:
                start = date.fromisoformat(schedule.get("start", ""))
                end = date.fromisoformat(schedule.get("end", ""))
            except (TypeError, ValueError):
                errors.append(f"{library_id}: invalid schedule date range")
                continue
            hours = schedule.get("hours")
            if not isinstance(hours, dict) or set(hours) != {str(index) for index in range(7)}:
                errors.append(f"{library_id}: hours must contain days 0 through 6")
                continue
            for day, interval in hours.items():
                if interval is None:
                    continue
                valid_interval = (
                    isinstance(interval, dict)
                    and set(interval) == {"open", "close"}
                    and all(
                        isinstance(interval.get(key), str)
                        and CANONICAL_TIME_RE.fullmatch(interval[key])
                        for key in ("open", "close")
                    )
                )
                if not valid_interval:
                    errors.append(f"{library_id}: invalid hours for day {day}")
                elif not is_approved_interval(library_id, interval):
                    error = f"{library_id}: overnight hours are not allowed"
                    if error not in errors:
                        errors.append(error)
            if generated_day is not None and start <= generated_day <= end:
                active = schedule
        if active is None:
            errors.append(f"{library_id}: no schedule covers generated date")
        elif library.get("temporarilyClosed") and any(active["hours"].values()):
            errors.append(f"{library_id}: temporarily closed schedule must contain only closed days")

    for library_id in sorted(required_ids - seen):
        errors.append(f"missing required library: {library_id}")
    for library_id in sorted(seen - required_ids):
        errors.append(f"unexpected library: {library_id}")
    return errors


def _atomic_write(destination: Path, content: str) -> None:
    destination.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile("w", dir=destination.parent, delete=False) as handle:
        handle.write(content)
        temporary = Path(handle.name)
    temporary.replace(destination)


def main(argv: Optional[list[str]] = None, builder: Optional[Callable[[datetime], dict]] = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true", help="print generated data.js")
    parser.add_argument("--json-out", type=Path, help="write the validated JSON snapshot")
    parser.add_argument("--evidence-dir", type=Path, default=None,
                        help="write manifest.json and failing pages here (default: $SCRAPE_EVIDENCE_DIR)")
    args = parser.parse_args(argv)
    manifest = ScrapeManifest("library", args.evidence_dir) if args.evidence_dir else manifest_from_env()
    if builder is None:
        payload = build_payload(datetime.now(EASTERN), manifest=manifest)
    else:
        payload = builder(datetime.now(EASTERN))
    # The manifest is written before the exit decision (R14).
    try:
        manifest.write()
    except OSError as exc:
        print(f"[WARN] scrape manifest could not be written: {exc}", file=sys.stderr)
    errors = validate_publishable_payload(payload, DISPLAYED_LIBRARY_IDS)
    if errors:
        for error in errors:
            print(f"[VALIDATION] {error}", file=sys.stderr)
        return 1
    serialized = json.dumps(payload, indent=2) + "\n"
    if args.json_out:
        _atomic_write(args.json_out, serialized)
    else:
        js = "// Auto-generated by scrape.py — do not edit by hand\n"
        js += f"const LIONHOUR_DATA = {json.dumps(payload, indent=2)};\n"
        if args.dry_run:
            print(js, end="")
        else:
            _atomic_write(Path(__file__).with_name("data.js"), js)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
