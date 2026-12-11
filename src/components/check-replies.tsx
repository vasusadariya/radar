"use client";

import { RefreshCw } from "lucide-react";
import { checkRepliesNow } from "@/app/outreach-actions";
import { useAction } from "@/lib/use-action";
import { Button } from "./ui";

export function CheckRepliesButton() {
  const [pending, run] = useAction();
  return (
    <Button
      pending={pending}
      icon={<RefreshCw className="h-4 w-4" />}
      onClick={() =>
        run(async () => {
          const r = await checkRepliesNow();
          return { message: r.message } as { error?: string };
        }, { success: (r) => (r as unknown as { message?: string })?.message ?? "Checked", loading: "Checking Gmail for replies…" })
      }
    >
      {pending ? "Checking…" : "Check replies"}
    </Button>
  );
}
