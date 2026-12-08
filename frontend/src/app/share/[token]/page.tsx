import { Suspense } from "react";
import { SharedPack } from "@/components/shared-pack";
import { Splash } from "@/components/splash";

export const metadata = { title: "Evidence pack", robots: { index: false } };

// The token is only known at request time, so the reader streams in behind Suspense.
export default function SharedPackPage() {
  return (
    <Suspense fallback={<Splash cover />}>
      <SharedPack />
    </Suspense>
  );
}
