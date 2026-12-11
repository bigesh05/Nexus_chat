"use client";

import type { User } from "firebase/auth";
import { sendPasswordResetEmail } from "firebase/auth";
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from "firebase/firestore";
import { useEffect, useState } from "react";
import { db, getFirebaseAuth } from "../lib/firebase";
import { type AppUserProfile, type CompanyRecord, getCompanyRef } from "../lib/company-chat";
import SettingsPanel from "./SettingsPanel";
import TeamPanel from "./TeamPanel";

type Tab = "personal" | "company" | "team" | "settings";

type Props = {
  user: User;
  role: "user" | "admin";
  // Admins only: the company they manage.
  companyId?: string;
  onClose: () => void;
};

const tabLabels: Record<Tab, string> = { personal: "My details", company: "Company", team: "Team", settings: "Settings" };

const MAX = { displayName: 60, phone: 30, about: 300, name: 80, description: 500, website: 200, supportEmail: 120 };

const inputClass =
  "w-full px-3 py-2 bg-gray-100 dark:bg-slate-800 border border-transparent focus:border-indigo-500 rounded-xl text-base md:text-sm focus:outline-none transition-colors text-gray-900 dark:text-gray-100 placeholder-gray-500 disabled:opacity-60";

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="block text-xs font-semibold text-gray-600 dark:text-gray-300">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-gray-400 dark:text-gray-500">{hint}</span>}
    </label>
  );
}

const isValidWebsite = (value: string) => {
  if (!value) return true;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
};

const isValidEmail = (value: string) => !value || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

export default function ProfileDialog({ user, role, companyId, onClose }: Props) {
  const isAdmin = role === "admin" && !!companyId;
  const [tab, setTab] = useState<Tab>("personal");

  // Personal details
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [phone, setPhone] = useState("");
  const [about, setAbout] = useState("");
  const [profileStatus, setProfileStatus] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [resetStatus, setResetStatus] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  // Company details
  const [companyLoaded, setCompanyLoaded] = useState(false);
  const [companyName, setCompanyName] = useState("");
  const [description, setDescription] = useState("");
  const [website, setWebsite] = useState("");
  const [supportEmail, setSupportEmail] = useState("");
  const [companyPhone, setCompanyPhone] = useState("");
  const [companyStatus, setCompanyStatus] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [isSavingCompany, setIsSavingCompany] = useState(false);

  // Load once; live updates (online status) must not wipe what the person is typing.
  useEffect(() => {
    let cancelled = false;
    getDoc(doc(db, "users", user.uid))
      .then((snap) => {
        if (cancelled) return;
        const data = (snap.data() ?? {}) as AppUserProfile;
        setDisplayName(data.displayName ?? "");
        setPhone(data.phone ?? "");
        setAbout(data.about ?? "");
      })
      .catch((error) => console.warn("Profile load failed:", error))
      .finally(() => !cancelled && setProfileLoaded(true));
    return () => {
      cancelled = true;
    };
  }, [user.uid]);

  useEffect(() => {
    if (!isAdmin || !companyId) return;
    let cancelled = false;
    getDoc(getCompanyRef(db, companyId))
      .then((snap) => {
        if (cancelled) return;
        const data = (snap.data() ?? {}) as Partial<CompanyRecord>;
        setCompanyName(data.name ?? "");
        setDescription(data.description ?? "");
        setWebsite(data.website ?? "");
        setSupportEmail(data.supportEmail ?? "");
        setCompanyPhone(data.phone ?? "");
      })
      .catch((error) => console.warn("Company load failed:", error))
      .finally(() => !cancelled && setCompanyLoaded(true));
    return () => {
      cancelled = true;
    };
  }, [companyId, isAdmin]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const saveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    setProfileStatus(null);

    const next = {
      displayName: displayName.trim(),
      phone: phone.trim(),
      about: about.trim(),
    };

    setIsSavingProfile(true);
    try {
      // Only personal fields: the rules forbid changing role or companyId here.
      await setDoc(doc(db, "users", user.uid), { ...next, updatedAt: serverTimestamp() }, { merge: true });
      setProfileStatus({ kind: "ok", text: "Your details are saved." });
    } catch (error) {
      console.error("Profile save failed:", error);
      setProfileStatus({ kind: "error", text: "Couldn't save your details. Try again." });
    } finally {
      setIsSavingProfile(false);
    }
  };

  const sendReset = async () => {
    const auth = getFirebaseAuth();
    if (!auth || !user.email) return;
    setResetStatus(null);
    try {
      await sendPasswordResetEmail(auth, user.email);
      setResetStatus({ kind: "ok", text: `We sent a password reset link to ${user.email}.` });
    } catch (error) {
      console.error("Password reset failed:", error);
      setResetStatus({ kind: "error", text: "Couldn't send the reset email. Try again later." });
    }
  };

  const saveCompany = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!companyId) return;
    setCompanyStatus(null);

    const next = {
      name: companyName.trim(),
      description: description.trim(),
      website: website.trim(),
      supportEmail: supportEmail.trim(),
      phone: companyPhone.trim(),
    };

    if (!next.name) {
      setCompanyStatus({ kind: "error", text: "Company name can't be empty." });
      return;
    }
    if (!isValidWebsite(next.website)) {
      setCompanyStatus({ kind: "error", text: "Website must start with https:// (or http://)." });
      return;
    }
    if (!isValidEmail(next.supportEmail)) {
      setCompanyStatus({ kind: "error", text: "Support email doesn't look like an email address." });
      return;
    }

    setIsSavingCompany(true);
    try {
      await updateDoc(getCompanyRef(db, companyId), {
        ...next,
        updatedAt: serverTimestamp(),
        updatedBy: user.uid,
      });
      // Keep the admin's own copy of the company name in step.
      await setDoc(doc(db, "users", user.uid), { companyName: next.name }, { merge: true })
        .catch((error) => console.warn("Admin companyName sync failed:", error));
      setCompanyStatus({ kind: "ok", text: "Company details are saved." });
    } catch (error) {
      console.error("Company save failed:", error);
      const code = (error as { code?: string })?.code;
      setCompanyStatus({
        kind: "error",
        text: code === "permission-denied"
          ? "Saving was blocked by the security rules. The Firestore rules that allow company edits need to be published."
          : "Couldn't save company details. Try again.",
      });
    } finally {
      setIsSavingCompany(false);
    }
  };

  const statusLine = (status: { kind: "ok" | "error"; text: string } | null) =>
    status && (
      <p
        role={status.kind === "error" ? "alert" : "status"}
        className={`text-xs ${status.kind === "ok" ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"}`}
      >
        {status.text}
      </p>
    );

  const initial = (displayName || user.email || "?")[0]?.toUpperCase();

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="profile-dialog-title"
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-2xl shadow-2xl"
      >
        <div className="flex items-center justify-between px-6 pt-5 pb-4 border-b border-gray-100 dark:border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 shrink-0 rounded-full bg-gradient-to-tr from-indigo-500 to-blue-500 flex items-center justify-center text-white font-bold">
              {initial}
            </div>
            <div className="min-w-0">
              <h2 id="profile-dialog-title" className="text-lg font-bold text-gray-900 dark:text-white">
                Account
              </h2>
              <p className="text-xs text-gray-500 dark:text-gray-400 truncate">{user.email}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-slate-800 rounded-lg"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>

        <div className="flex gap-1 px-6 pt-4 overflow-x-auto" role="tablist">
            {(isAdmin ? (["personal", "company", "team", "settings"] as const) : (["personal", "settings"] as const)).map((value) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={tab === value}
                onClick={() => setTab(value)}
                className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                  tab === value
                    ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-300"
                    : "text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-slate-800"
                }`}
              >
                {tabLabels[value]}
              </button>
            ))}
        </div>

        {tab === "personal" ? (
          <form onSubmit={saveProfile} className="px-6 py-5 space-y-4">
            <Field label="Email">
              <input value={user.email ?? ""} disabled className={inputClass} />
            </Field>
            <Field
              label="Display name"
              hint={isAdmin ? "Customers see this name on your replies." : "Support teams see this name instead of your email."}
            >
              <input
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                maxLength={MAX.displayName}
                placeholder="Your name"
                disabled={!profileLoaded}
                className={inputClass}
              />
            </Field>
            <Field label="Phone" hint={isAdmin ? "Visible to your company's customers." : "Only you and support at companies you joined can see this."}>
              <input
                type="tel"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                maxLength={MAX.phone}
                placeholder="Optional"
                disabled={!profileLoaded}
                className={inputClass}
              />
            </Field>
            <Field label="About">
              <textarea
                value={about}
                onChange={(event) => setAbout(event.target.value)}
                maxLength={MAX.about}
                rows={3}
                placeholder="Optional"
                disabled={!profileLoaded}
                className={`${inputClass} resize-none`}
              />
            </Field>

            {statusLine(profileStatus)}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <button
                type="button"
                onClick={() => void sendReset()}
                className="text-sm font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                Change password
              </button>
              <button
                type="submit"
                disabled={isSavingProfile || !profileLoaded}
                className="px-4 py-2 bg-indigo-600 text-white rounded-xl text-sm font-semibold hover:bg-indigo-700 transition disabled:opacity-50"
              >
                {isSavingProfile ? "Saving..." : "Save details"}
              </button>
            </div>
            {statusLine(resetStatus)}
          </form>
        ) : tab === "team" && companyId ? (
          <TeamPanel user={user} companyId={companyId} />
        ) : tab === "settings" ? (
          <SettingsPanel userId={user.uid} />
        ) : (
          <form onSubmit={saveCompany} className="px-6 py-5 space-y-4">
            <Field label="Company ID" hint="Customers type this ID to join. It can't be changed.">
              <input value={companyId ?? ""} disabled className={`${inputClass} font-mono`} />
            </Field>
            <Field label="Company name">
              <input
                value={companyName}
                onChange={(event) => setCompanyName(event.target.value)}
                maxLength={MAX.name}
                disabled={!companyLoaded}
                className={inputClass}
              />
            </Field>
            <Field label="Description" hint="Shown to customers in your chat.">
              <textarea
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                maxLength={MAX.description}
                rows={3}
                placeholder="What does your company do? When is support available?"
                disabled={!companyLoaded}
                className={`${inputClass} resize-none`}
              />
            </Field>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Website">
                <input
                  type="url"
                  value={website}
                  onChange={(event) => setWebsite(event.target.value)}
                  maxLength={MAX.website}
                  placeholder="https://"
                  disabled={!companyLoaded}
                  className={inputClass}
                />
              </Field>
              <Field label="Support email">
                <input
                  type="email"
                  value={supportEmail}
                  onChange={(event) => setSupportEmail(event.target.value)}
                  maxLength={MAX.supportEmail}
                  disabled={!companyLoaded}
                  className={inputClass}
                />
              </Field>
            </div>
            <Field label="Support phone">
              <input
                type="tel"
                value={companyPhone}
                onChange={(event) => setCompanyPhone(event.target.value)}
                maxLength={MAX.phone}
                disabled={!companyLoaded}
                className={inputClass}
              />
            </Field>

            {statusLine(companyStatus)}

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                disabled={isSavingCompany || !companyLoaded}
                className="px-4 py-2 bg-indigo-600 text-white rounded-xl text-sm font-semibold hover:bg-indigo-700 transition disabled:opacity-50"
              >
                {isSavingCompany ? "Saving..." : "Save company"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
