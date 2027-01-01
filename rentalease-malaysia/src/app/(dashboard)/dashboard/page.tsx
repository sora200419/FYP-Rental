import { getCachedSession } from '@/lib/serverSession';
import { redirect } from 'next/navigation';

export default async function DashboardPage() {
  const session = await getCachedSession();

  if (!session) redirect('/login');

  if (session.user.role === 'LANDLORD') redirect('/dashboard/landlord');
  if (session.user.role === 'TENANT') redirect('/dashboard/tenant');
  if (session.user.role === 'ADMIN') redirect('/dashboard/admin');
  redirect('/login');
}
