import type { Metadata } from "next";
import Link from "next/link";
import { Mark } from "@/components/ui/basics";
import { PASSWORD_MIN, readLink } from "@/server/auth/accounts";
import { JoinForm } from "./join-form";

// The address holds a one-time token, so it must not travel in a referrer or be indexed.
export const metadata: Metadata = { title: "Choose a password", referrer: "no-referrer", robots: { index: false, follow: false } };

export default async function JoinPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const link = await readLink(token);
  return (
    <main className="mx-auto grid min-h-dvh max-w-[420px] content-center px-5 py-12">
      <Link href="/" className="inline-flex items-center gap-2.5">
        <Mark size={20} />
        <span className="text-[18px] font-semibold tracking-[-0.02em]">SecondLook</span>
      </Link>
      {link ? (
        <>
          <h1 className="title-1 mt-10 !text-[36px]">{link.purpose === "invite" ? `Welcome, ${link.name.split(" ")[0]}` : "Choose a new password"}</h1>
          <p className="mt-2 text-[17px] text-ink-2">
            {link.purpose === "invite"
              ? `${link.org} invited you to SecondLook. Choose a password to finish setting up your account.`
              : "Your old password stops working when you save this one."}
          </p>
          <JoinForm token={token} email={link.email} min={PASSWORD_MIN} />
        </>
      ) : (
        <>
          <h1 className="title-1 mt-10 !text-[36px]">This link no longer works</h1>
          <p className="mt-2 text-[17px] text-ink-2">Sign-in links work once and expire. Ask your administrator for a new one.</p>
          <Link href="/login" className="btn btn-primary btn-lg mt-8 self-start justify-self-start">
            Go to sign in
          </Link>
        </>
      )}
    </main>
  );
}
