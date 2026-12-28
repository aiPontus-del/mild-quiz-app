import { NextResponse } from 'next/server';
import QZ from '@/lib/quizzes-fs';
import { isAdminAuthed } from '@/lib/admin-auth';

export const dynamic = 'force-dynamic';

const denied = () => NextResponse.json({ error: 'Fel lösenord' }, { status: 401 });

export async function GET(request) {
  if (!isAdminAuthed(request)) return denied();
  await QZ.refresh();
  return NextResponse.json({ quizzes: QZ.rawList() });
}

export async function POST(request) {
  if (!isAdminAuthed(request)) return denied();
  let body;
  try { body = await request.json(); } catch (e) { return NextResponse.json({ error: 'Ogiltig JSON' }, { status: 400 }); }
  const res = await QZ.save(body);
  if (res.error) return NextResponse.json({ error: res.error }, { status: res.unavailable ? 503 : 400 });
  return NextResponse.json(res);
}
