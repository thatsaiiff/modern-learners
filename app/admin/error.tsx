"use client";

import { ErrorState } from "@/components/ui/error-state";

export default function AdminError({ reset }: { reset: () => void }) {
  return (
    <ErrorState
      title="Could not load the admin workspace"
      description="Reload to retrieve the latest records."
      onRetry={reset}
    />
  );
}
