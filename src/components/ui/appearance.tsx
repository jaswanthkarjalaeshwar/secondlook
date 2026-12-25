"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useState } from "react";
import type { Appearance } from "@/server/appearance";

const OPTIONS: [Appearance, string, typeof Sun][] = [
  ["auto", "Automatic", Monitor],
  ["light", "Light", Sun],
  ["dark", "Dark", Moon],
];

/** Applies at once and is remembered by this browser, so the server can paint the right one first. */
function apply(v: Appearance) {
  document.cookie = `sl_appearance=${v}; path=/; max-age=31536000; samesite=lax`;
  if (v === "auto") delete document.documentElement.dataset.appearance;
  else document.documentElement.dataset.appearance = v;
}

export function AppearancePicker({ initial, compact }: { initial: Appearance; compact?: boolean }) {
  const [value, setValue] = useState(initial);
  return (
    <div role="radiogroup" aria-label="Appearance" className={compact ? "segmented w-full" : "segmented"}>
      {OPTIONS.map(([v, label, Icon]) => (
        <label key={v} className={compact ? "segment flex-1 !px-2" : "segment"} title={label}>
          <input
            type="radio"
            name={compact ? "appearance-menu" : "appearance"}
            className="sr-only"
            checked={value === v}
            onChange={() => {
              setValue(v);
              apply(v);
            }}
          />
          <Icon size={14} aria-hidden="true" />
          {label}
        </label>
      ))}
    </div>
  );
}
