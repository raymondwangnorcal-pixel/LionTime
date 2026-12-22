import { createRidesMailer, createRidesNotifier } from '../lib/rides-email.js';
import { createRidesService } from '../lib/rides-service.js';
import { createRidesStore } from '../lib/rides-store.js';

/* Rides is switched on only when all three are present:
     RIDES_ENABLED=true   the on/off switch
     RIDES_SECRET         signs private links and scrambles emails in storage
     RESEND_API_KEY       sends the codes
   Without them the page still loads and says Rides isn't open yet. */
export default async function handler(req, res) {
  // POSTs must be JSON, which browsers will not send cross-site without CORS approval.
  if (req.method === 'POST' && !String(req.headers['content-type'] || '').startsWith('application/json')) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(415).json({ error: 'json_required' });
  }

  // Preview builds have no database connected. There the page loads and reports itself closed.
  const hasStore = Boolean(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN);
  let body;
  try {
    body = req.body;
  } catch {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(400).json({ error: 'bad_json' });
  }

  const service = createRidesService({
    store: hasStore ? createRidesStore() : null,
    mailer: createRidesMailer({
      apiKey: process.env.RESEND_API_KEY,
      ...(process.env.RIDES_FROM_EMAIL ? { from: process.env.RIDES_FROM_EMAIL } : {}),
    }),
    notifier: createRidesNotifier({
      botToken: process.env.TELEGRAM_BOT_TOKEN,
      chatIds: process.env.TELEGRAM_OWNER_USER_IDS,
    }),
    secret: hasStore ? process.env.RIDES_SECRET : undefined,
    enabled: process.env.RIDES_ENABLED === 'true',
    origin: process.env.RIDES_ORIGIN || 'https://lionhour.com',
  });

  const forwarded = String(req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  const result = await service.handle({ method: req.method, body, ip: forwarded });
  for (const [name, value] of Object.entries(result.headers)) res.setHeader(name, value);
  return res.status(result.status).json(result.body);
}
