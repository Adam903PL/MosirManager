import { redirect } from 'next/navigation';
import { getViewer } from '@/lib/viewer';
import { homeByRole } from '@/lib/auth-profile';
export default async function Home() {
  const viewer = await getViewer();
  redirect(viewer ? homeByRole[viewer.role] : '/login');
}
