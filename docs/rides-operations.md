# Rides operations

Rides lets students post an airport trip, in either direction, and find others
to split the car with. It lives at `/rides` and is separate from the hours,
menus and vote code: its own page, one API function, its own storage prefix.

## Pieces

| File | Role |
| --- | --- |
| `rides.html`, `assets/rides.js` | The page. No Google Analytics. |
| `api/rides.js` | The one Vercel function. Reads the settings below. |
| `lib/rides-rules.js` | Fixed choices (airports, terminals), limits, input checks. |
| `lib/rides-service.js` | Posting, joining, accepting, withdrawing, cancelling, reports. |
| `lib/rides-store.js` | Upstash keys under `lionhour:rides:v1`. Preview builds use `lionhour:rides:v1:preview`. |
| `lib/rides-email.js` | Email wording, the Resend call, and the Telegram report alert. |

## Settings (Vercel environment variables)

| Name | Needed | Purpose |
| --- | --- | --- |
| `RIDES_ENABLED` | `true` to open | The on/off switch. Anything else keeps posting and joining closed. |
| `RIDES_SECRET` | yes | Long random text. Signs private links and scrambles emails in storage. Generate with `openssl rand -hex 32`. Changing it breaks every private link already emailed. |
| `RESEND_API_KEY` | yes | Sends the emails. A Resend key limited to sending is enough. |
| `RIDES_FROM_EMAIL` | no | Sender. Defaults to `LionHour Rides <rides@gaplesslabs.com>`. The domain must be verified in Resend. |
| `RIDES_ORIGIN` | no | Base of links in emails. Defaults to `https://lionhour.com`. |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_OWNER_USER_IDS` | already set | Report alerts go to the bot's owners. |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | already set | Storage. Set for Production only, so preview builds cannot store trips. |

With any of the first three missing, `/rides` still loads and says Rides isn't
open yet. Private links that were already emailed keep working while
`RIDES_SECRET` is set, so switching off never strands a poster.

## Turning it off

Set `RIDES_ENABLED` to `false` and redeploy. New posts and requests stop;
posters can still open their trips, accept, decline and cancel.

## Staying inside the free plans

- **Resend, 100 emails a day.** A match is four emails: the poster's private
  link, the rider's private link, the alert to the poster, and the acceptance.
  The service counts what it sends each UTC day: new posts and requests pause
  at 80, everything pauses at 100. The page tells the person to try again
  after the evening reset.
- **Upstash, 500,000 commands a month.** The public list is one command and is
  cached at Vercel's edge for 30 seconds. A post or a request is roughly 10 to 15.
- **Vercel.** One function. Nothing scheduled.

## What is stored, and for how long

| Key under the prefix | Holds | Expires |
| --- | --- | --- |
| `trip:<id>` | Trip, with the poster's name, email and phone | End of the day after the trip, Eastern |
| `requests:<tripId>` | Riders' names, emails, phones, notes | Same as the trip |
| `taken:<tripId>` | Spots taken | Same as the trip |
| `public` | Public cards only, no contact details | Each card when its trip leaves |
| `email:<hash>` | Which trips and requests an email has, for the limits | About two months after the last trip |
| `count:*`, `mark:*` | Rate limits, the daily email count, report marks | One hour to two days |

## Reports

"Report this post" sends the trip ID and its public details to Telegram with a
link. The link opens a page showing the trip and a **Hide trip** button; nothing
is hidden until that button is pressed. A hidden trip leaves the list and the
poster sees that it was hidden.

## Limits

Two upcoming trips and five open requests per email, one request per trip per
email, six posts or requests per email and 30 per network each hour, trips up
to 60 days ahead. All of them are in `LIMITS` in `lib/rides-rules.js`.

## No email codes

Since DEC-0110 nobody confirms their email with a code. Rides checks only that
the address ends in `columbia.edu` or `barnard.edu` (school subdomains count).
Anyone can type such an address, so two rules carry the weight the code used to:

- **Private links are only emailed.** The reply to a post or a request never
  contains the manage or request link, and the page stores none until one has
  been opened from an email. Riders' contact details therefore only reach
  someone who can read the poster's inbox, and the poster's only reach someone
  who can read the rider's.
- **The hourly limits above** stop one person filling the list or someone
  else's inbox. A post or request for an address that owns the trip, or has
  already asked, is answered like any other and does nothing, so typing an
  address never reveals whose trip it is.

The one thing the posting browser does get is a **cancel-only key** for its own
trip (DEC-0111). It can take the trip down from the list and nothing else: it
opens no page, shows no requests, and is refused by every other action.

What this does not stop: a trip posted under an address the poster cannot
read. It is listed, nobody can manage it, and it leaves the list when it
departs. The real owner of the address gets the email and can cancel it.

## Launch steps

1. Add the three settings and redeploy. Done 2026-12-22.
2. Add the Rides tab to `index.html`, add `/rides` to the sitemap, and remove
   the `noindex` line from `rides.html`. Done 2026-12-22 (DEC-0108).
3. Post, join and accept with real Columbia and Barnard inboxes.

To take the tab down again, delete the Rides link from the tab row in
`index.html`. To close Rides without a code change, set `RIDES_ENABLED` to
anything but `true` and redeploy; the tab then leads to the "isn't open yet"
page.
