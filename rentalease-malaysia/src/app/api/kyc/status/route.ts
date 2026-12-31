import { NextResponse } from 'next/server';
import { requireActiveSession } from '@/lib/authz';
import { prisma } from '@/lib/prisma';

export async function GET() {
  const auth = await requireActiveSession(['LANDLORD', 'TENANT']);
  if (!auth.ok) return auth.response;

  const submission = await prisma.kycSubmission.findUnique({
    where: { userId: auth.session.user.id },
    select: { status: true, rejectedReason: true },
  });

  if (!submission) return NextResponse.json({ status: null });

  return NextResponse.json({
    status: submission.status,
    rejectedReason: submission.rejectedReason,
  });
}
