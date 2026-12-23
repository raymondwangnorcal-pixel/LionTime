/**
 * rides-email.js — the emails Rides sends, and the Resend call that sends them.
 *
 * Resend is called over plain HTTPS so the project gains no new dependency.
 * Each message is built as text plus matching simple HTML.
 */
import { AIRPORTS, LIMITS } from './rides-rules.js';

const RESEND_URL = 'https://api.resend.com/emails';
export const DEFAULT_FROM = 'LionHour Rides <rides@gaplesslabs.com>';
const CODE_MINUTES = LIMITS.codeTtlSeconds / 60;

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function time12(time) {
  const [h, m] = time.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

function dayLabel(date) {
  const [y, m, d] = date.split('-').map(Number);
  return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric' })
    .format(new Date(Date.UTC(y, m - 1, d)));
}

/** "9:00 AM from Columbia to JFK on Tuesday, December 22" */
export function tripLine(trip) {
  const airport = AIRPORTS[trip.airport]?.name || trip.airport;
  const route = trip.direction === 'from_airport' ? `from ${airport} to Columbia` : `from Columbia to ${airport}`;
  return `${time12(trip.time)} ${route} on ${dayLabel(trip.date)}`;
}

function meetLine(trip) {
  return `Meet at: ${trip.meet}${trip.direction === 'from_airport' ? `, ${AIRPORTS[trip.airport]?.name || trip.airport}` : ''}`;
}

/** Turns paragraphs (strings, or [label, url] links) into the text and HTML bodies. */
function compose(subject, blocks) {
  const footer = 'LionHour Rides is operated by Gapless Labs, not by Columbia or Barnard. LionHour handles no money. Meet in a public place.';
  const text = [...blocks.map(b => (Array.isArray(b) ? `${b[0]}: ${b[1]}` : b)), footer].join('\n\n');
  const html = [
    '<div style="font-family:-apple-system,Segoe UI,Arial,sans-serif;font-size:15px;line-height:1.5;color:#1a1a2e;max-width:520px">',
    ...blocks.map(b => (Array.isArray(b)
      ? `<p><a href="${esc(b[1])}" style="color:#1D4F91;font-weight:600">${esc(b[0])}</a></p>`
      : `<p>${esc(b).replace(/\n/g, '<br>')}</p>`)),
    `<p style="font-size:12.5px;color:#5a6278;border-top:1px solid #e4e9ef;padding-top:12px">${esc(footer)}</p>`,
    '</div>',
  ].join('');
  return { subject, text, html };
}

export const messages = {
  /** Sent before a trip is posted. The manage link starts working once the code is confirmed. */
  postCode({ code, trip, manageUrl }) {
    return compose(`${code} is your LionHour Rides code`, [
      `Your code is ${code}. Enter it on LionHour to post your trip. It works for ${CODE_MINUTES} minutes.`,
      `Trip: ${tripLine(trip)}\n${meetLine(trip)}`,
      'Once your trip is posted, this private link is how you see requests and accept riders. Keep it to yourself.',
      ['Manage your trip', manageUrl],
      "If you didn't ask for this, ignore this email and nothing will be posted.",
    ]);
  },

  posted({ trip, manageUrl }) {
    return compose('Your LionHour Rides trip is posted', [
      `Your trip is live: ${tripLine(trip)}\n${meetLine(trip)}`,
      'This private link is how you see requests and accept riders. Keep it to yourself.',
      ['Manage your trip', manageUrl],
    ]);
  },

  joinCode({ code, trip, posterName, requestUrl }) {
    return compose(`${code} is your LionHour Rides code`, [
      `Your code is ${code}. Enter it on LionHour to ask to join ${posterName}'s ride. It works for ${CODE_MINUTES} minutes.`,
      `Trip: ${tripLine(trip)}\n${meetLine(trip)}`,
      `Once you've asked, this link shows whether ${posterName} accepted and lets you withdraw.`,
      ['See or withdraw your request', requestUrl],
      "If you didn't ask for this, ignore this email and nothing will be sent.",
    ]);
  },

  newRequest({ trip, riderName, manageUrl }) {
    return compose(`${riderName} asked to join your ride`, [
      `${riderName} asked to join your trip: ${tripLine(trip)}.`,
      'Open your trip to see their contact details and accept or decline.',
      ['Review the request', manageUrl],
    ]);
  },

  accepted({ trip, poster, requestUrl }) {
    return compose(`You're in: ${poster.name} accepted your request`, [
      `${poster.name} accepted you for the trip: ${tripLine(trip)}\n${meetLine(trip)}`,
      `Reach ${poster.name} to sort out the details:\nEmail: ${poster.email}\nPhone: ${poster.phone}`,
      "Can't make it any more? Withdraw so the spot opens up for someone else.",
      ['See or withdraw your request', requestUrl],
    ]);
  },

  declined({ trip, posterName, listUrl }) {
    return compose('Your LionHour Rides request was declined', [
      `${posterName} couldn't fit you in the trip: ${tripLine(trip)}.`,
      'Other trips may still have room.',
      ['Browse trips', listUrl],
    ]);
  },

  cancelled({ trip, posterName, listUrl }) {
    return compose('A LionHour Rides trip you asked to join was cancelled', [
      `${posterName} cancelled the trip: ${tripLine(trip)}.`,
      'Other trips may still have room.',
      ['Browse trips', listUrl],
    ]);
  },

  withdrawn({ trip, riderName, manageUrl }) {
    return compose(`${riderName} withdrew from your ride`, [
      `${riderName} can no longer join your trip: ${tripLine(trip)}. Their spot is open again.`,
      ['Manage your trip', manageUrl],
    ]);
  },
};

/**
 * Sends through Resend. Resolves to { ok, status } and never throws, so a
 * failed email can be reported to the person instead of crashing the request.
 */
export function createRidesMailer({ apiKey, from = DEFAULT_FROM, fetchImpl = fetch, logger = console }) {
  return {
    configured: Boolean(apiKey),
    async send({ to, message, idempotencyKey }) {
      if (!apiKey) return { ok: false, status: 0 };
      try {
        const response = await fetchImpl(RESEND_URL, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
            ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
          },
          body: JSON.stringify({ from, to: [to], subject: message.subject, text: message.text, html: message.html }),
        });
        if (!response.ok) logger.error('Rides email was not accepted', { status: response.status });
        return { ok: response.ok, status: response.status };
      } catch (error) {
        logger.error('Rides email request failed', { name: error?.name });
        return { ok: false, status: 0 };
      }
    },
  };
}

/** Sends a report alert to the LionHour Telegram bot's owners. */
export function createRidesNotifier({ botToken, chatIds, fetchImpl = fetch, logger = console }) {
  const ids = String(chatIds || '').split(',').map(id => id.trim()).filter(Boolean);
  return {
    configured: Boolean(botToken && ids.length),
    async send(text) {
      if (!botToken || !ids.length) return false;
      let delivered = false;
      for (const chatId of ids) {
        try {
          const response = await fetchImpl(`https://api.telegram.org/bot${botToken}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
          });
          delivered = delivered || response.ok;
        } catch (error) {
          logger.error('Rides report alert failed', { name: error?.name });
        }
      }
      return delivered;
    },
  };
}
