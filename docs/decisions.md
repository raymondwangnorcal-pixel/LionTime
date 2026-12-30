# Project Decisions

## DEC-0001 — Prioritize live availability in the campus mockup

- Date: 2026-08-16
- Owner: shared
- Status at record: active
- Decision: The campus mockup groups the all-category view by live availability and gives every card one next-action time summary before its daily and weekly hours.
- Rationale: Students should be able to determine whether a place is usable now or when it next opens with one quick scan.
- Scope: `mockup-campus.html` and its focused regression test.
- Implementation: pending
- Recorded against HEAD: `dc133f104490b4bd3aecc96847397232dec1b7d5`
- Supersedes: none
- Evidence: `docs/superpowers/specs/2026-08-16-campus-hours-layout-design.md`
- Privacy waivers: none

## DEC-0002 — Minimize campus mockup scan noise

- Date: 2026-08-16
- Owner: user
- Status at record: active
- Decision: The campus mockup omits duration countdowns and duplicate status chrome, keeps caveats inside expanded weekly schedules, and excludes Wallach Art Gallery and Dodge Membership Office from the catalog.
- Rationale: The default view should make status, next time, and today's hours readable with minimal distraction.
- Scope: `mockup-campus.html` and its focused regression test.
- Implementation: pending
- Recorded against HEAD: `dc133f104490b4bd3aecc96847397232dec1b7d5`
- Supersedes: none
- Evidence: `docs/superpowers/specs/2026-08-16-campus-hours-layout-design.md`
- Privacy waivers: none

## DEC-0003 — Provide feedback and About controls in the mockup header

- Date: 2026-08-16
- Owner: user
- Status at record: active
- Decision: The campus mockup header exposes the supplied Google Form through a Feedback link and an inline About disclosure with the user-provided project description.
- Rationale: Visitors need a lightweight way to send feedback and understand the project's purpose without adding page clutter.
- Scope: `mockup-campus.html` and its focused regression test.
- Implementation: pending
- Recorded against HEAD: `dc133f104490b4bd3aecc96847397232dec1b7d5`
- Supersedes: none
- Evidence: `docs/superpowers/specs/2026-08-16-campus-hours-layout-design.md`
- Privacy waivers: none

## DEC-0004 — Treat expanded About content as a temporary overlay

- Date: 2026-08-16
- Owner: user
- Status at record: active
- Decision: The expanded About content is displayed above page content and closes on scrolling or a press outside the disclosure.
- Rationale: The description should be easy to inspect without blocking the availability list or remaining open after the visitor changes context.
- Scope: `mockup-campus.html` and its focused regression test.
- Implementation: pending
- Recorded against HEAD: `dc133f104490b4bd3aecc96847397232dec1b7d5`
- Supersedes: none
- Evidence: `docs/superpowers/specs/2026-08-16-campus-hours-layout-design.md`
- Privacy waivers: none

## DEC-0005 — Use the rounded crown logo as the mockup favicon

- Date: 2026-08-16
- Owner: user
- Status at record: active
- Decision: The campus mockup uses the supplied crown logo as a project-local RGBA PNG favicon with rounded corners and transparent corner pixels.
- Rationale: The favicon should carry the requested visual identity while remaining legible in a browser tab.
- Scope: `assets/lionhour-favicon.png`, `mockup-campus.html`, and the favicon regression test.
- Implementation: pending
- Recorded against HEAD: `dc133f104490b4bd3aecc96847397232dec1b7d5`
- Supersedes: none
- Evidence: `docs/superpowers/specs/2026-08-16-campus-hours-layout-design.md`
- Privacy waivers: none

## DEC-0006 — Stack split operating intervals in the mockup

- Date: 2026-08-16
- Owner: user
- Status at record: active
- Decision: A place's multiple operating intervals for the same day are displayed on separate lines in both card and weekly schedule views.
- Rationale: Split schedules such as Ferris Booth Commons are more readable without comma-separated time ranges.
- Scope: `mockup-campus.html` and its Ferris rendering regression test.
- Implementation: pending
- Recorded against HEAD: `dc133f104490b4bd3aecc96847397232dec1b7d5`
- Supersedes: none
- Evidence: `docs/superpowers/specs/2026-08-16-campus-hours-layout-design.md`
- Privacy waivers: none

## DEC-0007 — Combine static rendering with dynamic library hours

- Date: 2026-08-20
- Owner: user
- Status at record: active
- Decision: LionHour will retain its static frontend and embedded fallback schedules while adding a dynamic library-hours data path refreshed by GitHub Actions every four hours.
- Rationale: This preserves the current site's speed and failure resilience while providing fresher library hours without requiring Vercel Pro cron scheduling.
- Scope: Library-hours scraping, scheduled delivery, server-side snapshot storage, the public hours API, and the Libraries section data overlay.
- Implementation: pending
- Recorded against HEAD: `81ddc708ed7d37dc9b9394ba5e5ddb3d538c5adf`
- Supersedes: none
- Evidence: `docs/superpowers/specs/2026-08-20-hybrid-library-hours-design.md` and `docs/superpowers/plans/2026-08-20-hybrid-library-hours.md`
- Privacy waivers: none

## DEC-0008 — Restrict dynamic overnight library intervals

- Date: 2026-08-20
- Owner: agent
- Status at record: active
- Decision: Dynamic overnight-style intervals are publishable only for Butler; a close time at or before opening for another displayed library rejects the entire snapshot.
- Rationale: Columbia's live Lehman page listed 9:00 PM to 5:00 PM on August 20, 2026, which would otherwise become a misleading twenty-hour overnight window instead of preserving the latest known-good data.
- Scope: Python snapshot validation, shared API validation, browser overlay validation, tests, and library-hours source policy.
- Implementation: pending
- Recorded against HEAD: `ddc63b89b6e310ab63b9750b6be336711894379b`
- Supersedes: none
- Evidence: `docs/superpowers/specs/2026-08-20-hybrid-library-hours-design.md` and the live-source verification documented by the implementation tests.
- Privacy waivers: none

## DEC-0009 — Use embedded fallback for the Lehman source anomaly

- Date: 2026-08-20
- Owner: user
- Status at record: active
- Decision: When Columbia publishes Lehman's known unapproved overnight interval, the snapshot retains embedded Lehman hours while applying validated dynamic schedules to the other five libraries.
- Rationale: This keeps fresh trustworthy hours flowing without interpreting the source inversion as a twenty-hour opening or guessing a corrected Lehman time.
- Scope: Scraper output, schema and API validation, browser overlay behavior, freshness status, tests, and library-hours source policy.
- Implementation: pending
- Recorded against HEAD: `deadaf21a7a835e5fdbee564bf3e94281437810f`
- Supersedes: DEC-0008
- Evidence: `docs/superpowers/specs/2026-08-20-hybrid-library-hours-design.md` and live scraper verification on 2026-08-20.
- Privacy waivers: none

## Update — 2026-08-20 — DEC-0008

- Type: supersession
- Implementation commit: not applicable
- Superseded by: DEC-0009
- Note: The all-or-nothing rejection policy is replaced by a narrow explicit Lehman fallback; raw unapproved overnight intervals remain invalid.
- Privacy waivers: none

## DEC-0010 — Preserve unmatched cafés as static fallbacks

- Date: 2026-08-20
- Owner: user
- Status at record: active
- Decision: LionHour will mirror every current Columbia Dining location with live data while retaining Joe's NoCo, Café East, Joe's Journalism, and Joe's Dodge as static fallback cards.
- Rationale: The live catalog should track Columbia's current feed without removing four existing café listings that remain useful to LionHour visitors.
- Scope: Dining and café catalog membership, source mapping, frontend status labels, and fallback behavior.
- Implementation: pending
- Recorded against HEAD: `3280e4856a89ede45c6eaf93dcc0a7eac5777270`
- Supersedes: none
- Evidence: User-approved dining location policy in the implementation conversation on 2026-08-20.
- Privacy waivers: none

## DEC-0011 — Use a browser-backed independent dining pipeline

- Date: 2026-08-21
- Owner: user
- Status at record: active
- Decision: LionHour will use Playwright to read Columbia Dining's structured `dining_nodes` payload and publish a separately validated dining snapshot every four hours through its own API and Redis key.
- Rationale: Columbia's plain HTTP and Drupal endpoints are Cloudflare-challenged, while a separate browser-backed pipeline preserves direct-source fidelity and isolates dining failures from library updates.
- Scope: Dining source acquisition, snapshot schema, GitHub Actions delivery, Vercel API, Redis storage, and failure policy.
- Implementation: pending
- Recorded against HEAD: `3280e4856a89ede45c6eaf93dcc0a7eac5777270`
- Supersedes: none
- Evidence: `docs/superpowers/specs/2026-08-21-live-dining-hours-design.md` and user approval on 2026-08-21.
- Privacy waivers: none

## DEC-0012 — Treat structured dining intervals as authoritative

- Date: 2026-08-21
- Owner: user
- Status at record: active
- Decision: LionHour will calculate dining availability from Columbia's structured daily intervals and preserve `displayed_hours` only as descriptive source status, including exact closure messages when no intervals exist.
- Rationale: This mirrors the official day selector without guessing times from prose and still communicates statuses such as Closed for Summer.
- Scope: Dining normalization, schema, client overlay, status rendering, and source-data conflict handling.
- Implementation: pending
- Recorded against HEAD: `3280e4856a89ede45c6eaf93dcc0a7eac5777270`
- Supersedes: none
- Evidence: `docs/superpowers/specs/2026-08-21-live-dining-hours-design.md` and user approval on 2026-08-21.
- Privacy waivers: none

## DEC-0013 — Run dining Chromium in a virtual display

- Date: 2026-08-21
- Owner: agent
- Status at record: active
- Decision: The scheduled dining scraper will run headed Playwright Chromium inside `xvfb` instead of using Playwright's headless mode.
- Rationale: Repeated live tests showed that both bundled Chromium and standard Chrome remained on Columbia's managed challenge in headless mode, while fresh headed profiles loaded the official structured payload without interaction.
- Scope: Dining scraper launch configuration, GitHub Actions runtime, live verification, and operational documentation.
- Implementation: pending
- Recorded against HEAD: `619c0eb34e1115b653529bf9f9a9eba467bb9fed`
- Supersedes: none
- Evidence: Live Columbia Dining smoke tests on 2026-08-21 and `docs/superpowers/specs/2026-08-21-live-dining-hours-design.md`.
- Privacy waivers: none

## Update — 2026-08-21 — DEC-0013

- Type: implementation
- Implementation commit: `e68996b96ee1e600329db046fe180c41daa2e07b` — fix: run dining scraper in headed Chromium
- Superseded by: none
- Note: Headed Chromium under xvfb now retrieves and validates the official structured payload in live verification.
- Privacy waivers: none

## Update — 2026-08-21 — DEC-0010

- Type: implementation
- Implementation commit: `619c0eb34e1115b653529bf9f9a9eba467bb9fed` — feat: overlay live dining hours in frontend
- Superseded by: none
- Note: The client now overlays all sixteen matched locations while retaining the four unmatched café cards as embedded fallbacks.
- Privacy waivers: none

## Update — 2026-08-21 — DEC-0011

- Type: implementation
- Implementation commit: `c78ed77b7ae4fe2dd98295a5251a044d30954416` — feat: publish dining hours independently
- Superseded by: none
- Note: The separate Playwright, API, Redis, and scheduled publishing path is now implemented independently of library updates.
- Privacy waivers: none

## Update — 2026-08-21 — DEC-0012

- Type: implementation
- Implementation commit: `e62c9e4a67be52ca2a0419e9aa08d65a2485a2d8` — feat: normalize Columbia dining hours
- Superseded by: none
- Note: Structured daily intervals now drive availability while descriptive and exact closure statuses are preserved.
- Privacy waivers: none

## DEC-0014 — Use an independent recreation-hours pipeline

- Date: 2026-08-21
- Owner: user
- Status at record: active
- Decision: LionHour will publish Dodge Fitness Center and Uris Pool through a separate browser-backed recreation-hours pipeline, with Uris Pool inheriting Dodge closures while retaining its own hours and independent maintenance closures.
- Rationale: Recreation data needs source-specific acquisition and parent-facility rules without coupling failures to library or dining updates.
- Scope: Recreation source acquisition, snapshot schema, scheduled publishing, Vercel API, Redis storage, frontend overlay, maintenance statuses, and fallback behavior.
- Implementation: pending
- Recorded against HEAD: `f04e58586c4e2f53995850967b0bbbe927dadee8`
- Supersedes: none
- Evidence: `docs/superpowers/specs/2026-08-21-live-recreation-hours-design.md` and user approval on 2026-08-21.
- Privacy waivers: none

## DEC-0015 — Expand Recreation coverage and prioritize specific official notices

- Date: 2026-08-21
- Owner: user
- Status at record: active
- Decision: LionHour will cover Dodge, its five independently scheduled spaces, Uris Pool, Barnard Fitness Center, and explicitly confirmed student-accessible facilities while resolving official sources by specificity, effective date, and modification priority without inventing missing hours.
- Rationale: Building-wide schedules alone can misrepresent room, pool, event, seasonal, maintenance, reservation, and access availability.
- Scope: Recreation catalog, source policy, seasonal resolution, modified-hours handling, nested Dodge UI, Barnard access, conflict states, and validation.
- Implementation: pending
- Recorded against HEAD: `00766b89ed75cced738839bff33751adc1475a86`
- Supersedes: none
- Evidence: `docs/superpowers/specs/2026-08-21-live-recreation-hours-design.md`, `docs/superpowers/plans/2026-08-21-live-recreation-hours.md`, and user approval on 2026-08-21.
- Privacy waivers: none

## Update — 2026-08-21 — DEC-0014

- Type: implementation
- Implementation commit: `1c62328f6555bdf985c44d437aa11be2a972f3ee` — feat: show live recreation spaces
- Superseded by: none
- Note: This completion commit makes the independent browser scraper, scheduled publisher, API and Redis path, guarded frontend hydration, and parent-aware Recreation interface reachable together.
- Privacy waivers: none

## Update — 2026-08-21 — DEC-0015

- Type: implementation
- Implementation commit: `1c62328f6555bdf985c44d437aa11be2a972f3ee` — feat: show live recreation spaces
- Superseded by: none
- Note: This completion commit makes the fixed facility hierarchy, source-priority resolver, five nested Dodge spaces, Barnard access policy, explicit conflict states, and no-guessing interface reachable together.
- Privacy waivers: none

## DEC-0016 — Fail closed on incomplete recreation evidence

- Date: 2026-08-22
- Owner: agent
- Status at record: active
- Decision: Recreation snapshots will represent timed restrictions separately from operating intervals, require target-specific evidence identity, reject partially parsed known-target notices, and publish unbounded seasonal schedules only as verification-unavailable states.
- Rationale: Partial or ambiguous official-source interpretation can silently invent availability or omit a higher-priority closure, so completeness and provenance must be validated before publication.
- Scope: Recreation acquisition, parsing, resolution, snapshot schema, server and client validation, status rendering, and deployment migration policy.
- Implementation: recorded in update event below
- Recorded against HEAD: `37069f9d5ad2bc83ca9b79714caeea41bfa4bddc`
- Supersedes: none
- Evidence: `docs/superpowers/specs/2026-08-21-live-recreation-hours-design.md`, `.superpowers/sdd/2026-08-21-live-recreation-hours/final-review.md`, and the approved final repair review.
- Privacy waivers: none

## Update — 2026-08-22 — DEC-0016

- Type: implementation
- Implementation commit: `37069f9d5ad2bc83ca9b79714caeea41bfa4bddc` — fix: reject partial recreation notices
- Superseded by: none
- Note: The completed repair enforces explicit restrictions, exact or unavailable seasonal evidence, target-specific provenance, and all-or-nothing handling of catalog-target modification notices.
- Privacy waivers: none

## DEC-0017 — Replace the Lerner package card with the Student Mail Center

- Date: 2026-08-23
- Owner: user
- Status at record: active
- Decision: The first live Student Life and Services release will replace the outdated Lerner Package Center card with the Student Mail Center at Wien Hall, Lower Level.
- Rationale: The current official Columbia Mail source identifies the student-facing mail facility and its published hours at Wien Hall rather than Lerner Hall.
- Scope: Student Life and Services venue identity, location metadata, live-hours source catalog, scraper mapping, fallback data, tests, and operating documentation.
- Implementation: pending
- Recorded against HEAD: `a55cd12003209b016b088aa7d58b22865063c63a`
- Supersedes: none
- Evidence: User approval during the 2026-08-23 Student Life and Services planning interview and https://mailservices.columbia.edu/content/locations-hours.
- Privacy waivers: none

## DEC-0018 — Represent health-service access modes explicitly

- Date: 2026-08-23
- Owner: user
- Status at record: active
- Decision: Live Student Life and Services cards for Columbia Health will distinguish walk-in, appointment-only, virtual-only, phone-support, and closed availability instead of treating staffed office hours as generic open hours.
- Rationale: The official source publishes materially different access modes, and a generic open badge could mislead students about whether they can receive service in person.
- Scope: Student-services snapshot schema, health-source parser, status resolver, badges and expanded details, accessibility copy, fallback data, and tests.
- Implementation: pending
- Recorded against HEAD: `a55cd12003209b016b088aa7d58b22865063c63a`
- Supersedes: none
- Evidence: User approval during the 2026-08-23 Student Life and Services planning interview and https://www.health.columbia.edu/content/hours-and-locations.
- Privacy waivers: none

## DEC-0019 — Isolate Student Life source failures

- Date: 2026-08-23
- Owner: user
- Status at record: active
- Decision: The live Student Life and Services pipeline will publish successful source updates independently while retaining the last known-good data and a visible stale or verification state for any failed source.
- Rationale: A failure in one unrelated source, especially the external Bookstore storefront, should not prevent fresher official Lerner, Mail Center, or Columbia Health schedules from reaching users.
- Scope: Source acquisition, per-source snapshot metadata, last-known-good merge behavior, API validation, frontend freshness indicators, workflow reporting, and tests.
- Implementation: pending
- Recorded against HEAD: `a55cd12003209b016b088aa7d58b22865063c63a`
- Supersedes: none
- Evidence: User approval during the 2026-08-23 Student Life and Services planning interview.
- Privacy waivers: none

## DEC-0020 — Expand live Columbia Health coverage in v1

- Date: 2026-08-23
- Owner: user
- Status at record: active
- Decision: The first live Student Life and Services release will add Alice! Health Promotion and the Student Health Insurance Office alongside the five Columbia Health services already represented in LionTime.
- Rationale: The shared official Columbia Health source publishes actionable availability for both services, so excluding them would leave useful student-facing hours out of the initial live release.
- Scope: Student Life and Services venue catalog, embedded fallbacks, health-source parsing, live snapshot schema, rendering, navigation counts, tests, and documentation.
- Implementation: pending
- Recorded against HEAD: `a55cd12003209b016b088aa7d58b22865063c63a`
- Supersedes: none
- Evidence: User approval during the 2026-08-23 Student Life and Services planning interview and https://www.health.columbia.edu/content/hours-and-locations.
- Privacy waivers: none

## DEC-0021 — Prioritize dated Lerner calendar exceptions

- Date: 2026-08-23
- Owner: user
- Status at record: active
- Decision: Lerner Hall live hours will use the published weekday schedule as a recurring baseline and apply dated calendar entries as authoritative building-level exceptions, failing to a verification state when an exception is ambiguous.
- Rationale: Lerner identifies its calendar as the most current source and warns that holidays, breaks, and other circumstances can change ordinary building hours.
- Scope: Lerner acquisition and parsing, source-priority resolution, exception schema, verification behavior, tests, and operations documentation.
- Implementation: pending
- Recorded against HEAD: `a55cd12003209b016b088aa7d58b22865063c63a`
- Supersedes: none
- Evidence: User approval during the 2026-08-23 Student Life and Services planning interview and https://lernerhall.columbia.edu/.
- Privacy waivers: none

## DEC-0022 — Restrict Bookstore hours to official sources

- Date: 2026-08-23
- Owner: user
- Status at record: active
- Decision: Columbia Bookstore hours will come only from the official Barnes and Noble storefront or official structured endpoints it calls, using browser-backed acquisition when necessary and never substituting crowd-sourced listings.
- Rationale: Official-source provenance is more important than apparent freshness for student-facing status, and unverified third-party hours could incorrectly report whether the store is open.
- Scope: Bookstore acquisition, source allowlist, provenance validation, fallback behavior, verification status, tests, and operating documentation.
- Implementation: pending
- Recorded against HEAD: `a55cd12003209b016b088aa7d58b22865063c63a`
- Supersedes: none
- Evidence: User approval during the 2026-08-23 Student Life and Services planning interview and https://columbia.bncollege.com/.
- Privacy waivers: none

## DEC-0023 — Use an independent Student Life hours pipeline

- Date: 2026-08-23
- Owner: user
- Status at record: active
- Decision: Live Student Life and Services data will use a dedicated student-services-hours API, Redis namespace, scheduled workflow, and browser hydration client with four source adapters.
- Rationale: Student Life requires access-aware statuses and per-source retention semantics that should remain isolated from the Library, Dining, and Recreation data contracts.
- Scope: API route, snapshot schema and store, scraper orchestration, GitHub Actions workflow, browser client, shared update-secret authentication, Vercel configuration, tests, and operations documentation.
- Implementation: pending
- Recorded against HEAD: `6787e7f6bdf6499397cfb784907bf787105ad359`
- Supersedes: none
- Evidence: User approval during the 2026-08-23 Student Life and Services planning interview.
- Privacy waivers: none

## DEC-0024 — Bound Student Life freshness claims

- Date: 2026-08-23
- Owner: user
- Status at record: active
- Decision: Student Life sources will refresh every four hours over a fourteen-day Eastern-time horizon, remain live through eight hours, display stale through twenty-four hours, and then stop asserting open or closed status while retaining details as needs verification.
- Rationale: Time-bounded status claims preserve utility through short source outages without allowing outdated Health, Mail, Lerner, or Bookstore schedules to appear current indefinitely.
- Scope: Workflow cadence, snapshot dates, per-source freshness calculation, status resolver, open-now counts and filters, detail rendering, cache policy, tests, and operations documentation.
- Implementation: pending
- Recorded against HEAD: `6787e7f6bdf6499397cfb784907bf787105ad359`
- Supersedes: none
- Evidence: User approval during the 2026-08-23 Student Life and Services planning interview.
- Privacy waivers: none

## DEC-0025 — Activate Student Life sources independently

- Date: 2026-08-23
- Owner: user
- Status at record: active
- Decision: Initial production rollout will activate each Student Life source after its first validated publication while uninitialized sources retain embedded fallback data and show needs verification, and the footer will report the number of live sources.
- Rationale: One difficult source should not delay useful verified data for the other cards, while the product must not describe the full feature as live until all four sources have succeeded.
- Scope: Initial seeding, API uninitialized-source representation, browser fallback behavior, footer copy, deployment checks, rollback, tests, and operating documentation.
- Implementation: pending
- Recorded against HEAD: `6787e7f6bdf6499397cfb784907bf787105ad359`
- Supersedes: none
- Evidence: User approval during the 2026-08-23 Student Life and Services planning interview.
- Privacy waivers: none

## DEC-0026 — Keep restricted access out of Open now counts

- Date: 2026-08-23
- Owner: agent
- Status at record: active
- Decision: Student Life cards with only appointment-only, virtual-only, or phone-support availability will not count as open or match the Open now filter, while active walk-in and open-access availability will.
- Rationale: The existing Open now language implies immediate physical access, and counting restricted access would recreate the misleading generic-open behavior the access-aware design is intended to prevent.
- Scope: Current-status resolution, category counts, status filters, badges, accessibility copy, tests, and the Student Life implementation plan.
- Implementation: pending
- Recorded against HEAD: `6787e7f6bdf6499397cfb784907bf787105ad359`
- Supersedes: none
- Evidence: `/Users/raymondwang/PersonalProjects/LionTime/docs/superpowers/plans/2026-08-23-live-student-services-hours.md`.
- Privacy waivers: none

## DEC-0027 — Correct the known Lehman meridiem anomaly

- Date: 2026-08-23
- Owner: user
- Status at record: active
- Decision: LionHour will interpret Lehman's exact published 9:00 PM to 5:00 PM anomaly as 9:00 AM to 5:00 PM while preserving source cells marked Closed and retaining the safety fallback for any different unapproved overnight interval.
- Rationale: The official Lehman calendar contains a repeated, apparent AM/PM typo, and the user approved the narrow correction so valid live Lehman hours can replace the embedded schedule without weakening unrelated validation.
- Scope: Lehman library source normalization, scraper output, closed-day handling, fallback behavior, and regression tests.
- Implementation: pending
- Recorded against HEAD: `f46d392eed3c2c0f7da95b9ae59d116b191deb4d`
- Supersedes: DEC-0009
- Evidence: `scrape.py`, `tests/test_scrape.py`, and the user-approved interpretation of the official Lehman hours page on 2026-08-23.
- Privacy waivers: none

## Update — 2026-08-23 — DEC-0009

- Type: supersession
- Implementation commit: not applicable
- Superseded by: DEC-0027
- Note: The broad Lehman embedded fallback is replaced by a narrow correction for the exact known meridiem anomaly; other unexpected overnight intervals remain unapproved.
- Privacy waivers: none

## DEC-0028 — Resolve Dining transition and Fall hours from four official sources

- Date: 2026-08-23
- Owner: user
- Status at record: active
- Decision: LionHour Dining will merge Columbia's structured location feed with the official NSOP 2026, Labor Day 2026, and Fall 2026 articles using exact Labor Day venue exceptions first, dated feed periods including closures second, the Fall baseline from September 8 through December 23 third, and Hours not published otherwise; restricted NSOP sessions remain a separate service that never counts a venue as open.
- Rationale: The structured feed does not currently cover the full transition into Fall, while the official articles provide complementary evidence with different location and access specificity that must not be conflated.
- Scope: Dining article acquisition and parsing, evidence resolution, schema version 2 provenance, dual-version API and browser compatibility, restricted-service rendering, open counts and filters, tests, and publication workflow.
- Implementation: pending
- Recorded against HEAD: `9aac577c04e232ab309f29136be892c73f48d7b3`
- Supersedes: none
- Evidence: `docs/superpowers/plans/2026-08-23-dining-transition-and-fall-hours.md`, official Columbia Dining source pages, and the successful live four-source scrape on 2026-08-23.
- Privacy waivers: none

## DEC-0029 — Pair access context with temporal Student Life status

- Date: 2026-08-23
- Owner: user
- Status at record: active
- Decision: Student Life cards will show an access-context badge to the left of a temporal Open, Closing soon, Closed, or Needs verification badge, and any currently active published availability including generic office hours or restricted access will count in Open now because its access limitation remains visible beside the status.
- Rationale: Separating access context from temporal state lets students see that an office, appointment channel, virtual service, drop-in, or phone service is currently available without presenting all availability as unrestricted walk-in access.
- Scope: Student Life access types, status resolution, badges, section counts, Open now and Closing soon filters, expanded details, accessibility copy, tests, and implementation plan interpretation.
- Implementation: pending
- Recorded against HEAD: `ae7253f46593dca17bc3304683c8965ac9d9a89f`
- Supersedes: DEC-0026
- Evidence: User-approved recommendation during the 2026-08-23 Student Life live-hours implementation interview.
- Privacy waivers: none

## Update — 2026-08-23 — DEC-0026

- Type: supersession
- Implementation commit: not applicable
- Superseded by: DEC-0029
- Note: Restricted and generic availability may now count as active when an adjacent access-context badge makes the limitation explicit.
- Privacy waivers: none

## DEC-0030 — Parse publisher-controlled rendered Student Life hours

- Date: 2026-08-23
- Owner: shared
- Status at record: active
- Decision: The live Bookstore adapter will parse the identified STORE HOURS block visibly rendered by the official Columbia B&N storefront, and the Lerner adapter will parse the titled Google Calendar iframe directly embedded by Lerner Hall, without bypassing site controls or accepting independently discovered third-party pages.
- Rationale: Live browser verification showed that these are the actual publisher-controlled hour surfaces, while the draft Bookstore JSON shape and same-origin Lerner calendar route are not the formats currently published.
- Scope: Bookstore and Lerner acquisition, provenance validation, parsers, fixtures, live verification, failure isolation, source policy, and operations documentation.
- Implementation: pending
- Recorded against HEAD: `ae7253f46593dca17bc3304683c8965ac9d9a89f`
- Supersedes: none
- Evidence: Official source pages, the successful four-source live scrape on 2026-08-23, and the user's requirement to retain Bookstore tracking only when official live hours are available.
- Privacy waivers: none

## DEC-0031 — Retain Dining evidence independently without bypassing challenges

- Date: 2026-08-23
- Owner: user
- Status at record: active
- Decision: LionHour will publish a bounded attempt result for each official Dining source, treat managed security challenges as immediate source failures without bypassing them, retain each source's last successful normalized evidence independently, and preserve the existing public snapshot during first-run state initialization.
- Rationale: One challenged article should not block fresh data from the other official sources or erase previously validated hours, while Columbia's security controls and the browser-facing snapshot contract must remain intact.
- Scope: Dining browser acquisition, attempt-batch and retained-state schemas, Redis value migration, API resolution and compatibility, workflow logs, tests, and operations guidance.
- Implementation: pending
- Recorded against HEAD: `2eef5c6e3c3a3d8fc3edabf2ee6d4086eb9c6db1`
- Supersedes: none
- Evidence: `docs/superpowers/plans/2026-08-23-dining-source-retention.md` and the user-approved recommended behavior after the 2026-08-23 workflow failure diagnosis.
- Privacy waivers: none

## Update — 2026-08-23 — DEC-0017

- Type: implementation
- Implementation commit: `9e8c31e770a65b886a9e0fd16241b102b67e48cc` — Live scraper for Student services
- Superseded by: none
- Note: Replaces the Lerner Package Center card with the Student Mail Center fallback and live venue mapping.
- Privacy waivers: none

## Update — 2026-08-23 — DEC-0018

- Type: implementation
- Implementation commit: `9e8c31e770a65b886a9e0fd16241b102b67e48cc` — Live scraper for Student services
- Superseded by: none
- Note: Adds access-mode availability records and separate access-context rendering.
- Privacy waivers: none

## Update — 2026-08-23 — DEC-0019

- Type: implementation
- Implementation commit: `9e8c31e770a65b886a9e0fd16241b102b67e48cc` — Live scraper for Student services
- Superseded by: none
- Note: Stores and hydrates the four source records independently with retained last-successful data.
- Privacy waivers: none

## Update — 2026-08-23 — DEC-0020

- Type: implementation
- Implementation commit: `9e8c31e770a65b886a9e0fd16241b102b67e48cc` — Live scraper for Student services
- Superseded by: none
- Note: Adds Alice! Health Promotion and Student Health Insurance as live source venues.
- Privacy waivers: none

## Update — 2026-08-23 — DEC-0021

- Type: implementation
- Implementation commit: `9e8c31e770a65b886a9e0fd16241b102b67e48cc` — Live scraper for Student services
- Superseded by: none
- Note: Uses the official Lerner homepage baseline and directly embedded calendar exceptions.
- Privacy waivers: none

## Update — 2026-08-23 — DEC-0022

- Type: implementation
- Implementation commit: `9e8c31e770a65b886a9e0fd16241b102b67e48cc` — Live scraper for Student services
- Superseded by: none
- Note: Limits Bookstore parsing to verified publisher-controlled rendered hours.
- Privacy waivers: none

## Update — 2026-08-23 — DEC-0023

- Type: implementation
- Implementation commit: `9e8c31e770a65b886a9e0fd16241b102b67e48cc` — Live scraper for Student services
- Superseded by: none
- Note: Adds the dedicated API, Redis namespace, workflow, scraper, and browser client.
- Privacy waivers: none

## Update — 2026-08-23 — DEC-0024

- Type: implementation
- Implementation commit: `9e8c31e770a65b886a9e0fd16241b102b67e48cc` — Live scraper for Student services
- Superseded by: none
- Note: Implements the four-hour refresh, fourteen-day schedule horizon, and freshness states.
- Privacy waivers: none

## Update — 2026-08-23 — DEC-0025

- Type: implementation
- Implementation commit: `9e8c31e770a65b886a9e0fd16241b102b67e48cc` — Live scraper for Student services
- Superseded by: none
- Note: Preserves embedded fallbacks while source freshness and footer counts control live status.
- Privacy waivers: none

## Update — 2026-08-23 — DEC-0029

- Type: implementation
- Implementation commit: `9e8c31e770a65b886a9e0fd16241b102b67e48cc` — Live scraper for Student services
- Superseded by: none
- Note: Renders access context next to the temporal status and counts active published availability.
- Privacy waivers: none

## Update — 2026-08-23 — DEC-0030

- Type: implementation
- Implementation commit: `9e8c31e770a65b886a9e0fd16241b102b67e48cc` — Live scraper for Student services
- Superseded by: none
- Note: Uses the directly embedded Lerner calendar and the visible official Bookstore hours block.
- Privacy waivers: none

## Update — 2026-08-23 — DEC-0031

- Type: implementation
- Implementation commit: `442869a7255aeb5d9f0e9a15dd91c3546c8ee7d4` — Dining scraper fix
- Superseded by: none
- Note: Publishes bounded per-source attempts, detects managed challenges before article selectors, and retains last-successful Dining evidence behind the compatible public snapshot.
- Privacy waivers: none

## DEC-0032 — Track Café East live and require dated Joe holiday evidence

- Date: 2026-08-24
- Owner: user
- Status at record: active
- Decision: LionHour will update Café East from Lerner Hall's official Café East page as an independently retained fifth Dining source, keep the three Joe Coffee campus schedules embedded while Joe's official location pages omit operating hours, and never apply Joe holiday exceptions automatically unless the official page identifies a machine-verifiable year or exact dates.
- Rationale: Café East has a current first-party weekly schedule suitable for strict parsing, while Joe's regular-hours pages lack the required data and its undated holiday page could otherwise attach stale exceptions to the wrong year.
- Scope: Dining source acquisition, retained evidence, schema-version-3 public snapshots, migration compatibility, Café East browser hydration, Joe fallback policy, footer counts, tests, and operations guidance.
- Implementation: pending
- Recorded against HEAD: `316db6929c5dde81b5ecc399fdac01c1c8077a5c`
- Supersedes: none
- Evidence: `docs/superpowers/plans/2026-08-24-live-cafe-east-hours.md` and the official Lerner Hall and Joe Coffee source review completed on 2026-08-24.
- Privacy waivers: none

## DEC-0033 — Use Columbia primary hours and Barnard holiday closures for Milstein Library

- Date: 2026-08-24
- Owner: user
- Status at record: active
- Decision: LionHour will display Barnard College Library as Milstein Library, use Columbia Libraries' Barnard location calendar for primary daily hours, and apply exact holiday closures from Barnard Library's official hours page.
- Rationale: The Columbia calendar supplies machine-readable date-specific operating hours, while Barnard's page is the first-party source for named holiday changes and access context.
- Scope: Library venue identity, source acquisition, holiday precedence, snapshot validation, browser hydration, fallback behavior, tests, and library-hours documentation.
- Implementation: pending
- Recorded against HEAD: `143fe219036d527f8f4af8b45e296018062cda76`
- Supersedes: none
- Evidence: `docs/superpowers/plans/2026-08-24-live-milstein-library-hours.md` and the user-approved source links from the 2026-08-24 implementation conversation.
- Privacy waivers: none

## DEC-0034 — Add four Barnard dining venues from Dine On Campus

- Date: 2026-08-24
- Owner: shared
- Status at record: active
- Decision: LionHour will use Barnard's official Dine On Campus Hours of Operation page for date-specific hours and expose Hewitt Dining, Diana Center Cafe, and Bubble Tea & Sushi as Dining venues and Liz's Place as a Cafe. LeFrak Center or LeFrak Byte Kiosk will be excluded, and Barnard Kosher at Hewitt will remain part of Hewitt rather than a separate LionHour venue.
- Rationale: The source publishes first-party, date-specific schedules with closures and split service periods, while the four-card mapping follows the user's product taxonomy and Barnard's own four-location dining list.
- Scope: Barnard Dining source acquisition, venue identity and categories, retained evidence, public snapshot versioning, browser hydration, fallback behavior, tests, and Dining operations guidance.
- Implementation: pending
- Recorded against HEAD: `143fe219036d527f8f4af8b45e296018062cda76`
- Supersedes: none
- Evidence: `docs/superpowers/plans/2026-08-24-live-barnard-dining-hours.md`, Barnard's official Dine On Campus Hours of Operation page, and Barnard's Meal Plan FAQ reviewed on 2026-08-24.
- Privacy waivers: none

## DEC-0035 — Degrade Barnard Dining by source freshness and date coverage

- Date: 2026-08-24
- Owner: shared
- Status at record: active
- Decision: LionHour will preserve Barnard's true retained-success timestamp, warn after eight hours, stop counting the source as live after twenty-four hours, hydrate covered dates individually, accept either two or three complete source weeks, discover target venues independently of table count, and cap Barnard acquisition at seventy-five seconds inside a fifteen-minute workflow.
- Rationale: These rules address the adversarial review's stale-data, structural-fragility, partial-coverage, navigation-race, fixture, and runtime findings without weakening strict target validation or blocking other Dining sources.
- Scope: Barnard Dining source provenance, rendered-page parsing, week navigation, retained coverage, browser hydration, freshness UX, tests, workflow limits, rollout, and operations guidance.
- Implementation: pending
- Recorded against HEAD: `143fe219036d527f8f4af8b45e296018062cda76`
- Supersedes: none
- Evidence: `docs/superpowers/plans/2026-08-24-live-barnard-dining-hours.md` revised after the 2026-08-24 adversarial review and user approval.
- Privacy waivers: none

## DEC-0036 — Allow passive Dining challenge completion and verify live Barnard publication

- Date: 2026-08-24
- Owner: user
- Status at record: active
- Decision: LionHour will give each recognized Dining managed challenge one twelve-second passive grace period in ordinary headed Chromium before recording an isolated source failure, retain last-successful source evidence without bypassing security controls, and fail a configured publish workflow unless the public API validates as schema version 4 with all four approved Barnard Dining venues.
- Rationale: The deployed scraper was classifying Dine On Campus as challenged in roughly one tenth of a second, before ordinary browser verification could finish, while the green workflow status did not prove that users received Barnard hours.
- Scope: Dining browser navigation, challenge failure policy, workflow success criteria, production snapshot verification, tests, and operations guidance.
- Implementation: pending
- Recorded against HEAD: `b86d533cbcbe8016778b463bce7a788a8ee9261f`
- Supersedes: DEC-0031
- Evidence: `docs/superpowers/plans/2026-08-24-dining-challenge-grace-and-live-verification.md` and the user-approved implementation request on 2026-08-24.
- Privacy waivers: none

## Update — 2026-08-24 — DEC-0031

- Type: supersession
- Implementation commit: not applicable
- Superseded by: DEC-0036
- Note: Immediate challenge failure is replaced by one bounded passive grace period and public Barnard verification while source isolation, retained evidence, and the no-bypass policy remain active.
- Privacy waivers: none

## DEC-0037 — Reject automated Dining challenge bypass

- Date: 2026-08-24
- Owner: agent
- Status at record: active
- Decision: LionHour will not integrate CAPTCHA-solving or managed-challenge-bypass services for Dining; autonomous acquisition must use publisher-authorized machine access or an ordinary browser on a trusted network that Dine On Campus accepts.
- Rationale: Fresh hosted GitHub runners on Linux, macOS, and Windows and a Vercel serverless request were challenged or denied, while a solver would deliberately defeat the publisher's access control and add recurring cost, credential exposure, and brittle third-party dependency risk.
- Scope: Barnard and Columbia Dining acquisition architecture, runner selection, source policy, operating cost, credentials, and deployment guidance.
- Implementation: pending
- Recorded against HEAD: `6dfc94877ec9a5920ec8393624fec1100570584a`
- Supersedes: none
- Evidence: `docs/superpowers/plans/2026-08-24-hosted-macos-dining-runner.md`, `docs/superpowers/plans/2026-08-24-hosted-windows-dining-runner.md`, and the fixed Vercel egress probe completed on 2026-08-24.
- Privacy waivers: none

## DEC-0038 — Publish Barnard Dining from a trusted self-hosted runner

- Date: 2026-08-24
- Owner: shared
- Status at record: active
- Decision: LionHour will acquire Barnard Dining in ordinary headed Chromium on a repository-scoped, labeled macOS self-hosted runner kept awake on AC power, and will hydrate the four Barnard cards from a read-only projection of independently retained Barnard evidence instead of waiting for every combined Dining source to initialize.
- Rationale: The trusted-network runner loaded the official Barnard page without interaction while hosted runners were challenged, and the independent projection prevents unrelated challenged Columbia sources from blocking valid Barnard hours or being misrepresented as live.
- Scope: Dining workflow runner selection, local LaunchAgents, power behavior, public API contracts, retained-source projection, browser hydration, production verification, security boundaries, tests, and operations guidance.
- Implementation: recorded in update event below
- Recorded against HEAD: `058e4b945645f31b0505fa5b8fb5db083b2ab553`
- Supersedes: DEC-0036
- Evidence: `docs/superpowers/plans/2026-08-24-self-hosted-dining-runner.md` and successful production workflow run `32756463733` on 2026-08-24.
- Privacy waivers: none

## Update — 2026-08-24 — DEC-0036

- Type: supersession
- Implementation commit: not applicable
- Superseded by: DEC-0038
- Note: The passive challenge grace and retained-source isolation remain, but the hosted schema-version-4 publication gate is replaced by trusted-network acquisition and an independently validated Barnard projection.
- Privacy waivers: none

## Update — 2026-08-24 — DEC-0037

- Type: implementation
- Implementation commit: `5b8be351384a5cfa637198dff76343a8c96dfa2e` — fix(ci): run Dining on trusted Mac
- Superseded by: none
- Note: The repository-scoped labeled runner and AC-only keep-awake service implement autonomous ordinary-browser acquisition without a solver or managed-challenge bypass.
- Privacy waivers: none

## Update — 2026-08-24 — DEC-0038

- Type: implementation
- Implementation commit: `058e4b945645f31b0505fa5b8fb5db083b2ab553` — feat(dining): publish Barnard hours independently
- Superseded by: none
- Note: The completion commit adds the validated read-only Barnard projection, independent client overlay, deployment contract, verifier, tests, and operating documentation on top of the trusted runner.
- Privacy waivers: none

## DEC-0039 — Use Blue Gym availability as bounded Dodge fallback evidence

- Date: 2026-08-24
- Owner: user
- Status at record: active
- Decision: When official embedded calendar evidence shows Blue Gym open, LionHour will treat Dodge Fitness Center as open for that interval; otherwise it will prefer dated Dodge building hours and use the calendar's bounded daily envelope only as a lower-priority fallback that fails to verification when ambiguous.
- Rationale: Blue Gym cannot be open while its parent building is closed, and the publisher-embedded calendar supplies date-specific events that can prevent unnecessary verification without overriding direct building schedules or guessing through calendar gaps.
- Scope: Recreation calendar acquisition, source parsing, resolver priority, provenance validation, tests, scheduled publishing, and Dodge and Blue Gym frontend hours.
- Implementation: pending
- Recorded against HEAD: `37e56830f4d0a14b44b1a9b625ee9306a551cdbf`
- Supersedes: none
- Evidence: The official Columbia Recreation Hours of Operation page and the user-approved source rule in the 2026-08-24 implementation conversation.
- Privacy waivers: none

## Update — 2026-08-24 — DEC-0039

- Type: implementation
- Implementation commit: `5f881a599c54bd40abea89c30aa52ca1ba9b7b53` — fix(recreation): derive Dodge fallback from Blue Gym
- Superseded by: none
- Note: The Recreation scraper now captures three stabilized weeks from the publisher-embedded Blue Gym calendar, publishes Blue Gym open-recreation intervals, uses the daily calendar envelope as a lower-priority Dodge fallback, and preserves dated building schedules and explicit closures as stronger evidence.
- Privacy waivers: none

## DEC-0040 — Scrape every official Dodge activity-space calendar

- Date: 2026-08-24
- Owner: user
- Status at record: active
- Decision: LionHour will independently scrape the official embedded calendars for Blue Gym, Levien Gymnasium, Aerobics Room 4, and Functional Fitness Studio, while Squash Courts remains booking-only and only Blue Gym supplies fallback evidence for Dodge building hours.
- Rationale: The publisher provides room-specific schedules and closures in four separate Google Calendar embeds, so treating three of those rooms as unpublished loses available official evidence and mislabels their current state.
- Scope: Recreation calendar discovery, acquisition isolation, event identity validation, open and closure parsing, resolver evidence, tests, scheduled publishing, and the four Dodge activity-space rows.
- Implementation: pending
- Recorded against HEAD: `bf90fbe61cffc1804627acd1e9af1cef212f0a73`
- Supersedes: none
- Evidence: The official Columbia Recreation Hours of Operation page and the user's 2026-08-24 request to scrape the other activity-space calendars.
- Privacy waivers: none

## Update — 2026-08-24 — DEC-0040

- Type: implementation
- Implementation commit: `b828b482fbe91485a9705c8be238c5548b405161` — fix(recreation): scrape all activity calendars
- Superseded by: none
- Note: The Recreation scraper now acquires and validates the four official activity-space calendars independently, publishes each room's open or explicit closure state, and reserves Dodge fallback evidence for Blue Gym alone.
- Privacy waivers: none

## DEC-0041 — Exclude Squash Courts from LionHour

- Date: 2026-08-24
- Owner: user
- Status at record: active
- Decision: LionHour will omit Squash Courts from the Recreation catalog and Dodge activity-space interface while continuing to publish the four official calendar-backed activity spaces and using only Blue Gym for Dodge fallback evidence.
- Rationale: Squash Courts currently has only a reservation portal rather than published hours, so displaying it as an item adds an unhelpful permanent unavailable state.
- Scope: Recreation catalog identity, snapshot schema, source parsing, embedded fallback data, client hydration, UI counts, tests, operations documentation, scheduled publishing, and the live Dodge space list.
- Implementation: pending
- Recorded against HEAD: `5d53f387aee594f27027c5af9a69fca7a2b7d0c2`
- Supersedes: DEC-0040
- Evidence: The user's 2026-08-24 request to remove Squash Courts as an item for now.
- Privacy waivers: none

## Update — 2026-08-24 — DEC-0040

- Type: supersession
- Implementation commit: not applicable
- Superseded by: DEC-0041
- Note: The four calendar-backed activity spaces remain live, but the booking-only Squash Courts row is removed from the product catalog and interface.
- Privacy waivers: none

## DEC-0042 — Hide Squash Courts without removing its data path

- Date: 2026-08-24
- Owner: user
- Status at record: active
- Decision: LionHour will continue parsing, validating, storing, and hydrating Squash Courts as a booking-only Dodge space but will filter it out of the visible Dodge activity-space list for now.
- Rationale: Preserving the underlying identity and parsing path keeps future published-hours support available, while hiding the permanent booking-only state removes an unhelpful row from the current interface.
- Scope: Recreation client presentation filtering, visible space counts, tests, operations documentation, and the live Dodge activity-space list; backend acquisition, parsing, schema, and API data remain unchanged.
- Implementation: pending
- Recorded against HEAD: `5d53f387aee594f27027c5af9a69fca7a2b7d0c2`
- Supersedes: DEC-0041
- Evidence: The user's 2026-08-24 clarification to retain Squash Courts parsing and remove only its visible row.
- Privacy waivers: none

## Update — 2026-08-24 — DEC-0041

- Type: supersession
- Implementation commit: not applicable
- Superseded by: DEC-0042
- Note: Removing Squash Courts from the catalog and data contract is replaced by presentation-only filtering that preserves all underlying logic.
- Privacy waivers: none

## Update — 2026-08-24 — DEC-0042

- Type: implementation
- Implementation commit: `749eef5067dac64852045b8b21483d1ed929c357` — fix(recreation): hide Squash Courts row
- Superseded by: none
- Note: The client continues strict validation of the five-space Recreation snapshot and filters only Squash Courts before building the visible Dodge activity-space list and verification state.
- Privacy waivers: none

## DEC-0043 — Nest Uris Pool under Dodge in LionHour

- Date: 2026-08-24
- Owner: user
- Status at record: active
- Decision: LionHour will render Uris Pool as a Dodge `View spaces` subsection instead of a separate Fitness card while retaining its independent facility identity, hours, validation, parsing, storage, and API data.
- Rationale: Uris Pool is physically part of Dodge and is more useful beside the other Dodge spaces, while preserving its independent data contract keeps its split swim schedule, maintenance state, and parent-closure rules intact.
- Scope: Fitness card hierarchy, sidebar and section counts, embedded fallback presentation, Recreation client projection, tests, and operations guidance; Recreation acquisition, schema, and API identity remain unchanged.
- Implementation: pending
- Recorded against HEAD: `b4f90eac52e06476a293fe50747cc3748b9543ee`
- Supersedes: none
- Evidence: The user-approved bounded design in the 2026-08-24 Uris Pool hierarchy implementation conversation.
- Privacy waivers: none

## Update — 2026-08-24 — DEC-0043

- Type: implementation
- Implementation commit: `376314aa928a7ac544e475c062825969871ee660` — feat(recreation): nest Uris Pool under Dodge
- Superseded by: none
- Note: The client projects the independently validated Uris day into Dodge's five-row visible space list, retains embedded pool fallback hours, removes the duplicate top-level card from counts and rendering, and preserves nested search discovery.
- Privacy waivers: none

## DEC-0044 — Use a bounded manual Barnard Fitness schedule

- Date: 2026-08-24
- Owner: user
- Status at record: active
- Decision: LionHour will treat the user-confirmed Barnard Fitness schedule as a trusted manual override from August 24 through September 7, 2026, and will resume verification-required behavior on September 8 because no closing time was confirmed.
- Rationale: The publisher page does not expose an exact machine-readable date range, while the confirmed temporary schedule supplies complete hours only through September 7.
- Scope: Recreation evidence provenance, scraper resolution priority, server and client validation, tests, scheduled snapshot publishing, and the Barnard Fitness card.
- Implementation: pending
- Recorded against HEAD: `5b87e0ab4525cceade193df7c34795e5c314add7`
- Supersedes: none
- Evidence: The user-approved bounded override design in the 2026-08-24 Barnard Fitness implementation conversation.
- Privacy waivers: none

## Update — 2026-08-24 — DEC-0044

- Type: implementation
- Implementation commit: `db1ebcf3996d747fe105122cd61e9cefb10d605c` — fix(recreation): add bounded Barnard gym hours
- Superseded by: none
- Note: The Recreation scraper now injects the exact temporary Barnard schedule with dedicated manual provenance, and both validators enforce its dates, payload, target, and September 7 expiration.
- Privacy waivers: none

## DEC-0045 — Resume rolling Barnard Fitness live hours

- Date: 2026-08-24
- Owner: user
- Status at record: active
- Decision: Beginning September 8, 2026, LionHour will publish the weekly schedule displayed on Barnard's Fitness Center page as rolling live hours and show a small note while the page still carries its stale Summer 2026 heading.
- Rationale: Barnard publishes usable weekly operating times without exact effective dates, and the user prefers continued live source authority after the temporary manual schedule expires.
- Scope: Barnard Recreation parsing, rolling evidence coverage, source provenance, card metadata, tests, operations guidance, and scheduled Recreation publishing.
- Implementation: pending
- Recorded against HEAD: `39b141cdb9755fbbd181fc0c201055ba50de832c`
- Supersedes: DEC-0044
- Evidence: The user-approved bounded design and stale-heading note requirement in the 2026-08-24 Barnard Fitness follow-up conversation.
- Privacy waivers: none

## Update — 2026-08-24 — DEC-0044

- Type: supersession
- Implementation commit: not applicable
- Superseded by: DEC-0045
- Note: The manual schedule still ends September 7, but its former verification-required successor is replaced by rolling live Barnard website hours.
- Privacy waivers: none

## Update — 2026-08-24 — DEC-0045

- Type: implementation
- Implementation commit: `f948f9de3f12a9cc444b9161636650ac8341757d` — feat(recreation): resume live Barnard gym hours
- Superseded by: none
- Note: The Recreation scraper now resumes complete Barnard weekly schedules on September 8, preserves access and provenance across bounded gaps, and renders the Summer 2026 warning as small metadata.
- Privacy waivers: none

## DEC-0046 — Use Vercel Web Analytics for site visits

- Date: 2026-08-26
- Owner: user
- Status at record: active
- Decision: LionHour will use Vercel Web Analytics' framework-free loader to collect anonymized aggregate site-visit analytics.
- Rationale: The static HTML site can use Vercel's built-in, cookie-free analytics without a client framework, additional bundled dependency, or third-party service.
- Scope: The production page loader, Vercel project Analytics dashboard, and aggregate visitor reporting.
- Implementation: pending
- Recorded against HEAD: `970f09392a74c15926d7cefdde8d8ef8b803ddbd`
- Supersedes: none
- Evidence: The user's 2026-08-26 request to add Vercel Web Analytics.
- Privacy waivers: none

## DEC-0047 — Route LionTime run updates through the Hermes Telegram bot

- Date: 2026-08-26
- Owner: user
- Status at record: active
- Decision: LionHour will have GitHub Actions send all completed Library, Dining, Recreation, and Student Life workflow updates directly to the same Telegram bot and chat used by Hermes, without routing delivery through the local Hermes gateway.
- Rationale: A single Telegram conversation centralizes personal Hermes messages and LionHour operational updates while direct GitHub delivery remains available when the MacBook is off.
- Scope: GitHub Actions notification workflow, repository Telegram secrets, run-summary formatting, failure delivery, and Telegram chat destination.
- Implementation: pending
- Recorded against HEAD: `9677467d9af452fce651470a273940d06efb1ec0`
- Supersedes: none
- Evidence: The user's 2026-08-26 clarification that alerts should send separately from Hermes while using the same Telegram bot for a centralized location.
- Privacy waivers: none

## Update — 2026-08-26 — DEC-0047

- Type: implementation
- Implementation commit: `ac1348870636226201b6fea66ca9f03eef358154` — feat: send LionTime workflow updates to Telegram
- Superseded by: none
- Note: Added reusable direct Telegram delivery and all four workflow notifications with tested validated-run summaries and failure links.
- Privacy waivers: none

## DEC-0048 — Track poster performance with permanent QR routes

- Date: 2026-08-27
- Owner: user
- Status at record: active
- Decision: LionHour will track five permanent poster-specific QR routes using aggregate Upstash counters, uncached temporary redirects, 400-day daily retention, and a secret-protected ranking endpoint.
- Rationale: Separate Dodge, Butler, General Dining, Ferris, and Hewitt routes allow poster placement performance to be compared without retaining visitor identifiers or depending on a managed QR provider.
- Scope: Public QR URLs, Vercel routing and functions, aggregate Redis keys and retention, private statistics access, tests, and operations guidance.
- Implementation: pending
- Recorded against HEAD: `e6d746ef0739168d2d41269c3c2238c2d0796923`
- Supersedes: none
- Evidence: The user's approved five-poster QR tracking design in the 2026-08-27 implementation conversation.
- Privacy waivers: none

## Update — 2026-08-27 — DEC-0048

- Type: implementation
- Implementation commit: `c1774dccede01265234dce1b4ac45c9d2e4c90e6` — feat(qr): track poster scans
- Superseded by: none
- Note: Added five permanent poster routes, aggregate all-time and bounded daily counters, resilient uncached redirects, authenticated rankings, tests, and deployment guidance.
- Privacy waivers: none

## DEC-0049 — Include QR rankings in the site-views Telegram report

- Date: 2026-08-27
- Owner: user
- Status at record: active
- Decision: LionHour's six-hour site-views Telegram report will include authenticated current-day and all-time rankings for all five QR posters while degrading to an unavailable notice without suppressing site metrics when QR reporting fails.
- Rationale: The existing report provides one recurring place to compare poster performance, while independent failure handling preserves the established site-traffic report during QR endpoint or configuration problems.
- Scope: The scheduled and manually dispatched site-views workflow, GitHub Actions secret usage, QR response validation, Telegram message formatting, tests, and operations guidance.
- Implementation: pending
- Recorded against HEAD: `dcbf233c36b3fa1b0549ccbf5374011d73c940ac`
- Supersedes: none
- Evidence: The user's 2026-08-27 request to add QR scan counts to the existing Telegram workflow.
- Privacy waivers: none

## DEC-0050 — Preserve verified Labor Day intervals during a source challenge

- Date: 2026-08-29
- Owner: user
- Status at record: active
- Decision: When the Labor Day 2026 Dining page is challenge-blocked, LionHour will publish the user-supplied, officially verified September 4-7 intervals for that one bounded schedule.
- Rationale: Columbia will not provide automated access, and the attached official PDF supplies exact, date-limited hours without guessing or bypassing the protection.
- Scope: Dining Labor Day acquisition fallback, published Dining snapshot, and regression coverage.
- Implementation: pending
- Recorded against HEAD: `7e9dbeba470a4fdb6dfc7ce56aff650419ffd26b`
- Supersedes: none
- Evidence: User-supplied official Labor Day 2026 Operating Hours PDF reviewed on 2026-08-29.
- Privacy waivers: none

## Update — 2026-08-29 — DEC-0050

- Type: implementation
- Implementation commit: `ff1d1c66e934216f6ad8b45522f1b6490b48f8fd` — Preserve verified Labor Day intervals during source challenges
- Superseded by: none
- Note: The verified September 4-7 Labor Day payload now succeeds only when the official Labor Day source returns a managed challenge.
- Privacy waivers: none

## DEC-0051 — Publish a LionHour privacy policy for current measurement and feedback data

- Date: 2026-08-29
- Owner: user
- Status at record: active
- Decision: LionHour will publish a footer-linked privacy policy naming the operator and explaining that aggregate website views, aggregate QR scans, and feedback submissions are collected to improve site performance.
- Rationale: Visitors need a clear disclosure of the service's current measurement and feedback practices before any advertising integration.
- Scope: Footer navigation, public privacy notice, Vercel Web Analytics, Upstash QR counters, and the Google Forms/Sheets feedback workflow.
- Implementation: pending
- Recorded against HEAD: `1cfe0a0c7c11bd35ebe9613bfa54bb96fa66e1f4`
- Supersedes: none
- Evidence: User request on 2026-08-29 to add a privacy-policy link and disclose LionHour's operator, website views, QR tracking, feedback, purpose, and Google Sheets storage.
- Privacy waivers: none

## DEC-0052 — Identify Gapless Labs as LionHour’s operator

- Date: 2026-08-29
- Owner: user
- Status at record: active
- Decision: LionHour’s public privacy policy will identify Gapless Labs as the site operator.
- Rationale: Visitors need a consistent organization name for the party responsible for the privacy notice and site operations.
- Scope: Public privacy policy and any future operator disclosures.
- Implementation: pending
- Recorded against HEAD: `1cfe0a0c7c11bd35ebe9613bfa54bb96fa66e1f4`
- Supersedes: none
- Evidence: User request on 2026-08-29 to label LionHour as operated by Gapless Labs.
- Privacy waivers: none

## DEC-0053 — Expand permanent QR tracking to seven poster routes

- Date: 2026-08-30
- Owner: user
- Status at record: active
- Decision: LionHour will add permanent Plug and Feedback QR routes to the existing five poster-specific aggregate trackers.
- Rationale: Separate Plug and Feedback counters let their poster performance be compared under the same privacy-preserving measurement model as the existing placements.
- Scope: Public QR URLs, approved poster registry, aggregate Redis fields, private statistics response, tests, and operations guidance.
- Implementation: pending
- Recorded against HEAD: `a5c01dc3aa8793d9228d8acfa83819007bd52a2b`
- Supersedes: DEC-0048
- Evidence: The user-approved bounded seven-poster QR design in the 2026-08-30 implementation conversation.
- Privacy waivers: none

## DEC-0054 — Report all seven QR posters through Telegram

- Date: 2026-08-30
- Owner: user
- Status at record: active
- Decision: LionHour's site-views Telegram workflow will validate and report Plug and Feedback alongside the existing five QR posters.
- Rationale: Recurring reports must accept the expanded statistics contract so the two new placements remain visible without weakening payload validation.
- Scope: Site-views GitHub Actions workflow, QR response validation, Telegram rankings, and regression tests.
- Implementation: pending
- Recorded against HEAD: `a5c01dc3aa8793d9228d8acfa83819007bd52a2b`
- Supersedes: DEC-0049
- Evidence: The user-approved bounded seven-poster QR design in the 2026-08-30 implementation conversation.
- Privacy waivers: none

## Update — 2026-08-30 — DEC-0048

- Type: supersession
- Implementation commit: not applicable
- Superseded by: DEC-0053
- Note: The original five-route contract is expanded to include Plug and Feedback under the same aggregate tracking policy.
- Privacy waivers: none

## Update — 2026-08-30 — DEC-0049

- Type: supersession
- Implementation commit: not applicable
- Superseded by: DEC-0054
- Note: The original five-poster Telegram contract is expanded to validate and report all seven approved routes.
- Privacy waivers: none

## DEC-0055 — Expand permanent QR tracking to eight poster routes

- Date: 2026-08-30
- Owner: user
- Status at record: active
- Decision: LionHour will add a permanent Orientation QR route to the seven existing poster-specific aggregate trackers.
- Rationale: A separate Orientation counter lets that campaign's performance be compared under the same privacy-preserving measurement model as the other placements.
- Scope: Public QR URLs, approved poster registry, aggregate Redis fields, private statistics response, tests, and operations guidance.
- Implementation: pending
- Recorded against HEAD: `aeb1d561f96ee5fc315f777413f0990d154f3c0c`
- Supersedes: DEC-0053
- Evidence: The user-approved bounded eight-poster QR design in the 2026-08-30 implementation conversation.
- Privacy waivers: none

## DEC-0056 — Report all eight QR posters through Telegram

- Date: 2026-08-30
- Owner: user
- Status at record: active
- Decision: LionHour's site-views Telegram workflow will validate and report Orientation alongside the seven existing QR posters.
- Rationale: Recurring reports must accept the expanded statistics contract so Orientation remains visible without weakening payload validation.
- Scope: Site-views GitHub Actions workflow, QR response validation, Telegram rankings, and regression tests.
- Implementation: pending
- Recorded against HEAD: `aeb1d561f96ee5fc315f777413f0990d154f3c0c`
- Supersedes: DEC-0054
- Evidence: The user-approved bounded eight-poster QR design in the 2026-08-30 implementation conversation.
- Privacy waivers: none

## Update — 2026-08-30 — DEC-0053

- Type: implementation
- Implementation commit: `aeb1d561f96ee5fc315f777413f0990d154f3c0c` — Expand QR tracking to seven poster routes
- Superseded by: none
- Note: Added Plug and Feedback to the permanent tracker, authenticated statistics response, Telegram validator, tests, and operations guidance.
- Privacy waivers: none

## Update — 2026-08-30 — DEC-0054

- Type: implementation
- Implementation commit: `aeb1d561f96ee5fc315f777413f0990d154f3c0c` — Expand QR tracking to seven poster routes
- Superseded by: none
- Note: Expanded the site-views Telegram workflow to validate and report all seven approved QR posters.
- Privacy waivers: none

## Update — 2026-08-30 — DEC-0053

- Type: supersession
- Implementation commit: not applicable
- Superseded by: DEC-0055
- Note: The seven-route contract is expanded to include Orientation under the same aggregate tracking policy.
- Privacy waivers: none

## Update — 2026-08-30 — DEC-0054

- Type: supersession
- Implementation commit: not applicable
- Superseded by: DEC-0056
- Note: The seven-poster Telegram contract is expanded to validate and report Orientation.
- Privacy waivers: none

## DEC-0057 — Shorten the welcome splash presentation

- Date: 2026-08-30
- Owner: user
- Status at record: active
- Decision: LionHour's shared mobile and desktop welcome splash will remain fully visible for 0.8 seconds and then fade out over 0.3 seconds.
- Rationale: The shorter presentation keeps the welcome visible briefly without delaying access to the site content.
- Scope: Welcome splash timing, fade transition, cleanup behavior, and mobile and desktop regression coverage.
- Implementation: pending
- Recorded against HEAD: `7461128a0e9a522acda8580f2645176a7529d280`
- Supersedes: none
- Evidence: The user-approved bounded welcome-timing design in the 2026-08-30 implementation conversation.
- Privacy waivers: none

## Update — 2026-08-30 — DEC-0055

- Type: implementation
- Implementation commit: `7461128a0e9a522acda8580f2645176a7529d280` — Expand QR tracking and reporting to eight poster routes
- Superseded by: none
- Note: Added Orientation to the permanent tracker, authenticated statistics response, tests, and operations guidance.
- Privacy waivers: none

## Update — 2026-08-30 — DEC-0056

- Type: implementation
- Implementation commit: `7461128a0e9a522acda8580f2645176a7529d280` — Expand QR tracking and reporting to eight poster routes
- Superseded by: none
- Note: Expanded the site-views Telegram workflow to validate and report all eight approved QR posters.
- Privacy waivers: none

## DEC-0058 — Expand permanent QR tracking to ten poster routes

- Date: 2026-08-30
- Owner: user
- Status at record: active
- Decision: LionHour will add permanent Discord and Reddit QR routes to the eight existing poster-specific aggregate trackers.
- Rationale: Separate Discord and Reddit counters let those outreach channels be compared under the same privacy-preserving measurement model as the other placements.
- Scope: Public QR URLs, approved poster registry, aggregate Redis fields, private statistics response, tests, and operations guidance.
- Implementation: pending
- Recorded against HEAD: `b0008ff951e44da6663a01630d1667029a798575`
- Supersedes: DEC-0055
- Evidence: The user-approved bounded ten-poster QR design in the 2026-08-30 implementation conversation.
- Privacy waivers: none

## DEC-0059 — Report all ten QR posters through Telegram

- Date: 2026-08-30
- Owner: user
- Status at record: active
- Decision: LionHour's site-views Telegram workflow will validate and report Discord and Reddit alongside the eight existing QR posters.
- Rationale: Recurring reports must accept the expanded statistics contract so both outreach channels remain visible without weakening payload validation.
- Scope: Site-views GitHub Actions workflow, QR response validation, Telegram rankings, and regression tests.
- Implementation: pending
- Recorded against HEAD: `b0008ff951e44da6663a01630d1667029a798575`
- Supersedes: DEC-0056
- Evidence: The user-approved bounded ten-poster QR design in the 2026-08-30 implementation conversation.
- Privacy waivers: none

## Update — 2026-08-30 — DEC-0057

- Type: implementation
- Implementation commit: `ae88ad1329d10b0a90b7c8957f0f5a20c94dc9f6` — Shorten welcome splash presentation
- Superseded by: none
- Note: The shared welcome splash now holds for 0.8 seconds, fades for 0.3 seconds, and has mobile and desktop Chromium regression coverage.
- Privacy waivers: none

## Update — 2026-08-30 — DEC-0055

- Type: supersession
- Implementation commit: not applicable
- Superseded by: DEC-0058
- Note: The eight-route contract is expanded to include Discord and Reddit under the same aggregate tracking policy.
- Privacy waivers: none

## Update — 2026-08-30 — DEC-0056

- Type: supersession
- Implementation commit: not applicable
- Superseded by: DEC-0059
- Note: The eight-poster Telegram contract is expanded to validate and report Discord and Reddit.
- Privacy waivers: none

## DEC-0060 — Hold the welcome splash for one second before fading

- Date: 2026-08-30
- Owner: user
- Status at record: active
- Decision: LionHour's shared mobile and desktop welcome splash will remain fully visible for 1 second and then fade out over 0.3 seconds.
- Rationale: The revised timing gives the welcome image a complete second of visibility while keeping the transition brief.
- Scope: Welcome splash timing, fade transition, cleanup behavior, and mobile and desktop regression coverage.
- Implementation: pending
- Recorded against HEAD: `f1d24beb74c0ce6f1f02f40da77e80196379e973`
- Supersedes: DEC-0057
- Evidence: The user-approved bounded welcome-timing design in the 2026-08-30 implementation conversation.
- Privacy waivers: none

## Update — 2026-08-30 — DEC-0058

- Type: implementation
- Implementation commit: `f1d24beb74c0ce6f1f02f40da77e80196379e973` — Expand QR tracking and reporting to Discord and Reddit
- Superseded by: none
- Note: Added Discord and Reddit to the permanent aggregate tracker, authenticated statistics response, tests, and operations guidance.
- Privacy waivers: none

## Update — 2026-08-30 — DEC-0059

- Type: implementation
- Implementation commit: `f1d24beb74c0ce6f1f02f40da77e80196379e973` — Expand QR tracking and reporting to Discord and Reddit
- Superseded by: none
- Note: Expanded the site-views Telegram workflow to validate and report all ten approved QR trackers.
- Privacy waivers: none

## Update — 2026-08-30 — DEC-0057

- Type: supersession
- Implementation commit: not applicable
- Superseded by: DEC-0060
- Note: The 0.8-second hold is replaced by a 1-second hold while retaining the 0.3-second fade.
- Privacy waivers: none

## DEC-0061 — Use weekly site impressions as the sponsorship pitch

- Date: 2026-09-10
- Owner: user
- Status at record: active
- Decision: LionHour sponsorship outreach and its media kit will use the selling language “20,000 impressions per week on the site.”
- Rationale: The user selected weekly site impressions as the core sales proposition.
- Scope: Ad sales outreach plan, email templates, and planned media kit messaging; site audience figures remain separate from sponsor delivery guarantees.
- Implementation: pending
- Recorded against HEAD: `7af87ef3801061efc24e487b93cf72ac525d0687`
- Supersedes: none
- Evidence: docs/ad-sales-outreach-plan.md and docs/outreach-templates.md; user-directed messaging revision on 2026-09-10.
- Privacy waivers: none

## DEC-0062 — Bot owner allowlist is a list

- Date: 2026-09-10
- Owner: user
- Status at record: active
- Decision: The Telegram bot authorizes a list of Telegram user ids (`TELEGRAM_OWNER_USER_IDS`), not a single owner. Each pending action records which allowed user created it and only that user may confirm it.
- Rationale: A co-editor or successor should be addable without redesigning authorization or the confirm flow.
- Scope: docs/telegram-bot.md §1, §2, §3.1.
- Implementation: pending
- Recorded against HEAD: `e3a23dbb295bdf028eb0f582d65d42e0c4b5e739`
- Supersedes: none
- Evidence: docs/telegram-bot-review-codex.md; user answers to the pre-implementation review questions on 2026-09-10.
- Privacy waivers: none

## DEC-0063 — Dining scraper moves to a Mac mini within a month

- Date: 2026-09-10
- Owner: user
- Status at record: active
- Decision: The self-hosted `lionhour-dining` runner migrates from the laptop to an always-on Mac mini by 2026-10-10. Until then the laptop is a known-unreliable dependency and dining staleness is expected.
- Rationale: Dining hours went stale for two days when the laptop slept; managed infrastructure everywhere else makes the laptop the only fragile component.
- Scope: `.github/workflows/update-dining-hours.yml`, `scripts/install-dining-runner-macos.sh`.
- Implementation: done 2026-11-03 — runner `lionhour-dining-mac` re-registered from an always-on Mac mini (account `forwa`, uid 502, local clone at `~/PersonalProjects/Gapless-Labs/InternalProjects/LionTime`, not iCloud Drive) on runner 2.338.0; first runs 41767254698 and 41768153322 succeeded.
- Recorded against HEAD: `e3a23dbb295bdf028eb0f582d65d42e0c4b5e739`
- Supersedes: none
- Evidence: docs/telegram-bot-review-codex.md; user answers to the pre-implementation review questions on 2026-09-10.
- Privacy waivers: none

## DEC-0064 — Closure overrides require a second signal

- Date: 2026-09-10
- Owner: user
- Status at record: active
- Decision: Marking a venue closed from Telegram requires a second signal beyond the Confirm tap: the confirm message includes a preview link rendering the venue card as it will appear, and the action executes only after a second tap on that message within two minutes.
- Rationale: A wrong closure on a finals night is a trust problem, not an annoyance; one tap is too little ceremony for a change students see immediately.
- Scope: docs/telegram-bot.md §5.
- Implementation: pending
- Recorded against HEAD: `e3a23dbb295bdf028eb0f582d65d42e0c4b5e739`
- Supersedes: none
- Evidence: docs/telegram-bot-review-codex.md; user answers to the pre-implementation review questions on 2026-09-10.
- Privacy waivers: none

## DEC-0065 — Fix the 14 baseline test failures rather than quarantine them

- Date: 2026-09-10
- Owner: user
- Status at record: active
- Decision: The 14 tests failing in `npm test` are fixed before any PR check is relied upon. No quarantine list is introduced.
- Rationale: A green check must mean green; a quarantine list would make the gate meaningless and tends to become permanent.
- Scope: `tests/`, `.github/workflows/pr-checks.yml` (to be added).
- Implementation: pending
- Recorded against HEAD: `e3a23dbb295bdf028eb0f582d65d42e0c4b5e739`
- Supersedes: none
- Evidence: docs/telegram-bot-review-codex.md; user answers to the pre-implementation review questions on 2026-09-10.
- Privacy waivers: none

## DEC-0066 — Mobile is a first-class control surface for small fixes

- Date: 2026-09-10
- Owner: user
- Status at record: active
- Decision: The bot's purpose is fixing small issues quickly from a phone: closures, re-runs, and merging already-reviewed PRs. Anything that needs reading a diff is not a mobile action.
- Rationale: The realistic scenario is a parser or venue problem noticed away from a laptop, not full code review on a phone.
- Scope: docs/telegram-bot.md §3–§5.
- Implementation: pending
- Recorded against HEAD: `e3a23dbb295bdf028eb0f582d65d42e0c4b5e739`
- Supersedes: none
- Evidence: docs/telegram-bot-review-codex.md; user answers to the pre-implementation review questions on 2026-09-10.
- Privacy waivers: none

## DEC-0067 — Scrape evidence is retained as artifacts only; committed fixtures are sanitised

- Date: 2026-09-10
- Owner: user
- Status at record: active
- Decision: Raw pages captured on scrape failure are uploaded as GitHub Actions artifacts with 14-day retention and are not committed. Any fixture that enters the repo is reduced to the elements the parser reads, with a header giving URL and capture date; contact details and unrelated page content are removed.
- Rationale: Archiving dated copies of third-party pages into a public repository is not something to do by default.
- Scope: docs/automated-fix.md §3.1, §4, §5; `tests/fixtures/`.
- Implementation: pending
- Recorded against HEAD: `e3a23dbb295bdf028eb0f582d65d42e0c4b5e739`
- Supersedes: none
- Evidence: docs/telegram-bot-review-codex.md; user answers to the pre-implementation review questions on 2026-09-10.
- Privacy waivers: none

## DEC-0068 — VENUES in index.html is the single source of truth

- Date: 2026-09-10
- Owner: user
- Status at record: active
- Decision: Every derived list — SEO pages, sitemap, override target registry, bot alias list, seed-vote schedules, natural-language venue table — is generated from the `VENUES` array in `index.html` by a build step (`npm run build`) that Vercel runs on deploy. Hand-maintained copies are removed as each consumer is migrated.
- Rationale: Two venues were added this week and at least three separate lists had to be updated by hand; the override and bot plans would add three more.
- Scope: `scripts/generate-seo.mjs` (existing), `scripts/build.mjs` (to be added), `vercel.json` `buildCommand`.
- Implementation: pending
- Recorded against HEAD: `e3a23dbb295bdf028eb0f582d65d42e0c4b5e739`
- Supersedes: none
- Evidence: docs/telegram-bot-review-codex.md; user answers to the pre-implementation review questions on 2026-09-10.
- Privacy waivers: none

## DEC-0069 — Freshness target is one day

- Date: 2026-09-10
- Owner: user
- Status at record: active
- Decision: Hours data may be up to one day stale before it is considered a problem requiring action. Telegram failure alerts have no response-time commitment. The autofix cooldown of 24 hours per source is consistent with this.
- Rationale: Matches how the site is actually used; tighter targets would require infrastructure the project does not have.
- Scope: docs/automated-fix.md §3.3; footer staleness messaging.
- Implementation: pending
- Recorded against HEAD: `e3a23dbb295bdf028eb0f582d65d42e0c4b5e739`
- Supersedes: none
- Evidence: docs/telegram-bot-review-codex.md; user answers to the pre-implementation review questions on 2026-09-10.
- Privacy waivers: none

## DEC-0070 — Telegram is the only control plane, and Vercel env holds the tokens

- Date: 2026-09-10
- Owner: user
- Status at record: active
- Decision: There is no second door for bot actions when Telegram is unavailable; waiting is acceptable. The fine-grained GitHub PAT, Anthropic key, and webhook secret live in Vercel environment variables. A sponsor-facing audit log of bot actions is not built.
- Rationale: The project is small enough that these are acceptable trade-offs; recorded so they are revisited deliberately rather than by accident.
- Scope: docs/telegram-bot.md §2.2, §8.
- Implementation: pending
- Recorded against HEAD: `e3a23dbb295bdf028eb0f582d65d42e0c4b5e739`
- Supersedes: none
- Evidence: docs/telegram-bot-review-codex.md; user answers to the pre-implementation review questions on 2026-09-10.
- Privacy waivers: none

## DEC-0071 — Accept generated code on the self-hosted runner for now

- Date: 2026-09-10
- Owner: user
- Status at record: active
- Decision: Merged autofix code may run on the self-hosted dining runner (the laptop now, the Mac mini after migration) without container or separate-user isolation. The controls are the propose job's file allowlist and constraint scan plus human diff review on GitHub before merge.
- Rationale: Residual risk judged acceptable for a single-owner student project where every generated diff is read before merge; revisit when the Mac mini is set up or if the reviewer list grows.
- Scope: docs/automated-fix.md §7b; the runner install.
- Implementation: pending
- Recorded against HEAD: `3619910fc7bd759dc5f56ba7723169c801899235`
- Supersedes: none
- Evidence: docs/telegram-bot-review-codex.md finding R1; owner's answer on 2026-09-10.
- Privacy waivers: none

## DEC-0072 — A publish is not done until the site is serving it

- Date: 2026-09-13
- Owner: user
- Status at record: active
- Decision: Every hours workflow must (a) read the publish request's HTTP status and fail on anything that is not a 2xx, and (b) re-fetch the endpoint afterwards and fail unless the `generated` stamp it serves is the one the run just sent. A green publish step is no longer accepted as evidence that hours reached the site.
- Rationale: On 2026-09-10 `lionhour.com` became the primary Vercel domain and `www.lionhour.com` began 308-redirecting to it. The four `*_API_URL` repository variables still named the www host. `curl` does not follow redirects and `--fail-with-body` does not fail on a 3xx, so every PUT stopped landing while all four workflows stayed green — for three days, across library, dining, recreation and Student Life. The scrapers were healthy throughout; nothing in the pipeline ever looked at what the site was actually serving. `0b218cd` had already fixed the same redirect for the QR stats report without anyone checking the publish URLs.
- Scope: the publish and verification steps of `update-{library,dining,recreation,student-services}-hours.yml`; `lib/publish-verification.js`; `scripts/verify-published-snapshot.mjs`.
- Implementation: recorded in update event below
- Recorded against HEAD: `928136f2e6ca684ed1a64b6624797846415a66d6`
- Supersedes: none
- Evidence: The four snapshots frozen at 2026-09-10 15:06–15:35 ET while dining run #112 scraped Barnard successfully on 2026-09-12; `0b218cd` commit message. Known limit: `scripts/verify-live-barnard-dining.mjs` checks schema and venue coverage rather than freshness, and its source-specific `generated` value cannot use the generic equality check.
- Privacy waivers: none

## DEC-0073 — Audit what the site serves, not whether the job ran

- Date: 2026-09-13
- Owner: user
- Status at record: active
- Decision: A scheduled job reads all five published hours endpoints four times a day and fails — with a Telegram message — when a snapshot is older than the freshness budget (24 h, per DEC-0069) or when a venue carries no usable hours on **any** day of its published window. Venues that are legitimately unresolved live in a named allowlist with a reason, in `EXPECTED_UNRESOLVED`.
- Rationale: Both September incidents were invisible to every existing check because each one asked whether a job had worked, and the answer was always yes. The publish URL redirect (DEC-0072) left five feeds frozen for three days with green runs; Columbia's Fall 2026 rewrite left Uris Pool blank for a term while `columbiaHours` reported success on every run, so the manifest had nothing fixable and the autofix was never offered the page. "No hours on any of fourteen days" needs no history to detect, which keeps the check stateless — a venue closed today is normal, a venue empty for a fortnight is a pipeline that cannot see it.
- Scope: `lib/hours-audit.js`, `scripts/audit-published-hours.mjs`, `.github/workflows/audit-published-hours.yml`, `tests/hours-audit.test.mjs`.
- Implementation: recorded in update event below
- Recorded against HEAD: `26123e4ce6ba69482e14124405a9f81888f649dc`
- Supersedes: none
- Evidence: The frozen 2026-09-10 snapshots and `columbiaHours` success on every run through the Fall 2026 rewrite. The original abbreviated context hash `b844624` maps to the verified rewritten implementation commit. Known limit: the audit cannot identify schedules that are present and plausible but wrong; that requires source-target completeness declarations and `missing-content` manifest entries.
- Privacy waivers: none

## DEC-0074 — /api/preview publishes schedules, not status

- Date: 2026-09-13
- Owner: user
- Status at record: active
- Decision: A public, CORS-open `GET /api/preview` serves a compact read model — the five categories, the venues in each, and each venue's weekly hours — so an outside surface can draw LionHour's state in its own hand. Status is deliberately **not** computed server-side: the consumer compares the schedules against its own clock. First consumer is the Gapless Labs studio site (`~/PersonalProjects/Gapless-Labs`, Plate I, Fig. 1.2).
- Rationale: The alternative was an iframe of lionhour.com on the studio site, which drags the whole product UI into a page with a different aesthetic and no control over the interaction. Serving data instead keeps LionHour the source of truth without making it the renderer. Shipping schedules rather than status is what makes the response cacheable: a CDN can hold it for two minutes and the consumer's panel still flips open/closed at the right minute and counts down between refreshes, which a baked-in status could not. It also keeps the endpoint honest about what it is — an overlay of the same precedence the site uses, not a second implementation of `getStatus` drifting away from the one in `index.html`.
- Scope: `api/preview.js`, `lib/preview-service.js`, `scripts/generate-preview-summary.mjs`, `lib/preview-summary.generated.mjs`, `tests/preview-service.test.mjs`, `vercel.json`.
- Implementation: recorded in update event below
- Recorded against HEAD: not applicable
- Supersedes: none
- Evidence: `tests/preview-service.test.mjs` covers the overlay, the three fall-through paths, the unreachable store, and the preflight. The implementation was uncommitted when this decision was recorded. Known limit: only the library overlay is applied; the remaining category overlays should be added when a consumer requires same-day accuracy.
- Privacy waivers: none

## Update — 2026-09-21 — DEC-0072

- Type: implementation
- Implementation commit: `9da803a5f2b7766eb6c1a1db5e58fe9ef3f8084b` — ops: fail a scrape run whose publish never reached the site
- Superseded by: none
- Note: The rewritten reachable commit enforces 2xx-only publishing and verifies the served snapshot after every publish.
- Privacy waivers: none

## Update — 2026-09-21 — DEC-0073

- Type: implementation
- Implementation commit: `26123e4ce6ba69482e14124405a9f81888f649dc` — feat(ops): audit what the site serves, not whether the job ran
- Superseded by: none
- Note: The rewritten reachable commit implements the scheduled freshness and usable-hours audit with alerting.
- Privacy waivers: none

## Update — 2026-09-21 — DEC-0074

- Type: implementation
- Implementation commit: `eee236756cbb12089d55ef2751404fe000821efb` — UI Fix
- Superseded by: none
- Note: The rewritten reachable commit contains the public schedule preview endpoint and its supporting read model.
- Privacy waivers: none

## Update — 2026-09-21 — DEC-0061

- Type: implementation
- Implementation commit: `16669e90ba6267d4ff3fa1cd3e59030d2ad1c801` — docs(outreach): finalize pilot copy and mailbox checks
- Superseded by: none
- Note: The outreach plan, pilot messaging, templates, and mailbox-access checker now implement the approved sponsorship proposition.
- Privacy waivers: none

## Update — 2026-09-21 — DEC-0065

- Type: implementation
- Implementation commit: `c179a4bebbbbd688908fb529651c23bbc494270c` — Make npm test green: fix eleven stale tests, drop two, add PR checks
- Superseded by: none
- Note: The baseline test failures were repaired without quarantine, and pull requests now run the green test gate.
- Privacy waivers: none

## DEC-0075 — Publish dining menus through the API

- Date: 2026-09-20
- Owner: agent
- Status at record: active
- Decision: The scheduled dining-menu workflow publishes a validated snapshot through the API and verifies the served result instead of committing generated menu data to `main`.
- Rationale: Repository rules reject direct scheduled pushes, while API publication preserves the existing pull-request policy and provides end-to-end verification.
- Scope: Dining-menu workflow permissions, snapshot publishing, verification, and generated menu storage.
- Implementation: recorded in update event below
- Recorded against HEAD: `005220d0eb5b30497e9a6ca4aef08d64d6be5e25`
- Supersedes: none
- Evidence: `.github/workflows/update-dining-menus.yml` and `docs/open-issues-2026-09-20.md`.
- Privacy waivers: none

## Update — 2026-09-21 — DEC-0075

- Type: implementation
- Implementation commit: `a4e6fe51c1a5f28dc136bf43f5a4b87534a9159f` — Publish dining menus through the API instead of pushing to main
- Superseded by: none
- Note: The reachable feature commit implements API publication, strict response handling, and served-snapshot verification.
- Privacy waivers: none

## DEC-0076 — List Cafe East under Dining and Cafes

- Date: 2026-09-20
- Owner: user
- Status at record: active
- Decision: Cafe East appears in both Dining and Cafes while Dining remains its home category.
- Rationale: The venue serves both discovery contexts without duplicating its underlying catalog identity.
- Scope: Venue catalog metadata, category filters, generated pages, tests, and the live site.
- Implementation: recorded in update event below
- Recorded against HEAD: `005220d0eb5b30497e9a6ca4aef08d64d6be5e25`
- Supersedes: none
- Evidence: `docs/open-issues-2026-09-20.md` and the user-approved dual-category behavior.
- Privacy waivers: none

## Update — 2026-09-21 — DEC-0076

- Type: implementation
- Implementation commit: `2b77d11ec654ffd9db68426e96874ba54fb751ab` — feat(venues): list Cafe East under Dining and Cafes
- Superseded by: none
- Note: The rewritten reachable commit implements and tests the dual-category venue metadata.
- Privacy waivers: none

## DEC-0077 — Purge the personal document from GitHub history

- Date: 2026-09-20
- Owner: user
- Status at record: active
- Decision: Remove the personal résumé from all reachable repository history and ask GitHub Support to purge stale pull-request refs even though PRs #14–#17 will permanently lose their diff views; the public fork is handled separately with its owner.
- Rationale: Removing the exposed personal document takes priority over retaining historical review diffs that still reference it.
- Scope: Public branch history, cached pull-request refs, GitHub-hosted objects, and coordination with the public fork owner.
- Implementation: pending
- Recorded against HEAD: `005220d0eb5b30497e9a6ca4aef08d64d6be5e25`
- Supersedes: none
- Evidence: `docs/open-issues-2026-09-20.md` and GitHub Support ticket #4776343.
- Privacy waivers: none

## DEC-0078 — Center the desktop advertisement inside the site header

- Date: 2026-09-20
- Owner: user
- Status at record: active
- Decision: LionHour reserves an exact 728 by 90 pixel advertisement slot centered inside the blue header at viewport widths of 1200 pixels and above, and hides the slot below that breakpoint to prevent collisions with the title and header actions.
- Rationale: This matches the approved desktop placement reference while preserving the established LionHour, Feedback, and About layout at narrower widths.
- Scope: Main-page header layout, responsive advertising behavior, header regression tests, and the advertising sales plan.
- Implementation: pending
- Recorded against HEAD: `aadbe2a8de975a55b6cc928e3f6cedc7be6a85ef`
- Supersedes: none
- Evidence: User-provided desktop reference image and `docs/ad-sales-outreach-plan.md`.
- Privacy waivers: none

## Update — 2026-09-21 — DEC-0078

- Type: implementation
- Implementation commit: `47f48a4a4d46a1f1462beb307c2686dc9ed0763e` — feat: add desktop leaderboard ad slot
- Superseded by: none
- Note: The wide-desktop header now renders the exact 728 by 90 pixel owner-supplied Gapless Labs placeholder creative without changing narrower layouts.
- Privacy waivers: none

## DEC-0079 — Scale the desktop advertisement responsively

- Date: 2026-09-20
- Owner: user
- Status at record: active
- Decision: LionHour displays the header advertisement at the supplied 728 to 90 aspect ratio with a fluid width of 34 percent of the desktop viewport, bounded from 320 to 520 pixels, and hides it below 1024 pixels.
- Rationale: The advertisement should match the smaller visual footprint in the approved reference and shrink proportionally as the browser window narrows without colliding with the title or header actions.
- Scope: Main-page header layout, responsive advertising behavior, header regression tests, and the advertising sales plan.
- Implementation: pending
- Recorded against HEAD: `a5883e44a6511afedc76e02bec188a14df07bc9b`
- Supersedes: DEC-0078
- Evidence: User-provided desktop reference image and follow-up sizing request on 2026-09-20.
- Privacy waivers: none

## Update — 2026-09-21 — DEC-0078

- Type: supersession
- Implementation commit: not applicable
- Superseded by: DEC-0079
- Note: The fixed 728 by 90 desktop rendering is replaced by a smaller fluid rendering that preserves the same aspect ratio.
- Privacy waivers: none

## Update — 2026-09-21 — DEC-0079

- Type: implementation
- Implementation commit: `4f71ab4e55bd686458dd1fbdd611eb04f11b98a9` — fix: scale desktop ad responsively
- Superseded by: none
- Note: The header advertisement now scales from 320 to 520 pixels at the fixed creative aspect ratio and remains hidden below the desktop breakpoint.
- Privacy waivers: none

## DEC-0080 — Shrink the advertisement only when header content requires it

- Date: 2026-09-20
- Owner: user
- Status at record: active
- Decision: LionHour keeps the header advertisement at 520 pixels wide while equal side rails can fit the title and actions, shrinks only the center grid column when those elements need the space, and moves the advertisement to a second row at 620 pixels and below instead of hiding it.
- Rationale: The advertisement should retain the approved example size for as long as possible, preserve its aspect ratio under genuine horizontal constraint, and remain visible at narrow viewport sizes.
- Scope: Main-page header grid, narrow-screen reflow, advertising plan, and header regression tests.
- Implementation: pending
- Recorded against HEAD: `162a9ca42e2323ef77e113caf65fbfddb485e5ce`
- Supersedes: DEC-0079
- Evidence: User clarification on collision-driven shrinking and disappearing behavior on 2026-09-20.
- Privacy waivers: none

## Update — 2026-09-21 — DEC-0079

- Type: supersession
- Implementation commit: not applicable
- Superseded by: DEC-0080
- Note: Viewport-proportional scaling and the below-1024 hidden state are replaced by collision-driven grid sizing with a visible narrow-screen reflow.
- Privacy waivers: none

## DEC-0081 — Run the Folk coffee advertisement creative

- Date: 2026-09-25
- Owner: user
- Status at record: active
- Decision: Replace the Gapless Labs placeholder advertisement with the owner-supplied Folk Starbucks creative and direct the unchanged header slot to https://www.folk.com/coffee.
- Rationale: The owner selected the creative and destination for the current advertisement while explicitly retaining the slot's existing behavior.
- Scope: Main-page header advertisement asset, destination, accessible labeling, and regression coverage.
- Implementation: pending
- Recorded against HEAD: `87a19517bafdfa7ba389aa587fda6d7ccdbeebb9`
- Supersedes: none
- Evidence: Owner-supplied `Starbucks Folk.png` and change request on 2026-09-25.
- Privacy waivers: none

## Update — 2026-09-25 — DEC-0081

- Type: implementation
- Implementation commit: `2b9edd3819eb018fcf181bbdb46fdafc6b094fff` — feat: run Folk coffee banner
- Superseded by: none
- Note: The header now serves the owner-supplied Folk creative and destination without changing the slot's layout or responsive behavior.
- Privacy waivers: none

## DEC-0082 — Identify Barnard hours tables semantically

- Date: 2026-09-25
- Owner: agent
- Status at record: active
- Decision: Barnard Dining acquisition and parsing scan rendered tables and accept only the contracted venue rows with complete weekly date evidence instead of requiring a presentation CSS class.
- Rationale: The official source renamed its table class while preserving venue names, captions, dates, and hours, so depending on semantic evidence prevents harmless styling changes from stopping refreshes without broadening accepted data.
- Scope: Barnard Dining rendered-page acquisition, stability detection, parsing, and regression coverage.
- Implementation: pending
- Recorded against HEAD: `37bcdfe1356cc935ecee1cf65b410c9952ef9c45`
- Supersedes: none
- Evidence: `scripts/dining-hours-scraper.mjs`, `lib/barnard-dining-hours-parser.js`, and `tests/dining-hours-scraper.test.mjs`.
- Privacy waivers: none

## DEC-0083 — Acquire recreation hours from the residential runner

- Date: 2026-10-03
- Owner: agent
- Status at record: active
- Decision: Run the scheduled recreation-hours scrape on the existing self-hosted macOS runner instead of a GitHub-hosted runner while Columbia's official Recreation pages challenge hosted-runner traffic.
- Rationale: The hosted runner repeatedly received a managed challenge and published verification-only data, while the same validated scraper retrieved the current official facility tables and activity calendars from the residential runner.
- Scope: Recreation workflow execution environment, source availability, and published Dodge, Uris Pool, and activity-space hours.
- Implementation: pending
- Recorded against HEAD: `37bcdfe1356cc935ecee1cf65b410c9952ef9c45`
- Supersedes: none
- Evidence: Production recreation scrape manifest from workflow run 37126691496, the live hours audit, and a successful local scrape on 2026-10-03.
- Privacy waivers: none

## DEC-0084 — Preserve the last snapshot when a recreation source is denied

- Date: 2026-10-03
- Owner: agent
- Status at record: active
- Decision: A challenge, navigation failure, or missing page from any allowlisted recreation source fails the scrape before publication instead of replacing current hours with a verification-only snapshot.
- Rationale: Publishing a structurally valid but source-denied snapshot erased usable Dodge, Uris Pool, and activity-space hours even though the API already held a better last accepted snapshot.
- Scope: Recreation source-failure handling, publication safety, scrape manifests, and visitor-facing hours continuity.
- Implementation: pending
- Recorded against HEAD: `37bcdfe1356cc935ecee1cf65b410c9952ef9c45`
- Supersedes: none
- Evidence: Production workflow run 37126691496, `scripts/recreation-hours-scraper.mjs`, and `tests/recreation-hours-scraper.test.mjs`.
- Privacy waivers: none

## Update — 2026-10-03 — DEC-0083

- Type: implementation
- Implementation commit: `d0eadd0144257b5d1a2bcbd674c957e5c1f529bb` — fix(recreation): keep live hours updating
- Superseded by: none
- Note: The recreation workflow now runs on the existing residential self-hosted macOS runner and retrieves Columbia's current official schedules.
- Privacy waivers: none

## Update — 2026-10-03 — DEC-0084

- Type: implementation
- Implementation commit: `d0eadd0144257b5d1a2bcbd674c957e5c1f529bb` — fix(recreation): keep live hours updating
- Superseded by: none
- Note: Recreation source denials now fail before the publish file is written, preserving the last accepted API snapshot.
- Privacy waivers: none

## DEC-0085 — Accept small-hours closing times for every displayed library

- Date: 2026-10-14
- Owner: agent
- Status at record: active
- Decision: A library interval whose close is at or before its opening is publishable for any displayed library when the close is no later than 6:00 AM (for example NoCo's 9:00 AM to 3:00 AM), while Butler and Business keep accepting any overnight interval and every other inverted interval still rejects or triggers the existing Lehman/Business embedded fallback.
- Rationale: Columbia began publishing 3:00 AM closes for the Science & Engineering (NoCo) Library on October 11, 2026; the Butler-and-Business-only rule rejected every library snapshot from October 4 onward, so the site served out-of-date embedded hours for all seven libraries for ten days. A small-hours bound keeps DEC-0008's protection against the afternoon-close Lehman inversion.
- Scope: `scrape.py` validation and embedded-fallback detection, `lib/library-hours-schema.js`, `assets/library-hours.js`, and their tests.
- Implementation: pending
- Recorded against HEAD: `245126aa9bd6d2184706b37e06506b91198b5a05`
- Supersedes: none
- Evidence: Library workflow runs failing since 2026-10-04 (last success 2026-10-03T23:01Z), the official October 2026 Science & Engineering calendar, and a replay of the live October 11-24 calendars through `scrape.py`, which failed with `science_engineering: overnight hours are not allowed` before this change and validates after it.
- Privacy waivers: none

## DEC-0086 — Keep embedded library hours on the current semester schedule

- Date: 2026-10-14
- Owner: agent
- Status at record: active
- Decision: The embedded `VENUES` library schedules are Columbia's Fall 2026 regular hours published for October 11 onward, Butler is embedded as open around the clock, and a venue open around the clock every day reports `Open 24/7` rather than a computed closing time.
- Rationale: The embedded schedules are what visitors see whenever the live snapshot is unavailable, and the previous values (including Butler closing Friday and Saturday nights) were materially wrong; the status engine also reported `Closes at 12 AM` for a 24/7 Butler.
- Scope: `index.html` VENUES library entries, the status engine's midnight chaining and 24-hour formatting, generated venue pages, and `tests/library-index-status.test.mjs`.
- Implementation: pending
- Recorded against HEAD: `245126aa9bd6d2184706b37e06506b91198b5a05`
- Supersedes: none
- Evidence: The official hours.library.columbia.edu calendars for Butler, Science & Engineering, Lehman, Business, Avery, and Mathematics captured on 2026-10-13.
- Privacy waivers: none

## DEC-0087 — Overlay the official Fall Break 2026 Dining article

- Date: 2026-10-14
- Owner: agent
- Status at record: active
- Decision: Columbia Dining's Fall Break 2026 article is a seventh, optional Dining source (attempt batch version 4, public snapshot version 5) whose per-date board-plan and retail sections override the feed for October 29 through November 3, with omitted covered venues shown as closed; version 5 locations also state the resolved previous day so overnight venues never borrow next week's hours as "yesterday".
- Rationale: The structured feed's regular Fall periods do not mention the break, so without the article LionHour would show normal hours while most Columbia Dining locations are closed or shortened. Making the source optional keeps one challenged article from freezing every Dining venue.
- Scope: Dining article parsing, source contracts and schemas, API merge, resolver precedence, browser validation, the self-hosted scraper, autofix source registry, tests, and dining operations documentation.
- Implementation: pending
- Recorded against HEAD: `245126aa9bd6d2184706b37e06506b91198b5a05`
- Supersedes: none
- Evidence: The official Fall Break 2026 Operating Hours article as rendered on 2026-10-13 (`tests/fixtures/dining-fall-break-2026.html`) and the Locations & Hours feed, which contains no break periods.
- Privacy waivers: none

## DEC-0088 — Read Health weekday labels written ahead of a range list

- Date: 2026-10-14
- Owner: agent
- Status at record: active
- Decision: When a Columbia Health hours cell is a weekday label followed by a bulleted list of ranges, the parser publishes one availability for those weekdays containing every listed range.
- Rationale: Columbia Health added Immunization Compliance drop-ins (Monday through Friday, 10 AM to 12 PM and 2 PM to 4 PM) in that shape, and the parser silently dropped them.
- Scope: `lib/student-services-source-parser.js`, the Immunization card note, and Health parser tests.
- Implementation: pending
- Recorded against HEAD: `245126aa9bd6d2184706b37e06506b91198b5a05`
- Supersedes: none
- Evidence: The official Columbia Health Hours and Locations page captured on 2026-10-13 and `tests/fixtures/student-services-health-2026-10-13.html`.
- Privacy waivers: none

## DEC-0089 — Do not count a 24/7 phone line as an open Student Life office

- Date: 2026-10-05
- Owner: user
- Status at record: active
- Decision: Phone-support availability stays in a Student Life card's details and access badge but no longer makes the card Open, counts toward open totals, or contributes to the card's displayed hours; other restricted access types keep the DEC-0029 behavior.
- Rationale: Medical Services, CAPS, and Sexual Violence Response each publish a 24/7 hotline, so every Columbia Health card read Open and "Open 24 hours" overnight while the offices were closed.
- Scope: `assets/student-services-hours-view.js`, `assets/student-services-hours.js`, and their tests. This narrows DEC-0029 for phone support only.
- Implementation: pending
- Recorded against HEAD: `fd7b4fd74dd778d01b1471cf1edeb4a7ec542a09` (first drafted as DEC-0087/DEC-0088 in PR #30, renumbered when ported because PR #31 used those numbers)
- Supersedes: none
- Evidence: The live site at 9:25 PM on 2026-10-05 showing "Columbia Health Hours · 3 of 3 open" against the published student-services snapshot.
- Privacy waivers: none

## DEC-0090 — Include the reason in failed-workflow Telegram alerts

- Date: 2026-10-05
- Owner: user
- Status at record: active
- Decision: The shared Telegram sender includes a caller's summary in failure alerts, and the library workflow passes its validation errors as that summary when a scrape is rejected.
- Rationale: The library scrape and the hours audit failed on every run for two days while Telegram only reported that a workflow failed, with the reason one click and a sign-in away.
- Scope: `.github/workflows/send-telegram-update.yml`, `.github/workflows/update-library-hours.yml`, and their workflow tests.
- Implementation: pending
- Recorded against HEAD: `fd7b4fd74dd778d01b1471cf1edeb4a7ec542a09` (first drafted as DEC-0087/DEC-0088 in PR #30, renumbered when ported because PR #31 used those numbers)
- Supersedes: none
- Evidence: Hours audit run 37391508089 and library workflow run 37398383739.
- Privacy waivers: none

## DEC-0091 — Acquire Student Life hours from the residential runner

- Date: 2026-10-20
- Owner: agent
- Status at record: active
- Decision: Run the scheduled Student Life scrape on the existing self-hosted macOS runner, in a headed browser, instead of a GitHub-hosted Linux runner.
- Rationale: Columbia Health, Lerner Hall and Columbia Mail answered the hosted runner with a managed challenge from 2026-10-17/18; every run stayed green while nine cards fell to "Needs verification", and the same Columbia origins load from the residential runner that already serves Recreation (DEC-0083).
- Scope: Student Life workflow execution environment and its workflow test.
- Implementation: pending
- Recorded against HEAD: `c0274990bef7eb34ecbdeb4d26204ee33c1e328b`
- Supersedes: none
- Evidence: The live `/api/student-services-hours` snapshot on 2026-10-20 (health, lerner and mail `failure (challenge)`, last successes 2026-10-17/18) and green workflow runs over the same period.
- Privacy waivers: none

## DEC-0092 — Audit per-source success times, not only snapshot generation

- Date: 2026-10-20
- Owner: agent
- Status at record: active
- Decision: The published-hours audit also fails when a Student Life source, or a non-event Dining source in schema v4+, has not succeeded within the freshness budget.
- Rationale: Snapshots are regenerated every run while carrying a failed source's last success, so the snapshot-level age check never noticed three Student Life sources failing for days.
- Scope: `lib/hours-audit.js` and its tests.
- Implementation: pending
- Recorded against HEAD: `c0274990bef7eb34ecbdeb4d26204ee33c1e328b`
- Supersedes: none
- Evidence: The 2026-10-17 to 2026-10-20 Student Life outage.
- Privacy waivers: none

## DEC-0093 — Read Columbia Dining feed period bounds as UTC

- Date: 2026-10-20
- Owner: agent
- Status at record: active
- Decision: Columbia Dining feed `date_from`/`date_to` values without a zone are UTC instants; LionHour rounds each to the nearest Eastern date (start plus 90 minutes, end minus 90 minutes), so an end exactly at midnight is exclusive and a midnight written with the other DST offset still lands on its intended day.
- Rationale: Periods start at 04:00/05:00 and end at 03:59/04:59 (Eastern midnight in UTC). Taking the calendar date from the string extended every period by a day, so one-day notices replaced the next day's hours: JJ's Place read Closed on 2026-10-27, and Ferris's 2026-10-20 repair notice would have closed it on 2026-10-21.
- Scope: `scripts/dining-hours-scraper.mjs` period bounds and scraper tests.
- Implementation: pending
- Recorded against HEAD: `c0274990bef7eb34ecbdeb4d26204ee33c1e328b`
- Supersedes: none
- Evidence: The Columbia Dining locations feed captured on 2026-10-20 (time-of-day distribution of every period bound, JJ's and Ferris notices).
- Privacy waivers: none

## DEC-0094 — Take the Dining previous day from the feed itself

- Date: 2026-10-20
- Owner: agent
- Status at record: active
- Decision: The locations-feed payload carries an optional `previousDay` computed from the same periods for the date before the window, and the v5 resolver prefers it over the same-weekday day a week later.
- Rationale: The week-later stand-in imported a dated special (JJ's "Overnight Service 10/25-10/26 Ends Early") as "yesterday".
- Scope: Dining scraper payload, attempt-batch validation, resolver, and tests.
- Implementation: pending
- Recorded against HEAD: `c0274990bef7eb34ecbdeb4d26204ee33c1e328b`
- Supersedes: none
- Evidence: The published v5 snapshot on 2026-10-20 (JJ's `previousDay` for 2026-10-19 carrying the 2026-10-26 special).
- Privacy waivers: none

## DEC-0095 — Retry embedded Recreation activity calendars and log every miss

- Date: 2026-10-20
- Owner: agent
- Status at record: active
- Decision: Each Dodge activity calendar is attempted up to three times (reloading the page before the last); all calendar work, first attempts included, fits a six-minute budget with each attempt's timeouts shrunk to the time left, and calendars that are not acquired or produce no evidence are logged.
- Rationale: A calendar that did not render once left Aerobics Room 4 on "Hours need verification" for all fourteen days, and the miss appeared nowhere: calendar outcomes are not manifest sources.
- Scope: `scripts/recreation-hours-acquire.mjs`, `scripts/recreation-hours-scraper.mjs`, and acquisition tests.
- Implementation: pending
- Recorded against HEAD: `c0274990bef7eb34ecbdeb4d26204ee33c1e328b`
- Supersedes: none
- Evidence: The 2026-10-20 13:44Z Recreation run (7-minute scrape, Aerobics Room 4 without evidence) and the official Aerobics Room 4 calendar, which publishes events for every day of the window and parses with the current parser.

## DEC-0096 — Correct the 9 PM–5 PM meridiem inversion for every displayed library

- Date: 2026-11-02
- Owner: agent
- Status at record: active
- Decision: The exact `9:00PM-5:00PM` interval on Columbia's hours calendar is corrected to 9:00 AM–5:00 PM for every displayed library, not only Lehman; every other inverted interval remains rejected under DEC-0009 and DEC-0085.
- Rationale: Columbia published Avery's November 2, 2026 Election Day-eve early closure as `9:00PM-5:00PM` while the other five calendars read `9:00AM-5:00PM`; the Lehman-only correction let that one cell fail validation on every scheduled run from November 1, so the site served the October 25–31 schedule into Election Day week. No library opens at 9 PM and closes at 5 PM, so the correction cannot misstate real hours.
- Scope: `scrape.py` source-anomaly normalization and `tests/test_scrape.py`.
- Implementation: pending
- Recorded against HEAD: `75ee2da` (origin/main after PR #33; first drafted as DEC-0089 before PRs #32 and #33 merged)
- Supersedes: none
- Evidence: Library workflow runs 41278884551 through 41564973517 failing with `avery: overnight hours are not allowed`, the live Avery calendar on 2026-11-02 (`2026-11-02 9:00PM-5:00PM Early Closure`), and a replay of the live calendars through `scrape.py` that validates after this change.

## DEC-0097 — Resolve Columbia Mail's named holiday closings to dates

- Date: 2026-11-05
- Owner: agent
- Status at record: active
- Decision: The Student Mail Center parser reads the "Holiday Closings" list and publishes an exact-date `Closed` record for each recognized University holiday in the current and following year; the hand-asserted Labor Day closure remains only as the fallback for a page without that list.
- Rationale: Mail Services names its holidays without dates, so the Election Day closure on 2026-11-03 was invisible and the card showed regular 9 AM–7 PM hours; the same list covers Thanksgiving, the day after, and the winter closures.
- Scope: `lib/student-services-source-parser.js`, its tests, and the Student Life operations doc.
- Implementation: pending
- Recorded against HEAD: `7be842f99683f443bf9776a0571917bf177d7d7e`
- Supersedes: none
- Evidence: The live Columbia Mail Locations & Hours page on 2026-11-02 and `tests/fixtures/student-services-mail-2026-09-22.html`, which already carried the list.
- Privacy waivers: none

## DEC-0098 — Read the bulleted Pool Closures and Dodge closure-date lists

- Date: 2026-11-05
- Owner: agent
- Status at record: active
- Decision: `parseColumbiaModifications` also reads the "Pool Closures" list as timed `Closed for Athletics event` restrictions on Uris Pool (subtracted from the weekly schedule by the existing resolver) and the "Dodge will be CLOSED on the following dates" list as whole-day Dodge closures, inferring the year from the heading and rejecting any date whose stated weekday does not match; either list that cannot be read in full rejects the source.
- Rationale: Columbia restructured the Modified Hours page into bulleted lists that the heading walk never saw, so the source reported success with no evidence while the pool was closed 11 AM–6 PM on November 6 and 8 AM–7 PM on November 7, and Dodge's November 26–27 and December 24–January 1 closures were missing.
- Scope: `lib/recreation-source-parser.js`, `tests/fixtures/recreation-columbia-modifications-2026-11-02.html`, parser and resolver tests, and the Recreation operations doc.
- Implementation: pending
- Recorded against HEAD: `7be842f99683f443bf9776a0571917bf177d7d7e`
- Supersedes: none
- Evidence: The live Modified Hours & Closures page captured on 2026-11-02 and 2026-11-05 and the published recreation snapshots of those days showing regular pool hours on November 6 and 7.
- Privacy waivers: none

## DEC-0099 — Overlay the official Thanksgiving 2026 Dining article

- Date: 2026-11-05
- Owner: agent
- Status at record: active
- Decision: Columbia Dining's Thanksgiving 2026 article is an eighth, optional Dining source (attempt batch version 5, public snapshot version 6) with the same per-date board-plan and retail rules as Fall Break (DEC-0087); it also covers Robert F. Smith, reads a day whose only content is "All locations are closed" as closing every covered venue, reads "Faculty House" with no floor as both floors, and is applied only once Fall Break has also succeeded.
- Rationale: The article was published on 2026-10-28 and the structured feed carries nothing for November 24–29, so from 2026-11-12 the site would show regular hours for every Columbia Dining venue through Thanksgiving Day.
- Scope: Dining article parsing, source contracts and schemas, API merge, resolver precedence, browser validation, the self-hosted scraper, autofix source registry, hours audit, tests, and dining operations documentation.
- Implementation: pending
- Recorded against HEAD: `7be842f99683f443bf9776a0571917bf177d7d7e`
- Supersedes: none
- Evidence: The official Thanksgiving 2026 Operating Hours article as rendered on 2026-11-05 (`tests/fixtures/dining-thanksgiving-2026.html`) and the Locations & Hours feed, which contains no Thanksgiving periods.
- Privacy waivers: none


## DEC-0100 — Run the TousePass advertisement creative

- Date: 2026-11-05
- Owner: user
- Status at record: active
- Decision: Replace the Folk Starbucks advertisement with the owner-supplied TousePass creative (`assets/tousepass-leaderboard-1456x180.png`, a 2x asset for the 728×90 slot) and direct the unchanged header slot to https://tousepass.com/ tagged `utm_source=lionhour`, `utm_medium=banner`, `utm_campaign=header` so TousePass can attribute LionHour clicks.
- Rationale: The owner selected a new creative and destination for the header advertisement while retaining the slot's existing behavior.
- Scope: Main-page header advertisement asset, destination, accessible labeling, and regression coverage.
- Implementation: pending
- Recorded against HEAD: `34afaadb7b3dbac2a712329afe34bb889dc482ea`
- Supersedes: DEC-0081
- Evidence: Owner-supplied TousePass leaderboard image and change request on 2026-11-05.
- Privacy waivers: none

## Update — 2026-11-05 — DEC-0100

- Type: implementation
- Implementation commit: `f100aa8c4b5a91b0e97374a982d5eb01f2ba1013` — feat: run TousePass banner
- Superseded by: none
- Note: The header now serves the owner-supplied TousePass creative and UTM-tagged destination without changing the slot's layout or responsive behavior.
- Privacy waivers: none

## DEC-0101 — Refresh the TousePass advertisement creative

- Date: 2026-11-05
- Owner: user
- Status at record: active
- Decision: Replace the DEC-0100 TousePass creative with the owner-supplied "Buy & Sell Event Tickets" version (`assets/tousepass-leaderboard-728x90.png`) and retire the earlier 1456×180 TousePass asset; the UTM-tagged destination and slot behavior are unchanged.
- Rationale: The owner supplied a revised creative for the same campaign the same day.
- Scope: Main-page header advertisement asset, accessible labeling, and regression coverage.
- Implementation: pending
- Recorded against HEAD: `993402bbbe8dec72bebd7468a6d5b489aa4813a0`
- Supersedes: DEC-0100
- Evidence: Owner-supplied revised TousePass leaderboard image and change request on 2026-11-05.
- Privacy waivers: none

## Update — 2026-11-05 — DEC-0101

- Type: implementation
- Implementation commit: `e9d07a5fc0db225541b982812eab636a6f400d0a` — feat: refresh TousePass banner creative
- Superseded by: none
- Note: The header now serves the revised TousePass creative; destination, UTM tags, and slot behavior are unchanged.
- Privacy waivers: none

## DEC-0102 — Harden hours freshness after the 2026-11-08 runner outage

- Date: 2026-11-10
- Owner: user
- Status at record: active
- Decision: Cap the headed-browser workflows' Chromium install at four minutes and skip it when the matching Chromium is on disk; run all four hours scrapers every two hours; keep Google Calendar sessions that end at midnight; have the hours audit check Joe Coffee's hand-entered hours against Joe's own pages and warn two weeks before a venue runs out of term-article hours; correct embedded fallback hours to the verified Fall 2026 schedules; say "Closed at <time>" once a venue has finished for the day; show fail-closed live-only cards as "Hours need verification" instead of "Closed today" when live data is missing.
- Rationale: The Mac runner hung in `npx playwright install chromium` from 2026-11-08 to 2026-11-10, so Dining, Recreation and Student Life served 2.5-day-old snapshots while runs read as "cancelled". A full check against every official page on 2026-11-10 found the Blue Gym 11 PM–midnight sessions missing, stale fallback hours for nine venues, and no check at all on Joe Coffee or on Blue Java Mudd's single source.
- Scope: Scraper workflows, recreation calendar parsing, hours audit, embedded VENUES fallbacks and generated SEO pages, today-hours wording, dated reminders. Milstein, Barnard Dining, Barnard Fitness and Faculty House 4th stay fail-closed (`ALL(null)`) per DEC-0033/DEC-0034.
- Implementation: pending
- Recorded against HEAD: `a1b4acab34c230e389821ddc54051874f6ec28b5`
- Supersedes: none
- Evidence: Workflow runs #323–#328 (Dining), #302–#307 (Recreation), #297–#302 (Student Life), audit runs #192–#194; official pages read in the owner's browser on 2026-11-10.
- Privacy waivers: none

## DEC-0103 — Read Thanksgiving-style dated exceptions from every source

- Date: 2026-11-22
- Owner: user
- Status at record: active
- Decision: Apply Columbia Health's dated "Alert" list (closures, early closes, appointment-only days; 24/7 phone lines kept); treat the Bookstore's starred days as this week's dated hours; limit Café East to Lerner Hall's published hours when the Dining API serves a snapshot; let a feed status that appears only on break dates (a dated period such as a private-event close) beat the break article; and apply the library calendar's "Beginning <time>" note to 24-hour days.
- Rationale: A check against the official pages on 2026-11-22 found Thanksgiving week wrong for Columbia Health, the Bookstore, Café East, Grace Dodge (11/24) and Butler (11/28) — in each case the source published the exception and the parser either ignored it or let an older source override it.
- Scope: Student Life Health and Bookstore parsing, Dining API read path and break resolution, library scraper.
- Implementation: pending
- Recorded against HEAD: `399575f536dc147513a9c72d76062a226a94aa67`
- Supersedes: none
- Evidence: Official pages read in the owner's browser on 2026-11-22 (Columbia Health alert list, Bookstore store hours, Lerner Hall building hours, Columbia Dining feed for Grace Dodge, Columbia Libraries Butler calendar).
- Privacy waivers: none

## DEC-0104 — Autofix reads unparsed dated notices and merges its own fixes behind trusted gates

- Date: 2026-11-30
- Owner: user
- Status at record: active
- Decision: (1) Every scraper keeps the page of each successful source (`pages/` in the scrape evidence), and after a verified publish `scripts/check-schedule-notices.mjs` compares dated deviation notices on those pages ("Nov 25: all departments close at 2 p.m.", "Building Open 24 Hours Beginning 11AM", "*Thanksgiving Break") with what the public endpoints serve. A notice that no venue it could be about shows any trace of — closed when it says closed, a boundary at a time that is new that day, or a day that differs from the same weekday a week away — is written to the manifest as `unparsed-notice`, and the autofix routes it like a parser failure with its own prompt, keyed on the notice set rather than the page hash. (2) Autofix pull requests merge themselves, without a person reading them, when every trusted gate passes: the existing allowlist and constraint scan; a stricter auto-merge scope (only the registered parser, its test file and one new fixture, no existing test line removed, no export removed, no filesystem access, at most 250 added parser lines); the whole suite; a rendered values table; and for a notice fix, proof that the patched parser moves at least one date of every flagged line. The merge is pinned to the checked head commit. The scrape is then re-run; if the source regresses or a notice is still not on the site, the merge is reverted automatically through a PR and Telegram is told. Kill switch: repository variable `AUTOFIX_AUTOMERGE = false` returns to review-before-merge. (3) The generate job authenticates with the owner's Claude subscription (`CLAUDE_CODE_OAUTH_TOKEN` from `claude setup-token`) instead of `ANTHROPIC_API_KEY`, so model attempts count against the plan's usage limits rather than being billed per call; the job gains `id-token: write`, which the action's token exchange requires.
- Rationale: Every Thanksgiving 2026 miss (DEC-0103) was a page announcing a dated change that a parser read past without failing, so the autofix — which only saw failures — was never offered the page, and each was found by hand days later. The owner asked for the fix loop to close without waiting on review. Removing the human read makes the trusted checks carry what the reviewer did: scope, test preservation, date-level evidence, and a post-merge check against the live site with automatic revert.
- Scope: `lib/schedule-notices.js`, `scripts/check-schedule-notices.mjs`, `lib/scrape-manifest.js` and `scrape.py` (page capture), the four scrapers' success records, the four `update-*-hours.yml` workflows, `lib/autofix-triage.js`, `lib/autofix-propose.js` (`checkAutoMerge`), `scripts/autofix-notice-gate.mjs`, `scripts/autofix-verify-merge.mjs`, `.github/autofix/prompt-notice.md`, `.github/workflows/autofix-parser.yml`, docs/automated-fix.md §2a and §5a.
- Implementation: pending
- Recorded against HEAD: `3bd726a18509e07f3af22a693a0d1bf46c054b67`
- Supersedes: DEC-0071 in part — "human diff review on GitHub before merge" is replaced by the gates above for autofix PRs that pass them; a PR that fails any gate still waits for review. The rest of DEC-0071 (generated code runs on the Mac runner without separate-user isolation) stands, and a separate unprivileged runner user is now the recommended next hardening.
- Evidence: Detector run against the 2026-11-22 Columbia Health and Bookstore pages flags 5 dates each against the pre-DEC-0103 output and none against the fixed output (`tests/schedule-notices.test.mjs`); the Butler "Beginning 11AM" cell is flagged until 11:00 is published. Not detectable by this check: the Grace Dodge private-event close (the Dining feed dates periods as epoch fields, not text) and Café East following Lerner (a resolver link, outside parser files).
- Privacy waivers: none

## DEC-0105 — A dated closure phrase does not close the whole library; a 9 PM library opening is a 9 AM slip

- Date: 2026-12-08
- Owner: user
- Status at record: active
- Decision: (1) `scrape.py` treats a closure phrase ("closed for renovation", "temporarily closed", ...) as closing the whole library only when the parsed calendar has no open day; when open days remain, the dated cells (already "Closed" on the affected days) are published as they are. (2) The meridiem correction is widened from the exact 9:00PM–5:00PM inversion to any displayed-library interval that opens at 9 PM and closes after 9 AM the same day (the 9 PM–5 PM inversion and a 9 PM–11 PM sliver); it is corrected to a 9 AM opening. A 9 PM opening that runs past midnight is left as published.
- Rationale: NoCo's December 2026 calendar marks only Dec 22–23 "CLOSED FOR RENOVATION". The page-wide phrase match flagged NoCo as temporarily closed while it still listed open days, the publish validator rejected the snapshot, and no library hours published from about Dec 5 to Dec 8. The site fell back to the embedded fall schedule, so Lehman showed 9 AM–11 PM instead of its 9 AM–3 AM finals hours and Milstein (fail-closed per DEC-0033) showed no hours. Columbia's calendar also lists Avery on 2026-12-17 as 9:00PM–11:00PM, the same 9 AM-as-9 PM slip as the 2026-08-20 and 2026-11-02 cases.
- Scope: `scrape.py` (`scrape_library`, `_normalize_known_source_anomalies`), `tests/test_scrape.py`.
- Implementation: pending
- Recorded against HEAD: `e690e5a12b045f59dd2505cfd7824f1316bad060`
- Supersedes: none
- Evidence: Library workflow failures from 2026-12-05 with "[VALIDATION] science_engineering: temporarily closed schedule must contain only closed days"; the hours audit's "library stale 7.4d" alert; a live run of the patched scraper on 2026-12-08 that passes validation and matches the official calendars for all seven libraries for Dec 6–19.
- Privacy waivers: none

## DEC-0106 — Add Google Analytics 4 alongside Vercel Web Analytics

- Date: 2026-12-08
- Owner: user
- Status at record: active
- Decision: LionHour loads the Google Analytics 4 tag (property "LionHour", web stream `lionhour.com`, measurement ID `G-WEZ0QQLSKX`) in the `<head>` of `index.html`, `privacy.html`, and every generated `hours/` page, in addition to Vercel Web Analytics. The tag is left off the noindex crisis and clinical service pages (SVR, CAPS, Medical Services, Alice! Health). The privacy policy discloses Google Analytics, its cookies, and Google's opt-out add-on.
- Rationale: The owner wants audience and engagement reporting that Vercel's aggregate page-view counts do not provide. Google Analytics sets cookies and sends data to Google, so the policy's earlier description of measurement as anonymized aggregate views was no longer complete; a visit to a crisis or clinical page is not something to report to a third party.
- Scope: `index.html`, `privacy.html`, `scripts/generate-seo.mjs` (`GA_TAG`), generated `hours/*.html`, `tests/google-analytics.test.mjs`.
- Implementation: pending
- Recorded against HEAD: `554ed4b42e1b4f95e6976275f218104637eae675`
- Supersedes: DEC-0046 in part — Vercel Web Analytics stays, but is no longer the only site-visit measurement and measurement is no longer cookie-free.
- Evidence: The user's 2026-12-08 request to add GA4 and build it into the Google account open in their browser.
- Privacy waivers: none

## DEC-0107 — Add Rides as a separate, email-verified feature

- Date: 2026-12-21
- Owner: user
- Status at record: active
- Decision: LionHour gains Rides at `/rides`, where students post an airport trip in either direction and others ask to join. Browsing is open; posting or joining requires a one-time code sent to a Columbia or Barnard address (school subdomains included). A poster sees a rider's name, email and phone as soon as the rider asks; a rider gets the poster's contact details only once accepted. Phone numbers are required. Riders can withdraw and can add a note; posters cannot edit a trip. Reports alert the owner on Telegram and hide nothing automatically. Emails are sent from `rides@gaplesslabs.com` through Resend. Rides must add no new subscription or charge: it runs on the existing Vercel Pro plan and the free Resend and Upstash plans, with new codes pausing at 80 emails a day.
- Rationale: Students already coordinate airport rides informally; a list on a site they open daily removes the searching. Verification is limited to Rides so the rest of the site stays login-free. Keeping Rides in its own page, function and storage prefix means a fault in it cannot affect hours, menus or votes.
- Scope: `rides.html`, `assets/rides.js`, `api/rides.js`, `lib/rides-*.js`, `tests/rides-*.test.mjs`, `tests/helpers/rides-*.mjs`, `vercel.json`, `privacy.html`, `docs/rides-operations.md`. `index.html` is unchanged until the Rides tab is launched.
- Implementation: pending
- Recorded against HEAD: `cf0a22b993d95eb3014e6c434e1fe488e940d19e`
- Supersedes: none
- Evidence: The user's 2026-12-21 requests and answers in the planning conversation, and the plan "LionHour airport rides plan".
- Privacy waivers: none

## DEC-0108 — Launch the Rides tab on the home page

- Date: 2026-12-22
- Owner: user
- Status at record: active
- Decision: The home page's category tab row gains a seventh tab, "Rides", a plain link to `/rides`. It has no `data-cat`, so the tab click handler leaves it alone and the browser navigates. `/rides` is added to the sitemap and the `noindex` tag is removed from `rides.html`. On phones the tabs are set at 12px with 7px side padding (was 12.5px and 8.8px), the same as the Rides page, so all seven fit a 390px screen without scrolling. Nothing else on the home page changes.
- Rationale: Rides was merged and switched on (DEC-0107) but reachable only by typing the address. The owner asked for the tab before the real-inbox email test rather than after it.
- Scope: `index.html` (tab row, tab click handler), `rides.html`, `scripts/generate-seo.mjs`, generated `sitemap.xml`, `tests/rides-page.test.mjs`, `docs/rides-operations.md`.
- Implementation: pending
- Recorded against HEAD: `87c0a9ab5bfcd68a3c8b44b857b3bbc31dcb33bd`
- Supersedes: DEC-0107 in part — `index.html` now links to Rides.
- Evidence: The user's 2026-12-22 request "Add a tab and test it".
- Privacy waivers: none

## DEC-0109 — Rides: drop bags and flexibility, and stop past days and times in the form

- Date: 2026-12-22
- Owner: user
- Status at record: active
- Decision: (1) A trip no longer has "Your bags" or "Flexible by". The two fields are removed from the post form, the trip details, the rules and the public trip card; anything about bags or timing goes in the optional note. (2) A day before today (Eastern) is refused as a bad day rather than a bad time, and the day range is checked even when the time is missing. The post form checks the day and time as they are picked, shows the reason beside the fields, sends nothing while either has passed, and starts the date picker at today by New York's clock rather than the day the list was loaded.
- Rationale: The owner asked for both. The server already refused a departure that had passed, but the form let one be picked and said so only after "Post trip" was pressed, and a past day was reported as a problem with the time.
- Scope: `lib/rides-rules.js` (`validateTrip`, `publicConfig`), `lib/rides-store.js` (`publicTrip`), `assets/rides.js`, `tests/rides-*.test.mjs`, `tests/helpers/rides-harness.mjs`.
- Implementation: pending
- Recorded against HEAD: `36daf184ef0d5e277fbdaff07d04b889fc0ce77b`
- Supersedes: DEC-0107 in part — trips no longer carry bags or flexibility.
- Evidence: The user's 2026-12-22 requests "Make it impossible to list a time or date that has already passed" and "Remove the your bags and flexible by".
- Privacy waivers: none

## DEC-0110 — Rides: no email codes, a three-screen post form, no campus meeting spot

- Date: 2026-12-22
- Owner: user
- Status at record: active
- Decision: (1) Posting or asking to join no longer needs a one-time code. Rides checks only that the address ends in `columbia.edu` or `barnard.edu`, school subdomains included; a trip or request goes live at once. The 30-day confirmed browser is gone with the codes. (2) Because nothing proves an address belongs to whoever typed it, the manage link and the request link are sent only by email and are never returned to the browser that submitted the form. If that email cannot be sent, nothing is posted or requested. (3) Each email and each network is limited to six and 30 posts or requests an hour. Typing the poster's own address, or one that already asked, is answered like any other request and does nothing. (4) "Post a trip" is three screens: direction and airport; day, time, open spots and note; then name, email and phone. (5) Campus-to-airport trips have no "Meet at"; airport-to-campus trips keep the terminal picker on the second screen.
- Rationale: In the owner's first live test the code email reached Columbia's mail servers at once but arrived in the inbox slowly, and he asked for the code to go. He chose to keep contact details flowing only to real inboxes, to keep school subdomains, and to keep the terminal for arrivals. The page and the privacy policy no longer say that everyone has confirmed an email.
- Scope: `lib/rides-rules.js`, `lib/rides-service.js`, `lib/rides-store.js`, `lib/rides-email.js`, `assets/rides.js`, `rides.html`, `privacy.html`, `docs/rides-operations.md`, `tests/rides-*.test.mjs`, `tests/helpers/rides-harness.mjs`.
- Implementation: pending
- Recorded against HEAD: `9c28e0c87cf13e0008c0b1605bb4f6ab788cc69c`
- Supersedes: DEC-0107 in part — email verification, the confirmed browser, and the fixed campus meeting spots.
- Evidence: The user's 2026-12-22 request and his four answers (emailed link only; school subdomains; keep the terminal picker; merge when tests pass). Resend's log showing both code emails "delivered" while he reported them slow to arrive.
- Privacy waivers: none

## DEC-0111 — Rides: cancel your own trip from the list

- Date: 2026-12-22
- Owner: user
- Status at record: active
- Decision: The reply to a post carries a cancel-only key for that trip, which the browser keeps. The Rides page shows "Cancel trip" on the poster's own trips, in the list and under "Yours", with a confirm step. A browser that has opened the emailed manage link gets the same button. The key cancels that one trip and is refused by every other action; its reply names no rider and carries no contact details. Riders who had asked or been accepted are emailed, as with any cancellation. A trip cancelled from a browser is hidden there at once, since the public list is cached for 30 seconds.
- Rationale: The owner asked to cancel a trip directly from the Rides page. Since DEC-0110 the manage link arrives only by email, which can be slow, so a poster who made a mistake had no quick way to take the trip down. Cancelling reveals nothing, so it is safe to give to a browser whose email address was never confirmed.
- Scope: `lib/rides-service.js` (`post`, `cancel`), `assets/rides.js`, `rides.html`, `privacy.html`, `docs/rides-operations.md`, `tests/rides-service.test.mjs`, `tests/rides-page.test.mjs`.
- Implementation: pending
- Recorded against HEAD: `c1911c45bc4b931bb75f021289151f44dc694d62`
- Supersedes: DEC-0110 in part — the posting browser now holds one key, limited to cancelling.
- Evidence: The user's 2026-12-22 request "Make it so I can also directly cancel a trip from the rides page if it is mine".
- Privacy waivers: none

## DEC-0112 — Rides: refined look for Post a trip

- Date: 2026-12-22
- Owner: user
- Status at record: active
- Decision: On "Post a trip", a picked option is tinted, outlined and ticked instead of filled solid blue, so the only solid blue control is the button that moves forward. Direction is two tiles with a plane icon and a line saying which way; Airport is three tiles showing the code with the name beneath. The steps are numbered dots joined by a line, ticked once done. "Next" carries an arrow and, on wide screens, sits at the right at its natural width instead of spanning the page. "Open spots" uses the same picked style. Nothing about what is asked or stored changes.
- Rationale: The owner asked for the first screen's appearance to be refined. Two selected options and the Next button were three equally heavy blue blocks, so nothing read as the main action, and the step bar sat apart from its labels.
- Scope: `rides.html` (styles), `assets/rides.js` (`viewPost`).
- Implementation: pending
- Recorded against HEAD: `c1911c45bc4b931bb75f021289151f44dc694d62`
- Supersedes: none
- Evidence: The user's 2026-12-22 screenshot of the first screen and request "Refine the appearance of this".
- Privacy waivers: none

## DEC-0113 — Rides: nothing preselected on Post a trip, and a Back button beside Next

- Date: 2026-12-22
- Owner: user
- Status at record: active
- Decision: The first screen of "Post a trip" opens with no direction and no airport picked (it used to open on "To the airport" and JFK). Next waits until both are chosen and says which is missing; a new post after a finished one starts empty again. Every screen has a Back button at the bottom, opposite Next or Post trip: on the first screen it returns to the list, on the others to the previous screen. The Back arrow at the top stays.
- Rationale: The owner asked for both. A preselected airport is easy to post by mistake, and a wrong airport makes a trip useless to the people who join it.
- Scope: `assets/rides.js` (`viewPost`, `submitPost`, the pick handler), `rides.html` (styles), `tests/rides-page.test.mjs`.
- Implementation: pending
- Recorded against HEAD: `4d1d04777908f6006c60310a0e39425ec8ed827c`
- Supersedes: none
- Evidence: The user's 2026-12-22 requests "Have it not be autoselected" and "Also add a back button at the bottom to mirror the next button".
- Privacy waivers: none

## DEC-0114 — Rides: header matches the home page, and a tidier trip list

- Date: 2026-12-22
- Owner: user
- Status at record: active
- Decision: (1) The Rides header uses the home page's layout and measurements: on wide screens one row with the title at the left, the sponsor banner on the centre line and Feedback and About at the right; on phones the banner on its own row above the title. The banner's space is held from the start and given back only if no banner can be loaded. The tab row uses the home page's spacing. (2) On the trip list, "Yours" is the one place to act on your own trips and requests (See requests, Cancel trip, See request); the list marks them with a "Your trip" or "Requested" badge and offers no second button. The direction filter is a two-way switch and the airport filter a row of chips, neither filled solid, so "Post a trip" is the only strong button. Trip rows are one line with the badges and button at the right.
- Rationale: The owner asked why the title and banner looked awkward and asked for the page to be refined. The Rides header had used the phone layout at every width (banner stacked above a title row capped at 1200px), so the title sat inset under the banner, the header was twice the home page's height, and it jumped when the banner loaded. The list showed the same Cancel button twice for one trip.
- Scope: `rides.html` (header markup and styles, list styles), `assets/rides.js` (`viewList`, `pills`, `showAd`), `tests/rides-page.test.mjs`.
- Implementation: pending
- Recorded against HEAD: `85d137c64a8b7d776c49982a07a8bb54b34a8fb8`
- Supersedes: DEC-0111 in part — Cancel trip is offered under "Yours" only, no longer in the list row as well.
- Evidence: The user's 2026-12-22 screenshot of the Rides page and request; a browser test that compares the position and size of the title, banner and links on `/rides` and `/` at 1280, 760 and 390px.
- Privacy waivers: none

## DEC-0115 — Rides: make the "Yours" section stand out

- Date: 2026-12-22
- Owner: user
- Status at record: active
- Decision: The section listing a person's own trips and requests is tinted pale blue and outlined in Columbia blue, with a titled header ("Your trip", "Your trips and requests") beside a person icon in place of the small grey "YOURS" label. Each trip or request is a white row inside it with larger type. On phones the row's buttons span its width. What the section does is unchanged.
- Rationale: The owner asked for the section to be more obvious on phone and desktop. As a white card with a small grey label it looked like one more row of the public list.
- Scope: `rides.html` (styles), `assets/rides.js` (`viewList`).
- Implementation: pending
- Recorded against HEAD: `6a849bb5bb9985192cb359b2b4d7b45d52190f62`
- Supersedes: none
- Evidence: The user's 2026-12-22 screenshot of the section and request.
- Privacy waivers: none

## DEC-0116 — Rides: its own link preview image

- Date: 2026-12-22
- Owner: user
- Status at record: active
- Decision: `/rides` declares its own Open Graph and Twitter card tags, pointing at `assets/lionhour-rides-preview.png` (1200 by 630): the LionHour mascot and wordmark, "Share an Uber to the airport", the three airports, and a sample trip list. The home page keeps its existing image. The sample names and times in the image are invented.
- Rationale: The owner asked for a preview image for the Rides page alone, for when its link is pasted into a message. The page had no preview tags, so apps showed a bare link.
- Scope: `rides.html` (head), `assets/lionhour-rides-preview.png`, `tests/social-preview.test.mjs`.
- Implementation: pending
- Recorded against HEAD: `006a22cd87a9c9bcc3446d2751291f49798ba9b5`
- Supersedes: none
- Evidence: The user's 2026-12-22 request "Add a preview image just for the rides page when I paste the link".
- Privacy waivers: none

## DEC-0117 — Resolve Barnard holiday rows by weekday when the schedule heading has no year

- Date: 2026-12-30
- Owner: shared
- Status at record: active
- Decision: `extract_barnard_holiday_closures` takes its candidate years from the schedule heading above the closure table when that heading names one. When it names none, the candidates are last year, this year and next year, and each row's stated weekday picks the year. A row whose weekday matches no candidate is still rejected, and so is a heading that names a year more than one away from today.
- Rationale: Barnard replaced "Fall 2026 Hours" with "Intersession (January 4 - January 18)". With no year in the heading the parser rejected the whole page, Barnard counted as a failed library, and no library snapshot published from 2026-12-15, so every library fell back to term hours through winter break. Within three consecutive years a month, day and weekday match at most one year, so rows still resolve to exact dates. Last year is a candidate so that "Thursday, December 24 - Sunday, January 3" still resolves when read on January 1-3; the autofix proposal in PR #65 used this year and next year only and would have failed again on those days.
- Scope: `scrape.py`, `tests/test_scrape.py`, `tests/fixtures/barnard-library-holidays-2026-12-23.html` (captured by the autofix workflow).
- Implementation: pending
- Recorded against HEAD: `8643e98598f0f569bed39e454b1ea12d6d99a03a`
- Supersedes: the year-bounded heading requirement in DEC-0033's implementation; PR #65.
- Evidence: Library workflow log, every run since 2026-12-15: "Failed to parse Barnard holiday hours: Barnard holiday closures are not bounded to the current schedule year". A run of the patched scraper against the live pages on 2026-12-30 exits 0 and matches the official calendars for all seven libraries for December 27 - January 2.
- Privacy waivers: none

## DEC-0118 — Dated break hours stand in when a live feed is down

- Date: 2026-12-30
- Owner: user
- Status at record: active
- Decision: `assets/break-hours.js` holds, by date, what each official page published for winter break 2026-27 for all 44 venues. `index.html` writes the next seven days of it onto each venue before the first render. A live feed that loads replaces it for that feed's venues; the table is trusted only while `venue.hours` is still the object it wrote. Where a page publishes no break hours (Joe Coffee, Brewpunk, the bookstore after January 3, Cafe East after January 3, Lerner on January 18, Columbia Health on January 18) the day reads "Hours need verification" and is not guessed. After the table's last date it does nothing. For libraries, whose live feed covers one Sunday-to-Saturday week, the table also supplies the days after Saturday once live hours are on. The status lines read "winter break hours, checked Dec 30" in place of "embedded fallback" while the table is in use.
- Rationale: The owner reported on 2026-12-28 that every category's hours were wrong for winter break. The embedded weekly hours are the term schedule, and all four feeds were down: the library scraper since 2026-12-15 (DEC-0117) and the dining, recreation and student-services workflows since 2026-12-16 to 12-18 because the self-hosted Mac runner stopped picking up jobs. The page showed John Jay, Dodge and Lerner open on term hours and Butler open 24 hours while they were closed or on reduced hours. Weekly hours cannot express a break, and live feeds can fail exactly then.
- Scope: `assets/break-hours.js` (new), `index.html` (script tag, `sourceStatus`, status-line fallbacks, startup), `tests/break-hours.test.mjs` (new). Milstein, Barnard Dining, Barnard Fitness and Faculty House 4th keep their fail-closed embedded hours (DEC-0033/DEC-0034); the table gives them dated official closures and hours only inside its date range.
- Upkeep: the table is a snapshot read on its `CHECKED` date. Replace its rules before each break, and correct it if an official page changes; the live feeds remain the source of truth whenever they run.
- Implementation: pending
- Recorded against HEAD: `8643e98598f0f569bed39e454b1ea12d6d99a03a`
- Supersedes: none
- Evidence: Official pages read in the owner's browser on 2026-12-28 and 2026-12-30: dining.columbia.edu/news/winter-break-2026-operating-hours, hours.library.columbia.edu (seven calendars, December and January), library.barnard.edu/visit/hours, dineoncampus.com/barnard/hours-of-operation (four weeks), perec.columbia.edu, barnard.edu/lefrak-center/physical-well-being, lernerhall.columbia.edu, mailservices.columbia.edu, health.columbia.edu, columbia.bncollege.com, joecoffeecompany.com (three pages).
- Privacy waivers: none
