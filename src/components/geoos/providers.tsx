"use client";

// GEO OS providers: no authentication layer (anonymous single-operator use);
// just the toast surface. This avoids the next-auth session fetch that the
// Caught on Camera shell performs and which fails without NEXTAUTH_SECRET.
import { Toaster } from "@/components/ui/toaster";

export function GeoOsProviders({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <Toaster />
    </>
  );
}
