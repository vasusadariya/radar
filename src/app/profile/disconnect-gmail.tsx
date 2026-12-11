"use client";

import { disconnectGmailAction } from "@/app/outreach-actions";
import { useAction } from "@/lib/use-action";
import { Button } from "@/components/ui";

export function DisconnectGmail() {
  const [pending, run] = useAction();
  return (
    <Button size="sm" variant="quiet" className="ml-auto h-8" pending={pending} onClick={() => run(() => disconnectGmailAction(), { success: "Gmail disconnected" })}>
      Disconnect
    </Button>
  );
}
