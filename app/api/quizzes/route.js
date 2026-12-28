import { NextResponse } from 'next/server';
import QZ from '@/lib/quizzes-fs';
import { adminDenied } from '@/lib/admin-auth';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const denied = adminDenied(request);
  if (denied) return denied;
  await QZ.refresh();
  return NextResponse.json({ quizzes: QZ.rawList().map((q) => ({ ...q, ...QZ.origin(q.id) })), stale: QZ.isStale() });
}

export async function POST(request) {
  const denied = adminDenied(request);
  if (denied) return denied;
  let body;
  try { body = await request.json(); } catch (e) { return NextResponse.json({ error: 'Ogiltig JSON' }, { status: 400 }); }
  const res = await QZ.save(body);
  if (res.error) return NextResponse.json({ error: res.error, conflict: res.conflict }, { status: res.unavailable ? 503 : res.conflict ? 409 : 400 });
  return NextResponse.json(res);
}
