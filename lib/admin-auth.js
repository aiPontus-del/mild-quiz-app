// Admin lock for /admin and the whole quiz REST API, including GET: the raw quiz
// JSON contains the correct answers and could otherwise be fetched mid-game.
// Without ADMIN_PASSWORD it is open in local dev but locked in production, so a
// missing setting never exposes the quizzes.
import { createHash, timingSafeEqual } from 'crypto';
import { NextResponse } from 'next/server';

const MAX_FAILED = 10;
const WINDOW_MS = 15 * 60 * 1000;
// shared between the API routes, which are bundled separately
const failed = (globalThis.__mqFailedLogins ||= new Map()); // client -> { count, until }

const digest = (s) => createHash('sha256').update(s).digest();

// Only addresses set by the proxy: the first ones in x-forwarded-for can be made up.
function clientOf(request) {
  const h = request.headers;
  return h.get('cf-connecting-ip') || (h.get('x-forwarded-for') || '').split(',').pop().trim() || 'okänd';
}

const no = (error, status) => NextResponse.json({ error }, { status });

// Returns a response to send back, or null when the caller is let in.
export function adminDenied(request) {
  const pw = process.env.ADMIN_PASSWORD;
  if (!pw) {
    if (process.env.NODE_ENV !== 'production') return null;
    return no('Admin är låst eftersom inget lösenord är inställt. Sätt ADMIN_PASSWORD i Render.', 503);
  }
  const given = request.headers.get('x-admin-password');
  if (!given) return no('Ange lösenordet', 401);

  const now = Date.now();
  const client = clientOf(request);
  let entry = failed.get(client);
  if (entry && entry.until <= now) { failed.delete(client); entry = null; }
  if (entry && entry.count >= MAX_FAILED) {
    return no(`För många försök. Vänta ${Math.ceil((entry.until - now) / 60000)} minuter och försök igen.`, 429);
  }
  if (timingSafeEqual(digest(given), digest(pw))) { failed.delete(client); return null; }

  if (!entry) {
    for (const [k, v] of failed) if (v.until <= now) failed.delete(k);
    entry = { count: 0, until: now + WINDOW_MS };
    failed.set(client, entry);
  }
  entry.count += 1;
  return no('Fel lösenord', 401);
}
