"use client";

import { RouteState } from "./route-state";

export default function PageError({ retry, reset }: {
  error: Error & { digest?: string };
  retry?: () => void;
  reset: () => void;
}) {
  return <RouteState state="error" title="We couldn’t load this page" retry={retry ?? reset} />;
}
