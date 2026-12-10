'use client';
import { usePathname } from 'next/navigation';
export function RouteLabel() {
  const path = usePathname();
  return (
    <span className="border-l border-current/40 pl-5 font-mono text-xs">
      {path.startsWith('/pay/') ? '/pay / płatność' : path}
    </span>
  );
}
