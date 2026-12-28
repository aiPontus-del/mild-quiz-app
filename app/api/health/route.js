// Reads from the database and says whether it answered. Called twice a week by
// .github/workflows/databas.yml: Upstash deletes free databases that are not
// used, and /api/ping never touches the database.
import { NextResponse } from 'next/server';
import store from '@/lib/store';

export const dynamic = 'force-dynamic';

// The route is public, so don't let repeated calls use up the database quota.
const REUSE_MS = 60 * 1000;
let last = null; // { at, check }

export async function GET() {
  if (!last || Date.now() - last.at > REUSE_MS) last = { at: Date.now(), check: store.check() };
  try {
    await last.check;
    return NextResponse.json({ ok: true });
  } catch (e) {
    last = null; // a failed check may be retried at once
    console.error('[health] database check failed', e.message);
    return NextResponse.json({ ok: false, error: 'Databasen svarar inte' }, { status: 503 });
  }
}
