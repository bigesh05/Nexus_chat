"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect } from "react";

// Invite link: /join/<companyId>. The dashboard sends the join request,
// after sign-in or sign-up if needed.
export default function JoinCompanyPage() {
  const params = useParams<{ companyId: string }>();
  const router = useRouter();

  useEffect(() => {
    const companyId = (params.companyId ?? "").trim().toLowerCase();
    router.replace(companyId ? `/dashboard?join=${encodeURIComponent(companyId)}` : "/dashboard");
  }, [params.companyId, router]);

  return (
    <div className="h-dvh flex flex-col items-center justify-center gap-4 bg-gray-50 dark:bg-[#020617]">
      <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-indigo-500" />
      <p className="text-sm text-gray-500 dark:text-gray-400">Opening your invite...</p>
    </div>
  );
}
