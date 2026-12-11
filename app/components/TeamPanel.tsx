"use client";

import type { User } from "firebase/auth";
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from "firebase/firestore";
import { useEffect, useState } from "react";
import { db } from "../lib/firebase";
import type { AppUserProfile } from "../lib/company-chat";

type Invite = {
  code: string;
  createdBy: string;
  expiresAt?: Timestamp;
  usedBy?: string | null;
};

const INVITE_DAYS = 7;

const newInviteCode = () => {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
};

const inviteUrl = (companyId: string, code: string) =>
  `${window.location.origin}/team-invite/${encodeURIComponent(companyId)}/${code}`;

// Admins of a company, and one-time links to add more.
export default function TeamPanel({ user, companyId }: { user: User; companyId: string }) {
  const [admins, setAdmins] = useState<(AppUserProfile & { id: string })[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [isCreating, setIsCreating] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const adminsQuery = query(collection(db, "users"), where("role", "==", "admin"), where("companyId", "==", companyId));
    const unsubscribeAdmins = onSnapshot(adminsQuery, (snapshot) => {
      setAdmins(snapshot.docs.map((snap) => ({ id: snap.id, ...(snap.data() as AppUserProfile) })));
    }, (err) => console.warn("Team listener error:", err));

    const unsubscribeInvites = onSnapshot(collection(db, "companies", companyId, "adminInvites"), (snapshot) => {
      // Only unused, unexpired links are worth showing.
      const now = Date.now();
      setInvites(
        snapshot.docs
          .map((snap) => ({ code: snap.id, ...(snap.data() as Omit<Invite, "code">) }))
          .filter((invite) => !invite.usedBy && (invite.expiresAt?.toMillis() ?? 0) > now)
          .sort((a, b) => (b.expiresAt?.toMillis() ?? 0) - (a.expiresAt?.toMillis() ?? 0))
      );
    }, (err) => console.warn("Invite listener error:", err));

    return () => {
      unsubscribeAdmins();
      unsubscribeInvites();
    };
  }, [companyId]);

  const openInvites = invites;

  const copy = async (code: string) => {
    try {
      await navigator.clipboard.writeText(inviteUrl(companyId, code));
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(null), 2000);
    } catch {
      setError("Couldn't copy. Select the link and copy it by hand.");
    }
  };

  const createInvite = async () => {
    setError("");
    setIsCreating(true);
    const code = newInviteCode();
    try {
      await setDoc(doc(db, "companies", companyId, "adminInvites", code), {
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        expiresAt: Timestamp.fromMillis(Date.now() + INVITE_DAYS * 24 * 60 * 60 * 1000),
        usedBy: null,
      });
      await copy(code);
    } catch (err) {
      console.error("Invite create failed:", err);
      const code = (err as { code?: string })?.code;
      setError(
        code === "permission-denied"
          ? "Blocked by the security rules. The Firestore rules that allow admin invites need to be published."
          : "Couldn't create the invite. Try again."
      );
    } finally {
      setIsCreating(false);
    }
  };

  const revoke = async (code: string) => {
    setError("");
    try {
      await deleteDoc(doc(db, "companies", companyId, "adminInvites", code));
    } catch (err) {
      console.error("Invite revoke failed:", err);
      setError("Couldn't revoke the invite. Try again.");
    }
  };

  return (
    <div className="px-6 py-5 space-y-5">
      <section>
        <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">Admins</h3>
        <ul className="mt-2 divide-y divide-gray-100 dark:divide-slate-800">
          {admins.map((admin) => (
            <li key={admin.id} className="py-2 flex items-center gap-3">
              <span className="w-8 h-8 shrink-0 rounded-full bg-gradient-to-tr from-indigo-500 to-blue-500 flex items-center justify-center text-white text-xs font-bold">
                {(admin.displayName || admin.email || "?")[0]?.toUpperCase()}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-gray-800 dark:text-gray-100 truncate">
                  {admin.displayName || admin.email}
                  {admin.id === user.uid && <span className="ml-1 text-xs font-normal text-gray-400">(you)</span>}
                </span>
                {admin.displayName && <span className="block text-xs text-gray-500 dark:text-gray-400 truncate">{admin.email}</span>}
              </span>
              <span className={`w-2 h-2 rounded-full ${admin.online ? "bg-emerald-500" : "bg-gray-400"}`} title={admin.online ? "Online" : "Offline"} />
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">Add an admin</h3>
        <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
          Create a one-time link and send it to your teammate. They sign up or sign in with it and become an admin of this company.
          The link works once and expires in {INVITE_DAYS} days. That account then becomes an admin account only, so they should use a different account to chat with other companies as a customer.
        </p>
        <button
          type="button"
          onClick={() => void createInvite()}
          disabled={isCreating}
          className="mt-3 px-4 py-2 bg-indigo-600 text-white rounded-xl text-sm font-semibold hover:bg-indigo-700 transition disabled:opacity-50"
        >
          {isCreating ? "Creating..." : "Create invite link"}
        </button>

        {openInvites.length > 0 && (
          <ul className="mt-3 space-y-2">
            {openInvites.map((invite) => (
              <li key={invite.code} className="p-3 rounded-xl bg-gray-50 dark:bg-slate-800/60 border border-gray-100 dark:border-slate-700">
                <p className="text-xs font-mono text-gray-600 dark:text-gray-300 break-all">{inviteUrl(companyId, invite.code)}</p>
                <div className="mt-2 flex items-center gap-3 text-xs">
                  <span className="text-gray-400 flex-1">
                    Expires {invite.expiresAt?.toDate().toLocaleDateString([], { month: "short", day: "numeric" })}
                  </span>
                  <button type="button" onClick={() => void copy(invite.code)} className="font-semibold text-indigo-600 dark:text-indigo-400 hover:underline">
                    {copiedCode === invite.code ? "Copied" : "Copy"}
                  </button>
                  <button type="button" onClick={() => void revoke(invite.code)} className="font-semibold text-red-600 dark:text-red-400 hover:underline">
                    Revoke
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {error && <p role="alert" className="text-xs text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}
