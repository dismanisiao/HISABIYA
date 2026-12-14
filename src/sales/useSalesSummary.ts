import { useEffect, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { money } from "../ledger/format";

// Load both home cards together whenever the user returns to the workspace.
export function useSalesSummary(home: boolean) {
  const [values, setValues] = useState<[string, string]>();
  useEffect(() => {
    if (!home || !isTauri()) return;
    let active = true;
    invoke<[string, string]>("sales_summary")
      .then(([sales, due]) => {
        if (active) setValues(["NPR " + money(sales), "NPR " + money(due)]);
      })
      .catch(() => {
        if (active) setValues(["Unavailable", "Unavailable"]);
      });
    return () => {
      active = false;
    };
  }, [home]);
  return values;
}
