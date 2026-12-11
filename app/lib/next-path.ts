// The page to return to after sign-in, from ?next=..., limited to this site's own paths.
export const getNextPath = (fallback = "/dashboard") => {
  if (typeof window === "undefined") return fallback;
  const next = new URLSearchParams(window.location.search).get("next");
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
};
