"use client";

import { useState } from "react";
import { intentFilters, type HousingIntent } from "@evolvaer/contracts";
import { useExperience } from "../account/role";
import { previewService } from "./model";
import { IntentLink } from "./entry";

export function IntentFilters({ account, apply }: {
  account: string; apply: (filters: ReturnType<typeof intentFilters>) => void;
}) {
  const role = useExperience();
  const [list, set] = useState<HousingIntent[]>();
  const [message, status] = useState("");
  if (role !== "renter") return null;
  return <details onToggle={async event => {
    if (!event.currentTarget.open) return;
    try {
      const items = (await previewService(account, [], sessionStorage).list()).filter(i => i.state === "active");
      set(items);
      status(items.length ? "Fill location, minimum bedrooms and weekly rent. Review before searching." : "No active individual intentions.");
    } catch { set([]); status("Intentions unavailable."); }
  }}>
    <summary>Use a housing intention · Preview</summary>
    <p role="status">{message}</p>
    {list?.map(row => <button key={row.id} className="cw-pill blue" onClick={() => {
      try { apply(intentFilters(row)); status("Filters filled. Select Search to apply."); }
      catch { status("Check this intention’s rent and location before using it."); }
    }}>{row.name}</button>)} <IntentLink label="Manage intentions"/>
  </details>;
}
