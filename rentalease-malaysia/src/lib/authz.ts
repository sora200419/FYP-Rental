import { getServerSession, type Session } from 'next-auth';
import { NextResponse } from 'next/server';
import { authOptions } from './auth';

export type AllowedRole = 'LANDLORD' | 'TENANT' | 'ADMIN';

type ActiveSession = Session & {
  user: NonNullable<Session['user']> & { id: string; role: string };
};

export async function requireActiveSession(
  allowedRoles?: AllowedRole[],
): Promise<
  { ok: true; session: ActiveSession } | { ok: false; response: NextResponse }
> {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Unauthorised' }, { status: 401 }),
    };
  }

  if (session.user.isSuspended === true) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Your account has been suspended.' },
        { status: 403 },
      ),
    };
  }

  if (allowedRoles && !allowedRoles.includes(session.user.role as AllowedRole)) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }),
    };
  }

  return { ok: true, session: session as ActiveSession };
}
