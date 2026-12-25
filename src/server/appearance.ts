import { cookies } from "next/headers";

export const APPEARANCES = ["auto", "light", "dark"] as const;
export type Appearance = (typeof APPEARANCES)[number];
export const APPEARANCE_COOKIE = "sl_appearance";

/** The appearance this browser chose. Read on the server so the first paint is already right. */
export async function appearance(): Promise<Appearance> {
  const v = (await cookies()).get(APPEARANCE_COOKIE)?.value;
  return (APPEARANCES as readonly string[]).includes(v ?? "") ? (v as Appearance) : "auto";
}
