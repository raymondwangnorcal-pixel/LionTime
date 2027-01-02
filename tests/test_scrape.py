import json
import tempfile
import unittest
from datetime import datetime
from pathlib import Path

from bs4 import BeautifulSoup

from scrape import (
    DISPLAYED_LIBRARIES,
    DISPLAYED_LIBRARY_IDS,
    ScheduleParseError,
    ScrapeManifest,
    build_payload,
    dates_to_weekly_schedule,
    extract_barnard_holiday_closures,
    extract_schedule_from_page,
    main,
    parse_hours_text,
    scrape_library,
    validate_publishable_payload,
)


FIXTURES = Path(__file__).parent / "fixtures"


def current_schedule():
    return {
        "label": "Current",
        "start": "2026-08-16",
        "end": "2026-08-22",
        "hours": {
            "0": None,
            "1": {"open": "09:00", "close": "21:00"},
            "2": {"open": "09:00", "close": "21:00"},
            "3": {"open": "09:00", "close": "21:00"},
            "4": {"open": "09:00", "close": "21:00"},
            "5": {"open": "09:00", "close": "19:00"},
            "6": {"open": "11:00", "close": "18:00"},
        },
    }


def make_complete_payload():
    libraries = []
    for definition in DISPLAYED_LIBRARIES:
        libraries.append({
            "id": definition["id"],
            "name": definition["name"],
            "url": f"https://hours.library.columbia.edu/locations/{definition['slug']}",
            "note": definition.get("note"),
            "temporarilyClosed": False,
            "schedules": [current_schedule()],
        })
        if definition["id"] == "barnard":
            libraries[-1]["holidayUrl"] = "https://library.barnard.edu/visit/hours"
    return {
        "schemaVersion": 1,
        "generated": "2026-08-20T12:00:00-04:00",
        "generatedDisplay": "August 20, 2026 at 12:00 PM",
        "libraries": libraries,
    }


class ScraperContractTests(unittest.TestCase):
    def test_explicitly_closed_is_distinct_from_unparseable(self):
        self.assertIsNone(parse_hours_text("Closed"))
        with self.assertRaises(ScheduleParseError):
            parse_hours_text("Hours available at service desk")

    def test_extracts_open_and_closed_days_from_minimal_fixture(self):
        soup = BeautifulSoup((FIXTURES / "butler-august-2026.html").read_text(), "html.parser")
        schedule = extract_schedule_from_page(soup)
        self.assertEqual(schedule["2026-08-20"], {"open": "09:00", "close": "21:00"})
        self.assertIsNone(schedule["2026-08-23"])

    def test_extracts_realistic_calendar_with_adjacent_month_cells(self):
        soup = BeautifulSoup((FIXTURES / "butler-august-2026-full.html").read_text(), "html.parser")
        schedule = extract_schedule_from_page(soup)
        self.assertEqual(schedule["2026-07-31"], {"open": "09:00", "close": "19:00"})
        self.assertEqual(schedule["2026-08-20"], {"open": "09:00", "close": "21:00"})
        self.assertIsNone(schedule["2026-08-23"])

    def test_beginning_note_moves_a_24_hour_opening(self):
        # Butler, Thanksgiving Saturday 2026-11-28, exactly as the calendar cell reads.
        soup = BeautifulSoup(
            '<table><tr>'
            '<td><div class="fulldate d-none">2026-11-27</div><div class="day-hours">Closed</div>'
            '<div class="day-note">University Holiday</div></td>'
            '<td><div class="fulldate d-none">2026-11-28</div><div class="day-hours">Open 24 hours on 11/28/2026</div>'
            '<div class="day-note">Building Open 24 Hours Beginning 11AM</div></td>'
            '<td><div class="fulldate d-none">2026-11-29</div><div class="day-hours">Open 24 hours on 11/29/2026</div></td>'
            '<td><div class="fulldate d-none">2026-11-25</div><div class="day-hours">9:00AM-5:00PM</div>'
            '<div class="day-note">Academic Holiday</div></td>'
            '</tr></table>',
            "html.parser",
        )
        schedule = extract_schedule_from_page(soup)
        self.assertEqual(schedule["2026-11-28"], {"open": "11:00", "close": "00:00"})
        self.assertEqual(schedule["2026-11-29"], {"open": "00:00", "close": "00:00"})
        self.assertEqual(schedule["2026-11-25"], {"open": "09:00", "close": "17:00"})
        self.assertIsNone(schedule["2026-11-27"])

    def test_library_identity_is_explicit_and_unique(self):
        self.assertEqual(
            [(item["id"], item["slug"], item["venue_id"]) for item in DISPLAYED_LIBRARIES],
            [
                ("butler_24", "butler-24", "butler"),
                ("science_engineering", "science-engineering", "noco"),
                ("lehman", "lehman", "lehman"),
                ("business", "business", "uris"),
                ("avery", "avery", "avery"),
                ("math", "math", "math"),
                ("barnard", "barnard", "milstein"),
            ],
        )

    def test_extracts_only_year_bounded_barnard_holiday_closures(self):
        soup = BeautifulSoup(
            (FIXTURES / "barnard-library-holidays.html").read_text(),
            "html.parser",
        )
        closures = extract_barnard_holiday_closures(
            soup,
            datetime.fromisoformat("2026-08-20T12:00:00-04:00"),
        )
        self.assertEqual(
            closures,
            {"2026-05-25", "2026-06-19", "2026-09-07"},
        )

    def test_rejects_barnard_holiday_rows_with_an_incorrect_weekday(self):
        # September 7 is a Monday in 2026, so "Tuesday" is wrong for the year the heading names.
        wrong_weekday = BeautifulSoup(
            """
            <h2>Summer 2026 Hours</h2>
            <h2>Upcoming Holidays and Library Closures</h2>
            <table><tr><th>Library Closed</th></tr><tr><td>Tuesday, September 7</td></tr></table>
            """,
            "html.parser",
        )
        with self.assertRaises(ScheduleParseError):
            extract_barnard_holiday_closures(
                wrong_weekday,
                datetime.fromisoformat("2026-08-20T12:00:00-04:00"),
            )

        # With no year in the heading the candidates are 2025, 2026 and 2027, where
        # September 7 is a Sunday, a Monday and a Tuesday. "Wednesday" matches none.
        no_year_wrong_weekday = BeautifulSoup(
            """
            <h2>Summer Hours</h2>
            <h2>Upcoming Holidays and Library Closures</h2>
            <table><tr><th>Library Closed</th></tr><tr><td>Wednesday, September 7</td></tr></table>
            """,
            "html.parser",
        )
        with self.assertRaises(ScheduleParseError):
            extract_barnard_holiday_closures(
                no_year_wrong_weekday,
                datetime.fromisoformat("2026-08-20T12:00:00-04:00"),
            )

    def test_rejects_barnard_holiday_heading_naming_a_distant_year(self):
        stale = BeautifulSoup(
            """
            <h2>Summer 2020 Hours</h2>
            <h2>Upcoming Holidays and Library Closures</h2>
            <table><tr><th>Library Closed</th></tr><tr><td>Monday, September 7</td></tr></table>
            """,
            "html.parser",
        )
        with self.assertRaises(ScheduleParseError):
            extract_barnard_holiday_closures(
                stale,
                datetime.fromisoformat("2026-08-20T12:00:00-04:00"),
            )

    def test_resolves_barnard_holiday_rows_by_weekday_when_the_heading_has_no_year(self):
        no_year = BeautifulSoup(
            """
            <h2>Summer Hours</h2>
            <h2>Upcoming Holidays and Library Closures</h2>
            <table><tr><th>Library Closed</th></tr><tr><td>Monday, September 7</td></tr></table>
            """,
            "html.parser",
        )
        self.assertEqual(
            extract_barnard_holiday_closures(
                no_year,
                datetime.fromisoformat("2026-08-20T12:00:00-04:00"),
            ),
            {"2026-09-07"},
        )

    def test_extracts_barnard_winter_closures_before_and_after_new_year(self):
        # Barnard's page as captured on 2026-12-23: the heading above the closure
        # table is "Intersession (January 4 - January 18)", with no year.
        html = (FIXTURES / "barnard-library-holidays-2026-12-23.html").read_text()
        expected = {
            "2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27",
            "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31",
            "2027-01-01", "2027-01-02", "2027-01-03",
            "2027-01-18",
            "2027-05-31",
        }
        # The same page must give the same dates whether it is read in December
        # or after the year has turned, while the winter closure is still running.
        for reference in ("2026-12-23T12:00:00-05:00", "2026-12-30T12:00:00-05:00", "2027-01-02T12:00:00-05:00"):
            with self.subTest(reference=reference):
                closures = extract_barnard_holiday_closures(
                    BeautifulSoup(html, "html.parser"),
                    datetime.fromisoformat(reference),
                )
                self.assertEqual(closures, expected)

    def test_builds_exact_current_and_upcoming_week_ranges(self):
        date_hours = {
            "2026-08-16": None,
            "2026-08-17": {"open": "09:00", "close": "21:00"},
            "2026-08-20": {"open": "09:00", "close": "21:00"},
            "2026-08-22": {"open": "11:00", "close": "18:00"},
            "2026-08-23": None,
            "2026-08-24": {"open": "09:00", "close": "21:00"},
        }
        schedules = dates_to_weekly_schedule(date_hours, datetime.fromisoformat("2026-08-20T12:00:00-04:00"))
        self.assertEqual((schedules[0]["start"], schedules[0]["end"]), ("2026-08-16", "2026-08-22"))
        self.assertEqual((schedules[1]["start"], schedules[1]["end"]), ("2026-08-23", "2026-08-29"))

    def test_rejects_snapshot_missing_a_displayed_library(self):
        payload = make_complete_payload()
        payload["libraries"] = payload["libraries"][1:]
        errors = validate_publishable_payload(payload, DISPLAYED_LIBRARY_IDS)
        self.assertIn("missing required library: butler_24", errors)

    def test_rejects_scrape_failure_in_required_library(self):
        payload = make_complete_payload()
        payload["libraries"][0]["scrapeFailed"] = True
        errors = validate_publishable_payload(payload, DISPLAYED_LIBRARY_IDS)
        self.assertIn("butler_24: scrape failed", errors)

    def test_rejects_unapproved_overnight_library_hours(self):
        payload = make_complete_payload()
        lehman = next(item for item in payload["libraries"] if item["id"] == "lehman")
        lehman["schedules"][0]["hours"]["1"] = {"open": "21:00", "close": "17:00"}
        errors = validate_publishable_payload(payload, DISPLAYED_LIBRARY_IDS)
        self.assertIn("lehman: overnight hours are not allowed", errors)

    def test_corrects_known_lehman_meridiem_anomaly_and_preserves_closed_days(self):
        html = """
        <table><tr>
          <td>
            <div class="fulldate">2026-08-23</div>
            <div class="day-hours">Closed</div>
          </td>
          <td>
            <div class="fulldate">2026-08-24</div>
            <div class="day-hours">9:00PM-5:00PM</div>
          </td>
        </tr></table>
        """
        definition = next(item for item in DISPLAYED_LIBRARIES if item["id"] == "lehman")
        entry = scrape_library(
            definition,
            datetime.fromisoformat("2026-08-23T12:00:00-04:00"),
            fetcher=lambda slug, date=None: BeautifulSoup(html, "html.parser"),
        )
        current_hours = entry["schedules"][0]["hours"]
        self.assertNotIn("useEmbeddedFallback", entry)
        self.assertIsNone(current_hours["0"])
        self.assertEqual(current_hours["1"], {"open": "09:00", "close": "17:00"})

    def test_corrects_meridiem_anomaly_for_every_displayed_library(self):
        # Columbia published Avery's 2026-11-02 early closure as 9:00PM-5:00PM.
        html = """
        <table><tr>
          <td>
            <div class="fulldate">2026-11-01</div>
            <div class="day-hours">12:00PM-10:00PM</div>
          </td>
          <td>
            <div class="fulldate">2026-11-02</div>
            <div class="day-hours">9:00PM-5:00PM</div>
          </td>
          <td>
            <div class="fulldate">2026-11-03</div>
            <div class="day-hours">Closed</div>
          </td>
        </tr></table>
        """
        for library_id in ("avery", "math", "science_engineering"):
            definition = next(item for item in DISPLAYED_LIBRARIES if item["id"] == library_id)
            entry = scrape_library(
                definition,
                datetime.fromisoformat("2026-11-01T12:00:00-04:00"),
                fetcher=lambda slug, date=None: BeautifulSoup(html, "html.parser"),
                holiday_fetcher=lambda: BeautifulSoup("<html></html>", "html.parser"),
            )
            current_hours = entry["schedules"][0]["hours"]
            self.assertNotIn("scrapeFailed", entry, library_id)
            self.assertEqual(current_hours["0"], {"open": "12:00", "close": "22:00"}, library_id)
            self.assertEqual(current_hours["1"], {"open": "09:00", "close": "17:00"}, library_id)
            self.assertIsNone(current_hours["2"], library_id)

    def test_corrects_nine_pm_opening_that_closes_later_the_same_evening(self):
        # Columbia published Avery's 2026-12-17 regular day as 9:00PM-11:00PM.
        html = """
        <table><tr>
          <td>
            <div class="fulldate">2026-12-16</div>
            <div class="day-hours">9:00AM-11:00PM</div>
          </td>
          <td>
            <div class="fulldate">2026-12-17</div>
            <div class="day-hours">9:00PM-11:00PM</div>
          </td>
          <td>
            <div class="fulldate">2026-12-18</div>
            <div class="day-hours">9:00PM-3:00AM</div>
          </td>
        </tr></table>
        """
        definition = next(item for item in DISPLAYED_LIBRARIES if item["id"] == "avery")
        entry = scrape_library(
            definition,
            datetime.fromisoformat("2026-12-16T12:00:00-05:00"),
            fetcher=lambda slug, date=None: BeautifulSoup(html, "html.parser"),
        )
        current_hours = entry["schedules"][0]["hours"]
        self.assertNotIn("scrapeFailed", entry)
        self.assertEqual(current_hours["3"], {"open": "09:00", "close": "23:00"})
        self.assertEqual(current_hours["4"], {"open": "09:00", "close": "23:00"})
        # A 9 PM opening that runs past midnight is not this slip and is left as published.
        self.assertEqual(current_hours["5"], {"open": "21:00", "close": "03:00"})

    def test_dated_renovation_closure_does_not_close_the_whole_library(self):
        # NoCo's December 2026 calendar marks only Dec 22-23 "CLOSED FOR RENOVATION".
        html = """
        <table><tr>
          <td>
            <div class="fulldate">2026-12-20</div>
            <div class="day-hours">Open 24 hours on 12/20/2026</div>
            <div class="day-note">LIBRARY OPEN 24 HOURS FOR FINALS</div>
          </td>
          <td>
            <div class="fulldate">2026-12-21</div>
            <div class="day-hours">9:00AM-3:00AM</div>
          </td>
          <td>
            <div class="fulldate">2026-12-22</div>
            <div class="day-hours">Closed</div>
            <div class="day-note">CLOSED FOR RENOVATION</div>
          </td>
          <td>
            <div class="fulldate">2026-12-23</div>
            <div class="day-hours">Closed</div>
            <div class="day-note">CLOSED FOR RENOVATION</div>
          </td>
        </tr></table>
        """
        definition = next(item for item in DISPLAYED_LIBRARIES if item["id"] == "science_engineering")
        entry = scrape_library(
            definition,
            datetime.fromisoformat("2026-12-20T12:00:00-05:00"),
            fetcher=lambda slug, date=None: BeautifulSoup(html, "html.parser"),
        )
        self.assertNotIn("scrapeFailed", entry)
        self.assertIs(entry["temporarilyClosed"], False)
        current_hours = entry["schedules"][0]["hours"]
        self.assertEqual(current_hours["0"], {"open": "00:00", "close": "00:00"})
        self.assertEqual(current_hours["1"], {"open": "09:00", "close": "03:00"})
        self.assertIsNone(current_hours["2"])
        self.assertIsNone(current_hours["3"])

        payload = make_complete_payload()
        payload["libraries"] = [
            entry if library["id"] == "science_engineering" else library
            for library in payload["libraries"]
        ]
        self.assertNotIn(
            "science_engineering: temporarily closed schedule must contain only closed days",
            validate_publishable_payload(payload, DISPLAYED_LIBRARY_IDS),
        )

    def test_closure_phrase_with_no_open_days_still_marks_library_temporarily_closed(self):
        html = """
        <p>The library is closed for renovation.</p>
        <table><tr>
          <td>
            <div class="fulldate">2026-12-20</div>
            <div class="day-hours">Closed</div>
          </td>
          <td>
            <div class="fulldate">2026-12-21</div>
            <div class="day-hours">Closed</div>
          </td>
        </tr></table>
        """
        definition = next(item for item in DISPLAYED_LIBRARIES if item["id"] == "math")
        entry = scrape_library(
            definition,
            datetime.fromisoformat("2026-12-20T12:00:00-05:00"),
            fetcher=lambda slug, date=None: BeautifulSoup(html, "html.parser"),
        )
        self.assertIs(entry["temporarilyClosed"], True)
        self.assertFalse(any(entry["schedules"][0]["hours"].values()))

    def test_marks_other_suspicious_lehman_hours_for_embedded_fallback(self):
        html = """
        <table><tr><td>
          <div class="fulldate">2026-08-20</div>
          <div class="day-hours">8:00PM-5:00PM</div>
        </td></tr></table>
        """
        definition = next(item for item in DISPLAYED_LIBRARIES if item["id"] == "lehman")
        entry = scrape_library(
            definition,
            datetime.fromisoformat("2026-08-20T12:00:00-04:00"),
            fetcher=lambda slug, date=None: BeautifulSoup(html, "html.parser"),
        )
        self.assertTrue(entry["useEmbeddedFallback"])
        self.assertEqual(entry["fallbackReason"], "unapproved-overnight-hours")
        self.assertEqual(entry["schedules"], [])
        self.assertNotIn("scrapeFailed", entry)

    def test_accepts_explicit_lehman_embedded_fallback(self):
        payload = make_complete_payload()
        lehman = next(item for item in payload["libraries"] if item["id"] == "lehman")
        lehman.update({
            "useEmbeddedFallback": True,
            "fallbackReason": "unapproved-overnight-hours",
            "schedules": [],
        })
        self.assertEqual(validate_publishable_payload(payload, DISPLAYED_LIBRARY_IDS), [])

    def test_rejects_embedded_fallback_for_other_libraries(self):
        payload = make_complete_payload()
        avery = next(item for item in payload["libraries"] if item["id"] == "avery")
        avery.update({
            "useEmbeddedFallback": True,
            "fallbackReason": "unapproved-overnight-hours",
            "schedules": [],
        })
        errors = validate_publishable_payload(payload, DISPLAYED_LIBRARY_IDS)
        self.assertIn("avery: embedded fallback is not allowed", errors)

    def test_build_payload_publishes_only_displayed_libraries(self):
        html = (FIXTURES / "butler-august-2026-full.html").read_text()
        holiday_html = (FIXTURES / "barnard-library-holidays.html").read_text()

        def fetcher(slug, date=None):
            self.assertIn(slug, {item["slug"] for item in DISPLAYED_LIBRARIES})
            return BeautifulSoup(html, "html.parser")

        payload = build_payload(
            datetime.fromisoformat("2026-08-20T12:00:00-04:00"),
            fetcher=fetcher,
            holiday_fetcher=lambda: BeautifulSoup(holiday_html, "html.parser"),
        )
        self.assertEqual({item["id"] for item in payload["libraries"]}, DISPLAYED_LIBRARY_IDS)
        self.assertEqual(len(payload["libraries"]), 7)

    def test_barnard_holiday_closure_overrides_primary_open_hours(self):
        primary = BeautifulSoup(
            """
            <table><tr><td>
              <div class="fulldate">2026-09-07</div>
              <div class="day-hours">9:00AM-9:00PM</div>
            </td></tr></table>
            """,
            "html.parser",
        )
        holiday = BeautifulSoup(
            (FIXTURES / "barnard-library-holidays.html").read_text(),
            "html.parser",
        )
        definition = next(item for item in DISPLAYED_LIBRARIES if item["id"] == "barnard")
        entry = scrape_library(
            definition,
            datetime.fromisoformat("2026-09-07T12:00:00-04:00"),
            fetcher=lambda slug, date=None: primary,
            holiday_fetcher=lambda: holiday,
        )
        self.assertIsNone(entry["schedules"][0]["hours"]["1"])
        self.assertEqual(entry["holidayUrl"], "https://library.barnard.edu/visit/hours")

    def test_barnard_holiday_source_failure_fails_closed(self):
        primary = BeautifulSoup(
            """
            <table><tr><td>
              <div class="fulldate">2026-09-07</div>
              <div class="day-hours">9:00AM-9:00PM</div>
            </td></tr></table>
            """,
            "html.parser",
        )
        definition = next(item for item in DISPLAYED_LIBRARIES if item["id"] == "barnard")
        entry = scrape_library(
            definition,
            datetime.fromisoformat("2026-09-07T12:00:00-04:00"),
            fetcher=lambda slug, date=None: primary,
            holiday_fetcher=lambda: None,
        )
        self.assertTrue(entry["scrapeFailed"])

    def test_barnard_holiday_closure_surfaces_a_date_missing_from_the_primary_calendar(self):
        # 2027-01-03 (Sunday) starts the week after 2027-01-02 (Saturday). The
        # primary calendar page has no cell at all for that Sunday, only for the
        # surrounding Saturdays, which used to make the closure on that date
        # invisible: dates_to_weekly_schedule skipped the whole week because
        # nothing in date_hours fell inside it.
        primary = BeautifulSoup(
            """
            <table><tr>
              <td><div class="fulldate">2027-01-02</div><div class="day-hours">10:00AM-6:00PM</div></td>
              <td><div class="fulldate">2027-01-09</div><div class="day-hours">10:00AM-6:00PM</div></td>
            </tr></table>
            """,
            "html.parser",
        )
        holiday = BeautifulSoup(
            (FIXTURES / "barnard-library-holidays-2027-01-02.html").read_text(),
            "html.parser",
        )
        definition = next(item for item in DISPLAYED_LIBRARIES if item["id"] == "barnard")
        entry = scrape_library(
            definition,
            datetime.fromisoformat("2027-01-02T12:00:00-05:00"),
            fetcher=lambda slug, date=None: primary,
            holiday_fetcher=lambda: holiday,
        )
        current = next(s for s in entry["schedules"] if s["label"] == "Current")
        upcoming = next(s for s in entry["schedules"] if s["label"] == "Upcoming")
        self.assertIsNone(current["hours"]["6"])  # 2027-01-02, Saturday, closed for Winter Holiday
        self.assertIsNone(upcoming["hours"]["0"])  # 2027-01-03, Sunday, closed for Winter Holiday
        self.assertEqual(upcoming["hours"]["6"], {"open": "10:00", "close": "18:00"})  # 2027-01-09, regular Saturday hours

    def test_invalid_payload_is_not_written(self):
        with tempfile.TemporaryDirectory() as directory:
            destination = Path(directory) / "hours.json"
            invalid = make_complete_payload()
            invalid["libraries"] = []
            exit_code = main(["--json-out", str(destination)], builder=lambda _: invalid)
            self.assertEqual(exit_code, 1)
            self.assertFalse(destination.exists())

    def test_valid_payload_is_written_as_json(self):
        with tempfile.TemporaryDirectory() as directory:
            destination = Path(directory) / "hours.json"
            payload = make_complete_payload()
            exit_code = main(["--json-out", str(destination)], builder=lambda _: payload)
            self.assertEqual(exit_code, 0)
            self.assertEqual(json.loads(destination.read_text()), payload)

    def test_parses_open_24_hours_text(self):
        result = parse_hours_text("Open 24 hours on 09/08/2026")
        self.assertEqual(result, {"open": "00:00", "close": "00:00"})

    def test_parses_open_24_hours_without_date(self):
        result = parse_hours_text("Open 24 hours")
        self.assertEqual(result, {"open": "00:00", "close": "00:00"})

    def test_parses_tbd_as_closed(self):
        self.assertIsNone(parse_hours_text("TBD"))

    def test_parses_tbd_case_insensitive(self):
        self.assertIsNone(parse_hours_text("tbd"))
        self.assertIsNone(parse_hours_text("Tbd"))

    def test_business_overnight_hours_are_approved(self):
        html = """
        <table><tr><td>
          <div class="fulldate">2026-08-20</div>
          <div class="day-hours">10:00AM - 2:00AM</div>
        </td></tr></table>
        """
        definition = next(item for item in DISPLAYED_LIBRARIES if item["id"] == "business")
        entry = scrape_library(
            definition,
            datetime.fromisoformat("2026-08-20T12:00:00-04:00"),
            fetcher=lambda slug, date=None: BeautifulSoup(html, "html.parser"),
        )
        self.assertNotIn("useEmbeddedFallback", entry)
        self.assertNotIn("fallbackReason", entry)
        schedule = entry["schedules"][0]
        self.assertEqual(schedule["hours"]["4"], {"open": "10:00", "close": "02:00"})

    def test_small_hours_close_is_approved_for_any_library(self):
        # Columbia's October 2026 NoCo calendar: 9:00 AM - 3:00 AM Sunday-Thursday.
        html = """
        <table><tr>
          <td><div class="fulldate">2026-10-11</div><div class="day-hours">11:00AM-3:00AM</div></td>
          <td><div class="fulldate">2026-10-12</div><div class="day-hours">9:00AM-3:00AM</div></td>
          <td><div class="fulldate">2026-10-16</div><div class="day-hours">9:00AM-11:00PM</div></td>
        </tr></table>
        """
        definition = next(item for item in DISPLAYED_LIBRARIES if item["id"] == "science_engineering")
        entry = scrape_library(
            definition,
            datetime.fromisoformat("2026-10-13T12:00:00-04:00"),
            fetcher=lambda slug, date=None: BeautifulSoup(html, "html.parser"),
        )
        hours = entry["schedules"][0]["hours"]
        self.assertEqual(hours["0"], {"open": "11:00", "close": "03:00"})
        self.assertEqual(hours["1"], {"open": "09:00", "close": "03:00"})
        payload = make_complete_payload()
        noco = next(item for item in payload["libraries"] if item["id"] == "science_engineering")
        noco["schedules"][0]["hours"]["1"] = {"open": "09:00", "close": "03:00"}
        self.assertEqual(validate_publishable_payload(payload, DISPLAYED_LIBRARY_IDS), [])

    def test_rejects_overnight_close_after_the_small_hours(self):
        payload = make_complete_payload()
        avery = next(item for item in payload["libraries"] if item["id"] == "avery")
        avery["schedules"][0]["hours"]["1"] = {"open": "09:00", "close": "07:00"}
        errors = validate_publishable_payload(payload, DISPLAYED_LIBRARY_IDS)
        self.assertIn("avery: overnight hours are not allowed", errors)

    def test_accepts_explicit_business_embedded_fallback(self):
        payload = make_complete_payload()
        business = next(item for item in payload["libraries"] if item["id"] == "business")
        business.update({
            "useEmbeddedFallback": True,
            "fallbackReason": "unapproved-overnight-hours",
            "schedules": [],
        })
        self.assertEqual(validate_publishable_payload(payload, DISPLAYED_LIBRARY_IDS), [])


class ScrapeManifestTests(unittest.TestCase):
    def test_records_every_library_and_keeps_the_page_only_for_failures(self):
        good = (FIXTURES / "butler-august-2026-full.html").read_text()
        holiday_html = (FIXTURES / "barnard-library-holidays.html").read_text()
        broken = "<html><body><main><h1>Hours</h1><p>The calendar moved.</p></main></body></html>"

        def fetcher(slug, date=None):
            if slug == "avery":
                return BeautifulSoup(broken, "html.parser")
            if slug == "math":
                return None
            return BeautifulSoup(good, "html.parser")

        with tempfile.TemporaryDirectory() as directory:
            manifest = ScrapeManifest("library", Path(directory), env={"GITHUB_SHA": "abc", "GITHUB_RUN_ID": "7", "GITHUB_RUN_ATTEMPT": "1"})
            payload = build_payload(
                datetime.fromisoformat("2026-08-20T12:00:00-04:00"),
                fetcher=fetcher,
                holiday_fetcher=lambda: BeautifulSoup(holiday_html, "html.parser"),
                manifest=manifest,
            )
            self.assertEqual(len(payload["libraries"]), 7)
            written = manifest.write()
            on_disk = json.loads((Path(directory) / "manifest.json").read_text())
            self.assertEqual(on_disk, written)

            by_id = {item["sourceId"]: item for item in written["sources"]}
            self.assertEqual(set(by_id), DISPLAYED_LIBRARY_IDS | {"barnard-holiday"})
            self.assertEqual(by_id["butler_24"]["result"], "success")
            self.assertIsNone(by_id["butler_24"]["evidencePath"])
            self.assertEqual(by_id["avery"]["failureCode"], "parse")
            self.assertEqual(by_id["avery"]["evidencePath"], "avery.html")
            self.assertIn("no dated calendar cells", by_id["avery"]["detail"])
            self.assertEqual((Path(directory) / "avery.html").read_text(), str(BeautifulSoup(broken, "html.parser")))
            self.assertEqual(by_id["math"]["failureCode"], "navigation")
            self.assertIsNone(by_id["math"]["evidencePath"])
            self.assertEqual(by_id["barnard-holiday"]["result"], "success")
            self.assertEqual(written["summary"], {"total": 8, "succeeded": 6, "failed": 2, "fixable": ["avery"]})
            self.assertEqual(written["commit"], "abc")
            self.assertEqual(written["runAttempt"], 1)
            # The payload still publishes: failures become fallback entries, not a crash.
            self.assertTrue(next(item for item in payload["libraries"] if item["id"] == "avery")["scrapeFailed"])

    def test_main_writes_the_manifest_before_rejecting_an_invalid_payload(self):
        with tempfile.TemporaryDirectory() as directory:
            evidence = Path(directory) / "evidence"
            destination = Path(directory) / "hours.json"
            invalid = make_complete_payload()
            invalid["libraries"] = []
            exit_code = main(["--json-out", str(destination), "--evidence-dir", str(evidence)], builder=lambda _: invalid)
            self.assertEqual(exit_code, 1)
            self.assertFalse(destination.exists())
            manifest = json.loads((evidence / "manifest.json").read_text())
            self.assertEqual(manifest["category"], "library")
            self.assertEqual(manifest["schemaVersion"], 1)


if __name__ == "__main__":
    unittest.main()
