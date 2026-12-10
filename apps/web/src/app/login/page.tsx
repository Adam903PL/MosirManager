import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getViewer } from '@/lib/viewer';
import { homeByRole } from '@/lib/auth-profile';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { LoginForm } from './login-form';
export default function Login() {
  return (
    <Suspense fallback={<p role="status">Ładowanie logowania…</p>}>
      <LoginContent />
    </Suspense>
  );
}

async function LoginContent() {
  const viewer = await getViewer();
  if (viewer) redirect(homeByRole[viewer.role]);
  return (
    <Card className="mx-auto mt-12 max-w-md">
      <CardHeader>
        <CardTitle>Zaloguj się</CardTitle>
        <CardDescription>Sport po dzwonku. Panel szkoły i operatora MOSiR.</CardDescription>
      </CardHeader>
      <CardContent>
        <LoginForm />
      </CardContent>
    </Card>
  );
}
