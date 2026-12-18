'use client';

import dynamic from 'next/dynamic';

const SonnerToaster = dynamic(
  () => import('sonner').then((mod) => mod.Toaster),
  { ssr: false },
);

export function LazyToaster() {
  return (
    <SonnerToaster
      position="bottom-right"
      mobileOffset={{ bottom: 84, left: 12, right: 12 }}
    />
  );
}
