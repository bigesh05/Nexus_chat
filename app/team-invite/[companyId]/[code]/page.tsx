"use client";

import type { User } from "firebase/auth";
import { onAuthStateChanged } from "firebase/auth";
import { Timestamp, doc, getDoc, serverTimestamp, writeBatch } from "firebase/firestore";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { db, getFirebaseAuth } from "../../../lib/firebase";
import type { AppUserProfile, CompanyRecord } from "../../../lib/company-chat";

type State =
  | { kind: "loading" }
  | { kind: "invalid"; reason: string }
  | { kind: "ready"; user: User; profile: AppUserProfile; companyName: string }
  | { kind: "accepting" }
  | { kind: "error"; message: string };

// Admin invite link: /team-invite/<companyId>/<code>. A signed-in customer accepts it
// and their account becomes an admin of that company.
export default function TeamInvitePage() {
  const params = useParams<{ companyId: string; code: string }>();
  const router = useRouter();
  const companyId = decodeURIComponent(params.companyId ?? "");
  const code = params.code ?? "";
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    const auth = getFirebaseAuth();
    if (!auth) return;

    return onAuthStateChanged(auth, async (user) => {
      if (!user) {
        router.replace(`/signup?next=${encodeURIComponent(window.location.pathname)}`);
        return;
      }

      try {
        const [profileSnap, inviteSnap, companySnap] = await Promise.all([
          getDoc(doc(db, "users", user.uid)),
          getDoc(doc(db, "companies", companyId, "adminInvites", code)),
          getDoc(doc(db, "companies", companyId)),
        ]);
        const profile = (profileSnap.data() ?? {}) as AppUserProfile;
        const invite = inviteSnap.data() as { usedBy?: string | null; expiresAt?: Timestamp } | undefined;
        const companyName = (companySnap.data() as CompanyRecord | undefined)?.name ?? companyId;

        if (profile.role === "admin" && profile.companyId === companyId) {
          router.replace("/admin/dashboard");
          return;
        }
        if (!inviteSnap.exists() || !invite) {
          setState({ kind: "invalid", reason: "This invite link doesn't exist or was revoked. Ask for a new one." });
        } else if (invite.usedBy) {
          setState({ kind: "invalid", reason: "This invite link has already been used. Ask for a new one." });
        } else if ((invite.expiresAt?.toMillis() ?? 0) < Date.now()) {
          setState({ kind: "invalid", reason: "This invite link has expired. Ask for a new one." });
        } else if (profile.role === "admin") {
          setState({ kind: "invalid", reason: "This account is already an admin of another company. Sign in with a different account to accept." });
        } else {
          setState({ kind: "ready", user, profile, companyName });
        }
      } catch (error) {
        console.error("Invite check failed:", error);
        setState({ kind: "error", message: "Couldn't open this invite. Check your connection and try again." });
      }
    });
  }, [code, companyId, router]);

  const accept = async () => {
    if (state.kind !== "ready") return;
    const { user, companyName } = state;
    setState({ kind: "accepting" });
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, "users", user.uid), {
        role: "admin",
        companyId,
        companyName,
        adminInviteCode: code,
      });
      batch.update(doc(db, "companies", companyId, "adminInvites", code), {
        usedBy: user.uid,
        usedAt: serverTimestamp(),
      });
      await batch.commit();
      router.replace("/admin/dashboard");
    } catch (error) {
      console.error("Accepting invite failed:", error);
      const code = (error as { code?: string })?.code;
      setState({
        kind: "error",
        message: code === "permission-denied"
          ? "This invite can't be accepted. It may have just been used or revoked, or the latest security rules aren't published yet."
          : "Couldn't accept the invite. Try again.",
      });
    }
  };

  return (
    <div className="min-h-dvh flex items-center justify-center bg-gray-50 dark:bg-[#020617] p-6">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-2xl shadow-xl p-6 text-center">
        {(state.kind === "loading" || state.kind === "accepting") && (
          <div className="py-8 flex flex-col items-center gap-4">
            <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-indigo-500" />
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {state.kind === "accepting" ? "Setting up your admin account..." : "Checking your invite..."}
            </p>
          </div>
        )}

        {state.kind === "ready" && (
          <>
            <h1 className="text-xl font-bold text-gray-900 dark:text-white">Join {state.companyName} as an admin</h1>
            <p className="mt-3 text-sm text-gray-500 dark:text-gray-400">
              You&apos;ll answer {state.companyName}&apos;s customer chats from the admin dashboard.
            </p>
            <p className="mt-3 text-sm text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-900/20 rounded-xl p-3">
              Your account <strong>{state.user.email}</strong> will become an admin account. You won&apos;t be able to use it as a customer anymore. To keep chatting with companies as a customer, sign in with a different account first.
            </p>
            <div className="mt-6 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => void accept()}
                className="w-full px-4 py-2.5 bg-indigo-600 text-white rounded-xl text-sm font-semibold hover:bg-indigo-700"
              >
                Accept and become an admin
              </button>
              <Link href="/dashboard" className="text-sm text-gray-500 dark:text-gray-400 hover:underline py-2">
                Not now
              </Link>
            </div>
          </>
        )}

        {(state.kind === "invalid" || state.kind === "error") && (
          <>
            <h1 className="text-xl font-bold text-gray-900 dark:text-white">Invite unavailable</h1>
            <p className="mt-3 text-sm text-gray-500 dark:text-gray-400">
              {state.kind === "invalid" ? state.reason : state.message}
            </p>
            <Link href="/" className="mt-6 inline-block text-sm font-semibold text-indigo-600 dark:text-indigo-400 hover:underline">
              Go to Nexus Chat
            </Link>
          </>
        )}
      </div>
    </div>
  );
}
