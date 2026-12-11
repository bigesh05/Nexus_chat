"use client";

import type { User } from "firebase/auth";
import { useEffect, useRef, useState } from "react";
import { db, getFirebaseAuth } from "../lib/firebase";
import { registerPushToken } from "../lib/push";
import AccountFooter from "../components/AccountFooter";
import ChatComposer from "../components/ChatComposer";
import ChatMessages from "../components/ChatMessages";
import NotificationPrompt from "../components/NotificationPrompt";
import { isSoundEnabled, useUnreadTitle } from "../lib/preferences";
import { formatListTime } from "../lib/format";
import ProfileDialog from "../components/ProfileDialog";
import { useRouter } from "next/navigation";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  increment,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
} from "firebase/firestore";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { getDownloadURL, getStorage, ref, uploadBytes } from "firebase/storage";
import {
  type AppUserProfile,
  type ChatMessageRecord,
  type CompanyRecord,
  type ConversationRecord,
  type MembershipRecord,
  getCompanyRef,
  getConversationRef,
  getMembershipRef,
  getMessagesCollection,
  getTypingRef,
  getChatImagePath,
  MAX_IMAGE_BYTES,
  getUserMembershipRef,
} from "../lib/company-chat";


// Matches Tailwind's md breakpoint: below it the sidebar and the chat share one screen.
const isPhoneWidth = () =>
  typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches;

const statusBadge: Record<Exclude<MembershipRecord["status"], "approved">, { label: string; className: string }> = {
  pending: { label: "Pending approval", className: "bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300" },
  declined: { label: "Declined", className: "bg-gray-100 text-gray-600 dark:bg-slate-800 dark:text-gray-400" },
  removed: { label: "Removed", className: "bg-gray-100 text-gray-600 dark:bg-slate-800 dark:text-gray-400" },
};

export default function UserDashboard() {
  const router = useRouter();
  const auth = getFirebaseAuth();

  const [user, setUser] = useState<User | null>(null);
  const [memberships, setMemberships] = useState<MembershipRecord[]>([]);
  const [selectedCompanyId, setSelectedCompanyId] = useState<string | null>(null);
  const [companySearch, setCompanySearch] = useState("");
  const [companyIdInput, setCompanyIdInput] = useState("");
  const [joinError, setJoinError] = useState("");
  const [joinSuccess, setJoinSuccess] = useState("");
  const [isJoining, setIsJoining] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [selectedMembershipFallback, setSelectedMembershipFallback] = useState<MembershipRecord | null>(null);

  const [messages, setMessages] = useState<ChatMessageRecord[]>([]);
  const [newMessage, setNewMessage] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [activeCompanyAdmins, setActiveCompanyAdmins] = useState<AppUserProfile[]>([]);
  const [conversationMap, setConversationMap] = useState<Record<string, ConversationRecord>>({});
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [myProfile, setMyProfile] = useState<AppUserProfile | null>(null);
  // Live company details (name, description, ...) for every company the customer has joined.
  const [companyDetails, setCompanyDetails] = useState<Record<string, CompanyRecord>>({});
  // The company whose "leave?" confirmation is open, if any.
  const [confirmLeaveFor, setConfirmLeaveFor] = useState<string | null>(null);
  const [actionError, setActionError] = useState("");

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const isTypingRef = useRef(false);
  const isSendingRef = useRef(false);
  const lastUnreadTotalRef = useRef<number | null>(null);
  const hasInteractedRef = useRef(false);

  const effectiveMemberships = [
    ...memberships,
    ...(
      selectedMembershipFallback &&
      !memberships.some((membership) => membership.companyId === selectedMembershipFallback.companyId)
        ? [selectedMembershipFallback]
        : []
    ),
  ]
    .map((membership) => ({
      ...membership,
      companyName: companyDetails[membership.companyId]?.name || membership.companyName,
    }))
    // Most recent chat first; companies without messages follow, by name.
    .sort((a, b) => {
      const timeA = conversationMap[a.companyId]?.lastMessageAt?.seconds ?? 0;
      const timeB = conversationMap[b.companyId]?.lastMessageAt?.seconds ?? 0;
      return timeB - timeA || a.companyName.localeCompare(b.companyName);
    });

  const unreadTotal = effectiveMemberships.reduce(
    (total, membership) =>
      total + (membership.status === "approved" ? conversationMap[membership.companyId]?.unreadForUser ?? 0 : 0),
    0
  );
  useUnreadTitle(unreadTotal);

  const activeMembership = effectiveMemberships.find((membership) => membership.companyId === selectedCompanyId) ?? null;

  const activeConversation = selectedCompanyId ? conversationMap[selectedCompanyId] : undefined;
  const activeCompanyName = activeMembership?.companyName ?? activeConversation?.companyName ?? "Company";
  const activeCompanyDetails = selectedCompanyId ? companyDetails[selectedCompanyId] : undefined;
  const myLabel = myProfile?.displayName || user?.email || "Customer";
  const canChat = activeMembership?.status === "approved";
  const hasActiveAdmin = activeCompanyAdmins.some((admin) => admin.online);
  const latestAdminLastSeen = activeCompanyAdmins.reduce<AppUserProfile["lastSeen"] | null>((latest, admin) => {
    if (!admin.lastSeen) return latest;
    if (!latest) return admin.lastSeen;
    return admin.lastSeen.seconds > latest.seconds ? admin.lastSeen : latest;
  }, null);

  useEffect(() => {
    if (!auth) return;

    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (!currentUser) {
        // Keep an invite link (?join=...) through sign-in.
        const next = window.location.pathname + window.location.search;
        router.push(window.location.search ? `/login?next=${encodeURIComponent(next)}` : "/login");
        return;
      }

      const userSnap = await getDoc(doc(db, "users", currentUser.uid));
      if (!userSnap.exists() || userSnap.data().role !== "user") {
        await signOut(auth);
        router.push("/login");
        return;
      }

      setUser(currentUser);
    });

    return () => unsubscribe();
  }, [auth, router]);

  useEffect(() => {
    if (!user) return;

    const userRef = doc(db, "users", user.uid);

    const goOnline = async () => {
      if (!getFirebaseAuth()?.currentUser) return;
      await setDoc(userRef, {
        online: true,
        lastSeen: serverTimestamp(),
        role: "user",
      }, { merge: true });
    };

    const goOffline = async () => {
      if (!getFirebaseAuth()?.currentUser) return;
      await setDoc(userRef, {
        online: false,
        lastSeen: serverTimestamp(),
        role: "user",
      }, { merge: true });
    };

    const handleVisibilityChange = () => {
      void (document.visibilityState === "visible" ? goOnline() : goOffline());
    };

    void goOnline();
    window.addEventListener("beforeunload", goOffline);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      void goOffline();
      window.removeEventListener("beforeunload", goOffline);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [user]);

  useEffect(() => {
    if (!user) return;

    const unsubscribe = onSnapshot(doc(db, "users", user.uid), (docSnap) => {
      setMyProfile(docSnap.exists() ? (docSnap.data() as AppUserProfile) : null);
    }, (error) => console.warn("Own profile listener error:", error));

    return () => unsubscribe();
  }, [user]);

  const companyIdsKey = memberships.map((membership) => membership.companyId).sort().join(",");

  useEffect(() => {
    if (!user || !companyIdsKey) return;

    const unsubscribers = companyIdsKey.split(",").map((companyId) =>
      onSnapshot(getCompanyRef(db, companyId), (docSnap) => {
        setCompanyDetails((prev) => {
          const next = { ...prev };
          if (docSnap.exists()) next[companyId] = docSnap.data() as CompanyRecord;
          else delete next[companyId];
          return next;
        });
      }, (error) => console.warn("Company listener error:", error))
    );

    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
  }, [companyIdsKey, user]);

  useEffect(() => {
    if (!user) return;

    const membershipsQuery = query(
      collection(db, "users", user.uid, "memberships"),
      orderBy("companyName")
    );

    const unsubscribe = onSnapshot(membershipsQuery, (snapshot) => {
      const nextMemberships = snapshot.docs
        .map((docSnap) => docSnap.data() as MembershipRecord)
        .sort((a, b) => a.companyName.localeCompare(b.companyName));

      setMemberships(nextMemberships);

      setSelectedCompanyId((current) => {
        if (current && nextMemberships.some((membership) => membership.companyId === current)) {
          return current;
        }

        return nextMemberships[0]?.companyId ?? null;
      });
    }, (error) => console.warn("Membership listener error:", error));

    return () => unsubscribe();
  }, [user]);

  useEffect(() => {
    if (!user || !selectedCompanyId) return;

    const unsubscribe = onSnapshot(getMembershipRef(db, selectedCompanyId, user.uid), (docSnap) => {
      setSelectedMembershipFallback(docSnap.exists() ? (docSnap.data() as MembershipRecord) : null);
    }, (error) => console.warn("Selected membership listener error:", error));

    return () => unsubscribe();
  }, [selectedCompanyId, user]);

  useEffect(() => {
    if (!user) return;

    const approvedMemberships = memberships.filter((membership) => membership.status === "approved");
    if (approvedMemberships.length === 0) return;

    const unsubscribers = approvedMemberships.map((membership) => {
      const conversationRef = getConversationRef(db, membership.companyId, user.uid);

      return onSnapshot(conversationRef, (docSnap) => {
        setConversationMap((prev) => {
          const next = { ...prev };

          if (!docSnap.exists()) {
            delete next[membership.companyId];
            return next;
          }

          next[membership.companyId] = docSnap.data() as ConversationRecord;
          return next;
        });
      }, (error) => console.warn("Conversation listener error:", error));
    });

    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
  }, [memberships, user]);

  useEffect(() => {
    if (!user || !selectedCompanyId || !canChat) {
      return;
    }

    const messagesQuery = query(getMessagesCollection(db, selectedCompanyId, user.uid), orderBy("createdAt"));

    const unsubscribe = onSnapshot(messagesQuery, (snapshot) => {
      const nextMessages = snapshot.docs.map((docSnap) => ({
        id: docSnap.id,
        ...(docSnap.data() as Omit<ChatMessageRecord, "id">),
      }));

      setMessages(nextMessages);
    }, (error) => console.warn("Message listener error:", error));

    return () => unsubscribe();
  }, [canChat, selectedCompanyId, user]);

  useEffect(() => {
    if (!user || !selectedCompanyId || !canChat) return;

    const typingRef = getTypingRef(db, selectedCompanyId, user.uid, "admin");

    const unsubscribe = onSnapshot(typingRef, (docSnap) => {
      setIsTyping(Boolean(docSnap.data()?.isTyping));
    }, (error) => console.warn("Typing listener error:", error));

    return () => unsubscribe();
  }, [canChat, selectedCompanyId, user]);

  useEffect(() => {
    if (!selectedCompanyId) return;

    const adminsQuery = query(
      collection(db, "users"),
      where("role", "==", "admin"),
      where("companyId", "==", selectedCompanyId)
    );

    const unsubscribe = onSnapshot(adminsQuery, (snapshot) => {
      const admins = snapshot.docs.map((docSnap) => docSnap.data() as AppUserProfile);
      setActiveCompanyAdmins(admins);
    }, (error) => console.warn("Admin presence listener error:", error));

    return () => unsubscribe();
  }, [selectedCompanyId]);

  // A sound whenever any company sends something new (not on first load).
  useEffect(() => {
    const previous = lastUnreadTotalRef.current;
    lastUnreadTotalRef.current = unreadTotal;
    if (previous === null || unreadTotal <= previous) return;
    if (hasInteractedRef.current && isSoundEnabled()) {
      audioRef.current?.play().catch(() => {});
    }
  }, [unreadTotal]);


  useEffect(() => {
    const markInteracted = () => {
      hasInteractedRef.current = true;
      document.removeEventListener("pointerdown", markInteracted);
      document.removeEventListener("keydown", markInteracted);
    };

    document.addEventListener("pointerdown", markInteracted);
    document.addEventListener("keydown", markInteracted);

    return () => {
      document.removeEventListener("pointerdown", markInteracted);
      document.removeEventListener("keydown", markInteracted);
    };
  }, []);

  useEffect(() => {
    if (!user || !selectedCompanyId || !canChat || messages.length === 0) return;

    const unseenAdminMessages = messages.filter((message) => message.senderRole === "admin" && !message.seen);
    if (unseenAdminMessages.length === 0 && !activeConversation?.unreadForUser) return;

    if (activeConversation?.unreadForUser) {
      void setDoc(getConversationRef(db, selectedCompanyId, user.uid), {
        unreadForUser: 0,
      }, { merge: true });
    }

    if (unseenAdminMessages.length > 0) {
      void Promise.all(
        unseenAdminMessages.map((message) =>
          setDoc(
            doc(getMessagesCollection(db, selectedCompanyId, user.uid), message.id),
            { seen: true },
            { merge: true }
          )
        )
      );
    }
  }, [activeConversation?.unreadForUser, canChat, messages, selectedCompanyId, user]);

  const filteredMemberships = effectiveMemberships.filter((membership) =>
    membership.companyName.toLowerCase().includes(companySearch.toLowerCase()) ||
    membership.companyId.toLowerCase().includes(companySearch.toLowerCase())
  );

  const handleLogout = async () => {
    if (!auth || !user) return;

    try {
      await setDoc(doc(db, "users", user.uid), {
        online: false,
        lastSeen: serverTimestamp(),
      }, { merge: true });

      await signOut(auth);
      router.push("/login");
    } catch (error) {
      console.error("Logout failed:", error);
    }
  };

  const handleFileUpload = (files: FileList | File[] | null) => {
    if (!files?.length) return;

    const file = files[0];
    if (!file.type.startsWith("image/")) {
      setSendError("Only image attachments are allowed.");
      return;
    }

    if (file.size >= MAX_IMAGE_BYTES) {
      setSendError("Images must be smaller than 5 MB.");
      return;
    }

    setImageFile(file);
    setSendError("");
  };

  const handleJoinCompany = async (event: React.FormEvent) => {
    event.preventDefault();
    await requestToJoin(companyIdInput);
  };

  const requestToJoin = async (rawCompanyId: string) => {
    if (!user) return;

    const companyId = rawCompanyId.trim().toLowerCase();
    if (!companyId) {
      setJoinError("Enter a company ID to continue.");
      setJoinSuccess("");
      return;
    }

    setIsJoining(true);
    setJoinError("");
    setJoinSuccess("");

    try {
      const companySnap = await getDoc(getCompanyRef(db, companyId));
      if (!companySnap.exists()) {
        setJoinError("Company ID not found. Double-check the ID and try again.");
        return;
      }

      const company = companySnap.data() as CompanyRecord;
      const membershipRef = getMembershipRef(db, companyId, user.uid);
      const membershipSnap = await getDoc(membershipRef);
      const existingStatus = membershipSnap.data()?.status as MembershipRecord["status"] | undefined;

      if (existingStatus === "approved") {
        setSelectedCompanyId(companyId);
        setCompanyIdInput("");
        setJoinSuccess(`You are already connected to ${company.name}.`);
        return;
      }

      if (existingStatus === "pending") {
        setSelectedCompanyId(companyId);
        setCompanyIdInput("");
        setJoinSuccess(`Your request for ${company.name} is still waiting for approval.`);
        return;
      }

      await setDoc(membershipRef, {
        companyId,
        companyName: company.name,
        userId: user.uid,
        userEmail: user.email ?? "Unknown user",
        status: "pending",
        requestedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(getUserMembershipRef(db, user.uid, companyId), {
        companyId,
        companyName: company.name,
        userId: user.uid,
        userEmail: user.email ?? "Unknown user",
        status: "pending",
        requestedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }, { merge: true });

      setSelectedCompanyId(companyId);
      setCompanyIdInput("");
      setJoinSuccess(`Request sent to ${company.name}. An admin needs to approve it before chat opens.`);
      setTimeout(() => setJoinSuccess(""), 8000);
    } catch (error) {
      setJoinError(error instanceof Error ? error.message : "Unable to send join request.");
    } finally {
      setIsJoining(false);
    }
  };

  // Cancel a pending request, or leave a company: removes both copies of the membership.
  const leaveCompany = async (companyId: string) => {
    if (!user) return;
    setActionError("");
    try {
      await deleteDoc(getMembershipRef(db, companyId, user.uid));
      await deleteDoc(getUserMembershipRef(db, user.uid, companyId));
      setConfirmLeaveFor(null);
      setSelectedCompanyId(null);
      setSelectedMembershipFallback(null);
    } catch (error) {
      console.error("Leave failed:", error);
      setActionError("Couldn't do that. Check your connection and try again.");
    }
  };

  // Hide a declined or removed company from the list.
  const dismissCompany = async (companyId: string) => {
    if (!user) return;
    setActionError("");
    try {
      await deleteDoc(getUserMembershipRef(db, user.uid, companyId));
      setSelectedCompanyId(null);
    } catch (error) {
      console.error("Dismiss failed:", error);
      setActionError("Couldn't remove it from your list. Try again.");
    }
  };

  // Invite links (/join/<companyId>) land here as ?join=<companyId>.
  const inviteHandledRef = useRef(false);
  useEffect(() => {
    if (!user || inviteHandledRef.current) return;
    inviteHandledRef.current = true;
    const companyId = new URLSearchParams(window.location.search).get("join");
    if (!companyId) return;
    window.history.replaceState(null, "", "/dashboard");
    void requestToJoin(companyId);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once per sign-in
  }, [user]);

  const handleTyping = async (text: string) => {
    setNewMessage(text);

    if (!user || !selectedCompanyId || !canChat) return;

    const typingRef = getTypingRef(db, selectedCompanyId, user.uid, "user");
    if (!isTypingRef.current) {
      isTypingRef.current = true;
      await setDoc(typingRef, {
        isTyping: true,
        senderLabel: myLabel,
      }, { merge: true });
    }

    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);

    typingTimeoutRef.current = setTimeout(async () => {
      isTypingRef.current = false;
      await setDoc(typingRef, { isTyping: false }, { merge: true });
    }, 1500);
  };

  const sendMessage = async () => {
    if (!user || !auth || !selectedCompanyId || !canChat) return;
    if (!newMessage.trim() && !imageFile) return;
    // Ignore a second Enter or click while the first send is still running.
    if (isSendingRef.current) return;

    isSendingRef.current = true;
    setIsSending(true);
    setSendError("");

    const trimmedMessage = newMessage.trim();
    const fileToSend = imageFile;
    // Clear the composer right away so the next message can be typed (or an image
    // picked) while this one uploads; it is put back if sending fails.
    setNewMessage("");
    setImageFile(null);
    const typingRef = getTypingRef(db, selectedCompanyId, user.uid, "user");

    try {
      isTypingRef.current = false;
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      void setDoc(typingRef, { isTyping: false }, { merge: true }).catch(() => undefined);

      let imageUrl: string | null = null;
      if (fileToSend) {
        const storage = getStorage();
        const storageRef = ref(storage, getChatImagePath(selectedCompanyId, user.uid, fileToSend.name));
        await uploadBytes(storageRef, fileToSend, {
          contentType: fileToSend.type,
          customMetadata: { companyId: selectedCompanyId, customerId: user.uid, uploadedBy: user.uid, senderRole: "user" },
        });
        imageUrl = await getDownloadURL(storageRef);
      }

      await addDoc(
        getMessagesCollection(db, selectedCompanyId, user.uid),
        {
          text: trimmedMessage,
          senderId: user.uid,
          senderRole: "user",
          senderLabel: myLabel,
          createdAt: serverTimestamp(),
          seen: false,
          imageUrl,
        }
      );


      await setDoc(getConversationRef(db, selectedCompanyId, user.uid), {
        companyId: selectedCompanyId,
        companyName: activeCompanyName,
        userId: user.uid,
        userEmail: user.email ?? "Unknown user",
        lastMessageAt: serverTimestamp(),
        lastMessageText: trimmedMessage || "Sent an image",
        lastSenderRole: "user",
        unreadForAdmin: increment(1),
        unreadForUser: 0,
      }, { merge: true }).catch((error) => console.warn("Conversation update failed:", error));
    } catch (error) {
      console.error("Send failed:", error);
      setSendError("Your message wasn't sent. Check your connection and try again.");
      setNewMessage((current) => current || trimmedMessage);
      setImageFile((current) => current ?? fileToSend);
    } finally {
      isSendingRef.current = false;
      setIsSending(false);
    }
  };

  useEffect(() => {
    if (!user) return;
    void registerPushToken(user.uid);
  }, [user]);

  if (!user) {
    return (
      <div className="h-dvh flex items-center justify-center bg-gray-50 dark:bg-[#020617] transition-colors duration-500">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-500"></div>
      </div>
    );
  }

  return (
    <div className="flex h-dvh bg-gray-50 dark:bg-[#020617] transition-colors duration-500 overflow-hidden">
      <div
        className={`bg-white dark:bg-slate-900 border-r border-gray-200 dark:border-slate-800 flex flex-col shadow-lg z-20 flex-shrink-0 transition-all duration-300 ease-in-out ${
          isSidebarOpen ? "w-full md:w-[22rem] translate-x-0" : "w-0 -translate-x-full overflow-hidden opacity-0"
        }`}
      >
        <div className="p-6 border-b border-gray-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 flex justify-between items-center whitespace-nowrap">
          <div>
            <h2 className="text-xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-blue-600 to-indigo-500">
              My Companies
            </h2>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">Join, switch, and chat with company support</p>
          </div>

          <button
            onClick={() => setIsSidebarOpen(false)}
            className="p-2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-200/50 dark:hover:bg-slate-800 rounded-lg transition-colors"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 19l-7-7 7-7m8 14l-7-7 7-7" /></svg>
          </button>
        </div>

        <form onSubmit={handleJoinCompany} className="p-4 border-b border-gray-100 dark:border-slate-800 space-y-3">
          <label className="block text-xs font-semibold uppercase tracking-[0.2em] text-gray-500 dark:text-gray-400">
            Join a Company
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={companyIdInput}
              onChange={(event) => setCompanyIdInput(event.target.value)}
              placeholder="Enter company ID"
              className="flex-1 px-3 py-2 bg-gray-100 dark:bg-slate-800 border border-transparent focus:border-indigo-500 rounded-xl text-base md:text-sm focus:outline-none transition-colors dark:text-gray-100 placeholder-gray-500"
            />
            <button
              type="submit"
              disabled={isJoining}
              className="px-4 py-2 bg-indigo-600 text-white rounded-xl text-sm font-semibold hover:bg-indigo-700 transition disabled:opacity-50"
            >
              {isJoining ? "Joining..." : "Join"}
            </button>
          </div>
          {joinError && <p className="text-xs text-red-600 dark:text-red-400">{joinError}</p>}
          {joinSuccess && <p className="text-xs text-emerald-600 dark:text-emerald-400">{joinSuccess}</p>}
        </form>

        <div className="p-4 border-b border-gray-100 dark:border-slate-800">
          <div className="relative">
            <svg className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
            <input
              type="text"
              placeholder="Search companies"
              value={companySearch}
              onChange={(event) => setCompanySearch(event.target.value)}
              className="w-full pl-9 pr-4 py-2 bg-gray-100 dark:bg-slate-800 border border-transparent focus:border-indigo-500 rounded-xl text-base md:text-sm focus:outline-none transition-colors dark:text-gray-100 placeholder-gray-500"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {filteredMemberships.length === 0 && (
            <p className="text-gray-500 dark:text-gray-400 text-sm text-center mt-10">
              No companies yet. Join one with a company ID.
            </p>
          )}

          {filteredMemberships.map((membership) => {
            const isSelected = selectedCompanyId === membership.companyId;
            const conversation = membership.status === "approved" ? conversationMap[membership.companyId] : undefined;
            const unreadCount = conversation?.unreadForUser ?? 0;
            const lastAt = conversation?.lastMessageAt?.toDate?.();

            return (
              <button
                key={membership.companyId}
                type="button"
                onClick={() => {
                  setSelectedCompanyId(membership.companyId);
                  setActionError("");
                  if (isPhoneWidth()) setIsSidebarOpen(false);
                }}
                className={`w-full text-left cursor-pointer px-4 py-3 rounded-xl flex justify-between items-start gap-2 transition-all duration-200 border-l-4 ${
                  isSelected
                    ? "bg-indigo-50 border-indigo-500 dark:bg-indigo-900/20 dark:border-indigo-400 shadow-sm"
                    : "bg-transparent border-transparent hover:bg-gray-50 dark:hover:bg-slate-800/50"
                }`}
              >
                <div className="min-w-0 pr-2 flex-1">
                  <p className={`text-sm truncate ${isSelected ? "font-semibold text-indigo-900 dark:text-indigo-200" : "font-medium text-gray-700 dark:text-gray-300"} ${unreadCount > 0 ? "font-bold" : ""}`}>
                    {membership.companyName}
                  </p>
                  {membership.status === "approved" ? (
                    <p className={`text-xs truncate mt-1 ${unreadCount > 0 ? "text-gray-800 dark:text-gray-200 font-medium" : "text-gray-500 dark:text-gray-400"}`}>
                      {conversation?.lastMessageText
                        ? `${conversation.lastSenderRole === "user" ? "You: " : ""}${conversation.lastMessageText}`
                        : "No messages yet"}
                    </p>
                  ) : (
                    <p className={`inline-flex mt-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold ${statusBadge[membership.status].className}`}>
                      {statusBadge[membership.status].label}
                    </p>
                  )}
                </div>

                <div className="flex flex-col items-end gap-1.5 shrink-0">
                  {lastAt && (
                    <span className={`text-[11px] ${unreadCount > 0 ? "text-emerald-600 dark:text-emerald-400 font-semibold" : "text-gray-400"}`}>
                      {formatListTime(lastAt)}
                    </span>
                  )}
                  {membership.status === "approved" && unreadCount > 0 && (
                    <span className="bg-emerald-500 text-white text-xs font-bold min-w-5 h-5 px-1.5 flex items-center justify-center rounded-full shadow-sm">
                      {unreadCount > 9 ? "9+" : unreadCount}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        <NotificationPrompt userId={user.uid} />
        <AccountFooter
          name={myProfile?.displayName}
          email={user.email}
          onOpenProfile={() => setIsProfileOpen(true)}
          onSignOut={() => void handleLogout()}
        />
      </div>

      {/* On phones the list and the chat take turns filling the screen. */}
      <div className={`flex-1 flex-col relative bg-transparent overflow-hidden min-w-0 ${isSidebarOpen ? "hidden md:flex" : "flex"}`}>
        {!isSidebarOpen && (
          <button
            onClick={() => setIsSidebarOpen(true)}
            className="absolute top-5 left-5 z-40 p-2.5 bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 shadow-md text-gray-500 hover:text-indigo-600 dark:text-gray-400 dark:hover:text-indigo-400 rounded-xl transition-all hover:scale-105 active:scale-95 flex items-center gap-2 font-medium text-sm"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h7" /></svg>
            <span className="pr-1 hidden sm:inline">Companies</span>
          </button>
        )}

        {!activeMembership ? (
          <div className="flex-1 flex flex-col items-center justify-center bg-gray-50/50 dark:bg-[#020617]/50 backdrop-blur-sm px-6 text-center">
            <div className="bg-white/50 dark:bg-slate-800/50 rounded-full p-6 shadow-sm mb-4 border border-gray-100 dark:border-slate-700">
              <svg className="w-12 h-12 text-gray-300 dark:text-slate-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 7h18M5 7l1 12h12l1-12M9 11v4m6-4v4M10 7V5a2 2 0 114 0v2" /></svg>
            </div>
            <p className="text-gray-500 dark:text-gray-400 text-lg font-medium">Your dashboard is ready</p>
            <p className="text-sm text-gray-400 dark:text-gray-500 mt-2 max-w-md">
              Join a company using its company ID. Once an admin approves your request, the company chat will open here.
            </p>
          </div>
        ) : activeMembership.status !== "approved" ? (
          <div className="flex-1 flex flex-col items-center justify-center bg-gray-50/50 dark:bg-[#020617]/50 backdrop-blur-sm px-6 text-center">
            <div className={`rounded-full p-6 shadow-sm mb-4 border ${
              activeMembership.status === "pending"
                ? "bg-amber-50 dark:bg-amber-900/20 border-amber-100 dark:border-amber-900/30"
                : "bg-gray-100 dark:bg-slate-800 border-gray-200 dark:border-slate-700"
            }`}>
              <svg className={`w-12 h-12 ${activeMembership.status === "pending" ? "text-amber-500" : "text-gray-400"}`} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 8v4m0 4h.01M10.29 3.86l-7.72 13.5A1 1 0 003.43 19h17.14a1 1 0 00.86-1.64l-7.72-13.5a1 1 0 00-1.72 0z" /></svg>
            </div>
            <p className="text-gray-700 dark:text-gray-200 text-lg font-semibold">{activeMembership.companyName}</p>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-2 max-w-md">
              {activeMembership.status === "pending"
                ? `Your join request is pending. An admin from ${activeMembership.companyName} needs to approve you before chat opens.`
                : activeMembership.status === "declined"
                ? `${activeMembership.companyName} declined your request to join.`
                : `${activeMembership.companyName} removed you from their customers.`}
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {activeMembership.status === "pending" ? (
                <button
                  type="button"
                  onClick={() => void leaveCompany(activeMembership.companyId)}
                  className="px-4 py-2 rounded-xl text-sm font-semibold text-red-600 dark:text-red-400 border border-red-200 dark:border-red-900/50 hover:bg-red-50 dark:hover:bg-red-900/20"
                >
                  Cancel request
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => void requestToJoin(activeMembership.companyId)}
                    className="px-4 py-2 rounded-xl text-sm font-semibold bg-indigo-600 text-white hover:bg-indigo-700"
                  >
                    Ask to join again
                  </button>
                  <button
                    type="button"
                    onClick={() => void dismissCompany(activeMembership.companyId)}
                    className="px-4 py-2 rounded-xl text-sm font-semibold text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-slate-700 hover:bg-gray-100 dark:hover:bg-slate-800"
                  >
                    Remove from my list
                  </button>
                </>
              )}
            </div>
            {actionError && <p role="alert" className="mt-3 text-xs text-red-600 dark:text-red-400">{actionError}</p>}
            {joinError && <p role="alert" className="mt-3 text-xs text-red-600 dark:text-red-400">{joinError}</p>}
          </div>
        ) : (
          <>
            <div className={`px-4 md:px-8 py-3 md:py-5 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md border-b border-gray-200 dark:border-slate-800 shadow-sm flex justify-between items-center z-10 transition-all duration-300 ${!isSidebarOpen ? "pl-20 md:pl-28" : ""}`}>
              <div className="flex items-center gap-4">
                <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-indigo-500 to-blue-500 flex items-center justify-center text-white font-bold shadow-sm">
                  {activeCompanyName[0]?.toUpperCase() ?? "C"}
                </div>
                <div>
                  <h2 className="text-lg font-bold text-gray-900 dark:text-white">
                    {activeCompanyName}
                  </h2>
                  {activeCompanyDetails?.description && (
                    <p className="text-xs text-gray-500 dark:text-gray-400 max-w-xl truncate" title={activeCompanyDetails.description}>
                      {activeCompanyDetails.description}
                    </p>
                  )}
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <span className={`w-2 h-2 rounded-full ${hasActiveAdmin ? "bg-emerald-500" : "bg-gray-400"}`}></span>
                    <p className="text-xs font-medium text-gray-500 dark:text-gray-400">
                      {hasActiveAdmin
                        ? "Active now"
                        : latestAdminLastSeen?.toDate
                        ? `Last active ${latestAdminLastSeen.toDate().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
                        : "No recent activity"}
                    </p>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <CompanyContactLinks company={activeCompanyDetails} />
                <button
                  type="button"
                  onClick={() => {
                    setActionError("");
                    setConfirmLeaveFor((open) => (open === activeMembership.companyId ? null : activeMembership.companyId));
                  }}
                  className="p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-colors"
                  title="Leave company"
                  aria-label="Leave company"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" /></svg>
                </button>
              </div>
            </div>

            {confirmLeaveFor === activeMembership.companyId && (
              <div className="px-4 md:px-8 py-3 bg-red-50 dark:bg-red-900/20 border-b border-red-100 dark:border-red-900/40 flex flex-wrap items-center gap-3 text-sm">
                <p className="text-red-800 dark:text-red-200 flex-1 min-w-[12rem]">
                  Leave {activeCompanyName}? You&apos;ll lose access to this chat. You can ask to join again later.
                </p>
                <button
                  type="button"
                  onClick={() => void leaveCompany(activeMembership.companyId)}
                  className="px-3 py-1.5 bg-red-600 text-white rounded-lg text-xs font-semibold hover:bg-red-700"
                >
                  Leave
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmLeaveFor(null)}
                  className="px-3 py-1.5 text-xs font-medium text-gray-600 dark:text-gray-300 hover:underline"
                >
                  Cancel
                </button>
                {actionError && <p role="alert" className="w-full text-xs text-red-600 dark:text-red-400">{actionError}</p>}
              </div>
            )}

            {isTyping && (
              <div className="w-full px-4 md:px-8 py-2 bg-indigo-50/80 dark:bg-indigo-900/20 backdrop-blur-sm border-b border-indigo-100 dark:border-indigo-900/30 text-xs text-indigo-700 dark:text-indigo-300 flex items-center space-x-2 z-0 animate-fade-in-up">
                <span className="font-medium animate-pulse">{activeCompanyName} support is typing...</span>
              </div>
            )}

            <ChatMessages
              messages={messages}
              myRole="user"
              currentUserId={user.uid}
              showTheirNames
              chatKey={selectedCompanyId ?? ""}
              emptyText={`No messages yet. Start the conversation with ${activeCompanyName}.`}
            />

            <ChatComposer
              value={newMessage}
              onChange={(text) => void handleTyping(text)}
              onSend={() => void sendMessage()}
              file={imageFile}
              onFiles={handleFileUpload}
              onRemoveFile={() => setImageFile(null)}
              isSending={isSending}
              placeholder={`Message ${activeCompanyName}...`}
              error={sendError}
            />
          </>
        )}
      </div>

      <audio ref={audioRef} src="/notifications.wav" preload="auto" />

      {isProfileOpen && (
        <ProfileDialog user={user} role="user" onClose={() => setIsProfileOpen(false)} />
      )}
    </div>
  );
}

function CompanyContactLinks({ company }: { company?: CompanyRecord }) {
  if (!company?.website && !company?.supportEmail && !company?.phone) return null;

  const linkClass = "p-2 text-gray-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-gray-100 dark:hover:bg-slate-800 rounded-lg transition-colors";
  const website = company.website && /^https?:\/\//.test(company.website) ? company.website : null;

  return (
    <div className="flex items-center gap-1 shrink-0">
      {website && (
        <a href={website} target="_blank" rel="noopener noreferrer" className={linkClass} title={website} aria-label="Company website">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 11-18 0 9 9 0 0118 0zM3.6 9h16.8M3.6 15h16.8M12 3a15 15 0 010 18M12 3a15 15 0 000 18" /></svg>
        </a>
      )}
      {company.supportEmail && (
        <a href={`mailto:${company.supportEmail}`} className={linkClass} title={company.supportEmail} aria-label="Email support">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l9 6 9-6M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" /></svg>
        </a>
      )}
      {company.phone && (
        <a href={`tel:${company.phone.replace(/[^+\d]/g, "")}`} className={linkClass} title={company.phone} aria-label="Call support">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.95.68l1.5 4.49a1 1 0 01-.5 1.21l-2.26 1.13a11 11 0 005.52 5.52l1.13-2.26a1 1 0 011.21-.5l4.49 1.5a1 1 0 01.68.95V19a2 2 0 01-2 2h-1C9.72 21 3 14.28 3 6V5z" /></svg>
        </a>
      )}
    </div>
  );
}
