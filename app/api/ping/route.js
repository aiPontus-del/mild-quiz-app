// Keep-alive: the host screen pings this every few minutes while it is open,
// so Render's free instance doesn't spin down mid-game. Once the host page
// closes, pings stop and the instance may sleep as usual.
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({ ok: true, t: Date.now() });
}
