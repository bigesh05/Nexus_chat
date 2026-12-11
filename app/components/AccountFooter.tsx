"use client";

type Props = {
  name?: string | null;
  email?: string | null;
  subtitle?: string;
  onOpenProfile: () => void;
  onSignOut: () => void;
};

// Sidebar footer: who is signed in, a button to open their account, and sign out.
export default function AccountFooter({ name, email, subtitle, onOpenProfile, onSignOut }: Props) {
  const label = name || email || "Account";
  const initial = label[0]?.toUpperCase() ?? "?";

  return (
    <div className="p-3 border-t border-gray-100 dark:border-slate-800 flex items-center gap-2">
      <button
        type="button"
        onClick={onOpenProfile}
        className="flex-1 min-w-0 flex items-center gap-3 p-2 rounded-xl text-left hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors"
        title="Account and profile"
      >
        <span className="w-9 h-9 shrink-0 rounded-full bg-gradient-to-tr from-indigo-500 to-blue-500 flex items-center justify-center text-white text-sm font-bold">
          {initial}
        </span>
        <span className="min-w-0">
          <span className="block text-sm font-semibold text-gray-800 dark:text-gray-100 truncate">{label}</span>
          <span className="block text-xs text-gray-500 dark:text-gray-400 truncate">
            {subtitle ?? (name && email ? email : "View and edit your profile")}
          </span>
        </span>
      </button>
      <button
        type="button"
        onClick={onSignOut}
        className="p-2.5 text-gray-400 hover:text-red-500 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-colors"
        title="Sign out"
        aria-label="Sign out"
      >
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" /></svg>
      </button>
    </div>
  );
}
