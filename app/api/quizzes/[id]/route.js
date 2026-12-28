import { NextResponse } from 'next/server';
import QZ from '@/lib/quizzes-fs';
import { adminDenied } from '@/lib/admin-auth';

export const dynamic = 'force-dynamic';

export async function GET(request, { params }) {
  const denied = adminDenied(request);
  if (denied) return denied;
  await QZ.refresh();
  const quiz = QZ.rawOne(params.id);
  if (!quiz) return NextResponse.json({ error: 'Hittades inte' }, { status: 404 });
  return NextResponse.json({ quiz, version: QZ.version(quiz) });
}

export async function DELETE(request, { params }) {
  const denied = adminDenied(request);
  if (denied) return denied;
  const res = await QZ.remove(params.id);
  if (res.error) return NextResponse.json({ error: res.error }, { status: res.unavailable ? 503 : 404 });
  return NextResponse.json(res);
}
