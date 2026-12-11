"use client";

import Image from "next/image";
import type { User } from "firebase/auth";
import { useEffect, useRef, useState } from "react";
import { db, getFirebaseAuth } from "../lib/firebase";
import { registerPushToken } from "../lib/push";
import AccountFooter from "../components/AccountFooter";
import ProfileDialog from "../components/ProfileDialog";
import { useRouter } from "next/navigation";
import {
  addDoc,
  collection,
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

const LEGACY_COMPANY_ID = "dologaming";
const LEGACY_COMPANY_NAME = "Dologaming";
const getConversationNotificationKey = (companyId: string, userId: string) =>
  `nexus:last-notified:${userId}:${companyId}`;

const getLastNotifiedMessageId = (companyId: string, userId: string) => {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(getConversationNotificationKey(companyId, userId));
};

const setLastNotifiedMessageId = (companyId: string, userId: string, messageId: string) => {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(getConversationNotificationKey(companyId, userId), messageId);
};

// Matches Tailwind's md breakpoint: below it the sidebar and the chat share one screen.
const isPhoneWidth = () =>
  typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches;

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
  const [hasLegacyDologamingChat, setHasLegacyDologamingChat] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [myProfile, setMyProfile] = useState<AppUserProfile | null>(null);
  // Live company details (name, description, ...) for every company the customer has joined.
  const [companyDetails, setCompanyDetails] = useState<Record<string, CompanyRecord>>({});

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const isTypingRef = useRef(false);
  const isSendingRef = useRef(false);
  const initializedMessageStreamRef = useRef<Set<string>>(new Set());
  const hasInteractedRef = useRef(false);

  const effectiveMemberships = [
    ...memberships,
    ...(
      selectedMembershipFallback &&
      !memberships.some((membership) => membership.companyId === selectedMembershipFallback.companyId)
        ? [selectedMembershipFallback]
        : []
    ),
    ...(
      memberships.some((membership) => membership.companyId === LEGACY_COMPANY_ID) || !hasLegacyDologamingChat
        ? []
        : [{
            companyId: LEGACY_COMPANY_ID,
            companyName: LEGACY_COMPANY_NAME,
            userId: user?.uid ?? "",
            userEmail: user?.email ?? "Unknown user",
            status: "approved" as const,
          }]
    ),
  ]
    .map((membership) => ({
      ...membership,
      companyName: companyDetails[membership.companyId]?.name || membership.companyName,
    }))
    .sort((a, b) => a.companyName.localeCompare(b.companyName));

  const activeMembership = effectiveMemberships.find((membership) => membership.companyId === selectedCompanyId) ?? null;
  const isLegacyDologamingChat = selectedCompanyId === LEGACY_COMPANY_ID && hasLegacyDologamingChat;

  const activeConversation = selectedCompanyId ? conversationMap[selectedCompanyId] : undefined;
  const activeCompanyName = activeMembership?.companyName ?? activeConversation?.companyName ?? "Company";
  const activeCompanyDetails = selectedCompanyId ? companyDetails[selectedCompanyId] : undefined;
  const myLabel = myProfile?.displayName || user?.email || "Customer";
  const canChat = activeMembership?.status === "approved" || isLegacyDologamingChat;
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
        router.push("/login");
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

    void getDoc(doc(db, "chats", user.uid)).then((chatSnap) => {
      setHasLegacyDologamingChat(chatSnap.exists());
      setSelectedCompanyId((current) => current ?? (chatSnap.exists() ? LEGACY_COMPANY_ID : null));
    });
  }, [user]);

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
        if (current && (nextMemberships.some((membership) => membership.companyId === current) || (current === LEGACY_COMPANY_ID && hasLegacyDologamingChat))) {
          return current;
        }

        return nextMemberships[0]?.companyId ?? (hasLegacyDologamingChat ? LEGACY_COMPANY_ID : null);
      });
    }, (error) => console.warn("Membership listener error:", error));

    return () => unsubscribe();
  }, [hasLegacyDologamingChat, user]);

  useEffect(() => {
    if (!user) return;

    const syncLegacyMembership = async () => {
      const legacyMembershipSnap = await getDoc(getMembershipRef(db, LEGACY_COMPANY_ID, user.uid));
      if (!legacyMembershipSnap.exists()) return;

      await setDoc(
        getUserMembershipRef(db, user.uid, LEGACY_COMPANY_ID),
        legacyMembershipSnap.data(),
        { merge: true }
      );
    };

    void syncLegacyMembership();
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

    const streamKey = `${user.uid}:${selectedCompanyId}`;
    const messagesQuery = isLegacyDologamingChat
      ? query(collection(db, "chats", user.uid, "messages"), orderBy("createdAt"))
      : query(getMessagesCollection(db, selectedCompanyId, user.uid), orderBy("createdAt"));

    const unsubscribe = onSnapshot(messagesQuery, (snapshot) => {
      const nextMessages = snapshot.docs.map((docSnap) => ({
        id: docSnap.id,
        ...(docSnap.data() as Omit<ChatMessageRecord, "id">),
      }));

      const isInitialized = initializedMessageStreamRef.current.has(streamKey);

      if (isInitialized) {
        const lastNotifiedMessageId = getLastNotifiedMessageId(selectedCompanyId, user.uid);
        const newIncomingAdminMessages = snapshot.docChanges()
          .filter((change) => change.type === "added")
          .map((change) => ({
            id: change.doc.id,
            ...(change.doc.data() as Omit<ChatMessageRecord, "id">),
          }))
          .filter((message) => message.senderRole === "admin" && message.id !== lastNotifiedMessageId);

        const latestIncomingAdminMessage = newIncomingAdminMessages.at(-1);
        if (latestIncomingAdminMessage) {
          setLastNotifiedMessageId(selectedCompanyId, user.uid, latestIncomingAdminMessage.id);
          if (hasInteractedRef.current) {
            audioRef.current?.play().catch(() => {});
          }
        }
      }

      if (!isInitialized) {
        const latestAdminMessage = [...nextMessages].reverse().find((message) => message.senderRole === "admin");
        if (latestAdminMessage) {
          setLastNotifiedMessageId(selectedCompanyId, user.uid, latestAdminMessage.id);
        }
        initializedMessageStreamRef.current.add(streamKey);
      }

      setMessages(nextMessages);
    }, (error) => console.warn("Message listener error:", error));

    return () => unsubscribe();
  }, [canChat, isLegacyDologamingChat, selectedCompanyId, user]);

  useEffect(() => {
    if (!user || !selectedCompanyId || !canChat) return;

    const typingRef = isLegacyDologamingChat
      ? doc(db, "chats", user.uid, "typing", "admin")
      : getTypingRef(db, selectedCompanyId, user.uid, "admin");

    const unsubscribe = onSnapshot(typingRef, (docSnap) => {
      setIsTyping(Boolean(docSnap.data()?.isTyping));
    }, (error) => console.warn("Typing listener error:", error));

    return () => unsubscribe();
  }, [canChat, isLegacyDologamingChat, selectedCompanyId, user]);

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

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "auto" });
  }, [messages]);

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
    if (unseenAdminMessages.length === 0 && (!activeConversation?.unreadForUser || isLegacyDologamingChat)) return;

    if (activeConversation?.unreadForUser && !isLegacyDologamingChat) {
      void setDoc(getConversationRef(db, selectedCompanyId, user.uid), {
        unreadForUser: 0,
      }, { merge: true });
    }

    if (unseenAdminMessages.length > 0) {
      void Promise.all(
        unseenAdminMessages.map((message) =>
          setDoc(
            isLegacyDologamingChat
              ? doc(db, "chats", user.uid, "messages", message.id)
              : doc(getMessagesCollection(db, selectedCompanyId, user.uid), message.id),
            { seen: true },
            { merge: true }
          )
        )
      );
    }
  }, [activeConversation?.unreadForUser, canChat, isLegacyDologamingChat, messages, selectedCompanyId, user]);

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

  const handleFileUpload = (files: FileList | null) => {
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

    if (!user) return;

    const companyId = companyIdInput.trim().toLowerCase();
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
    } catch (error) {
      setJoinError(error instanceof Error ? error.message : "Unable to send join request.");
    } finally {
      setIsJoining(false);
    }
  };

  const handleTyping = async (text: string) => {
    setNewMessage(text);

    if (!user || !selectedCompanyId || !canChat) return;

    const typingRef = isLegacyDologamingChat
      ? doc(db, "chats", user.uid, "typing", "user")
      : getTypingRef(db, selectedCompanyId, user.uid, "user");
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
    const typingRef = isLegacyDologamingChat
      ? doc(db, "chats", user.uid, "typing", "user")
      : getTypingRef(db, selectedCompanyId, user.uid, "user");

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
        isLegacyDologamingChat
          ? collection(db, "chats", user.uid, "messages")
          : getMessagesCollection(db, selectedCompanyId, user.uid),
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

      // The message is saved: clear the box now so a retry can't send it twice.
      setNewMessage("");
      setImageFile(null);

      if (!isLegacyDologamingChat) {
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
      }
    } catch (error) {
      console.error("Send failed:", error);
      setSendError("Your message wasn't sent. Check your connection and try again.");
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
            const unreadCount = conversationMap[membership.companyId]?.unreadForUser ?? 0;

            return (
              <button
                key={membership.companyId}
                type="button"
                onClick={() => {
                  setSelectedCompanyId(membership.companyId);
                  if (isPhoneWidth()) setIsSidebarOpen(false);
                }}
                className={`w-full text-left cursor-pointer p-4 rounded-xl flex justify-between items-start transition-all duration-200 border-l-4 ${
                  isSelected
                    ? "bg-indigo-50 border-indigo-500 dark:bg-indigo-900/20 dark:border-indigo-400 shadow-sm"
                    : "bg-transparent border-transparent hover:bg-gray-50 dark:hover:bg-slate-800/50"
                }`}
              >
                <div className="min-w-0 pr-2">
                  <p className={`text-sm truncate ${isSelected ? "font-semibold text-indigo-900 dark:text-indigo-200" : "font-medium text-gray-700 dark:text-gray-300"}`}>
                    {membership.companyName}
                  </p>
                  <p className="text-xs text-gray-400 dark:text-gray-500 font-mono mt-1">
                    ID: {membership.companyId}
                  </p>
                  <p className={`inline-flex mt-2 px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                    membership.status === "approved"
                      ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300"
                      : "bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300"
                  }`}>
                    {membership.status === "approved" ? "Approved" : "Pending approval"}
                  </p>
                </div>

                {membership.status === "approved" && unreadCount > 0 && (
                  <span className="bg-emerald-500 text-white text-xs font-bold min-w-6 h-6 px-1.5 flex items-center justify-center rounded-full shadow-sm">
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>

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
        ) : activeMembership.status === "pending" ? (
          <div className="flex-1 flex flex-col items-center justify-center bg-gray-50/50 dark:bg-[#020617]/50 backdrop-blur-sm px-6 text-center">
            <div className="bg-amber-50 dark:bg-amber-900/20 rounded-full p-6 shadow-sm mb-4 border border-amber-100 dark:border-amber-900/30">
              <svg className="w-12 h-12 text-amber-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 8v4m0 4h.01M10.29 3.86l-7.72 13.5A1 1 0 003.43 19h17.14a1 1 0 00.86-1.64l-7.72-13.5a1 1 0 00-1.72 0z" /></svg>
            </div>
            <p className="text-gray-700 dark:text-gray-200 text-lg font-semibold">{activeMembership.companyName}</p>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-2 max-w-md">
              Your join request is pending. An admin from {activeMembership.companyName} needs to approve you before chat becomes active.
            </p>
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
              <CompanyContactLinks company={activeCompanyDetails} />
            </div>

            {isTyping && (
              <div className="w-full px-4 md:px-8 py-2 bg-indigo-50/80 dark:bg-indigo-900/20 backdrop-blur-sm border-b border-indigo-100 dark:border-indigo-900/30 text-xs text-indigo-700 dark:text-indigo-300 flex items-center space-x-2 z-0 animate-fade-in-up">
                <span className="font-medium animate-pulse">{activeCompanyName} support is typing...</span>
              </div>
            )}

            <div className="flex-1 p-4 md:p-8 overflow-y-auto space-y-4">
              {messages.length === 0 && (
                <div className="text-center text-gray-400 py-10 text-sm">No messages yet. Start the conversation with {activeCompanyName}.</div>
              )}

              {messages.map((message) => {
                const isUserMessage = message.senderRole === "user";

                return (
                  <div
                    key={message.id}
                    className={`flex ${isUserMessage ? "justify-end" : "justify-start"} animate-fade-in-up`}
                  >
                    <div
                      className={`max-w-[75%] sm:max-w-md px-5 py-3 rounded-2xl shadow-sm relative ${
                        isUserMessage
                          ? "bg-gradient-to-tr from-indigo-500 to-indigo-600 text-white rounded-br-none"
                          : "bg-white dark:bg-slate-800 text-gray-800 dark:text-gray-100 border border-gray-100 dark:border-slate-700 rounded-bl-none"
                      }`}
                    >
                      {!isUserMessage && message.senderLabel && (
                        <p className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-300 mb-1">
                          {message.senderLabel}
                        </p>
                      )}
                      {message.imageUrl && (
                        <Image
                          src={message.imageUrl}
                          alt="attachment"
                          width={1200}
                          height={900}
                          unoptimized
                          className="max-w-full h-auto rounded-xl mb-2"
                        />
                      )}
                      {message.text && <p className="break-words leading-relaxed text-sm">{message.text}</p>}
                      <div className={`flex items-center mt-2 space-x-1 text-[10px] ${isUserMessage ? "text-indigo-100 justify-end" : "text-gray-400 justify-start"}`}>
                        {message.createdAt?.toDate && (
                          <span>
                            {message.createdAt.toDate().toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        )}
                        {isUserMessage && (
                          <span className={`ml-1 font-bold ${message.seen ? "text-indigo-200" : "opacity-70"}`}>
                            {message.seen ? "✓✓" : "✓"}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
              <div ref={messagesEndRef} />
            </div>

            <div className="p-3 md:p-6 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md border-t border-gray-200 dark:border-slate-800 shadow-lg z-10 w-full">
              <div className="max-w-full mx-auto flex items-end gap-2 bg-gray-100 dark:bg-slate-800 p-1.5 rounded-3xl border border-gray-200 dark:border-slate-700 focus-within:ring-2 focus-within:ring-indigo-500/50 transition-all">
                <input
                  type="file"
                  accept="image/*"
                  id="fileInput"
                  className="hidden"
                  onChange={(event) => {
                    handleFileUpload(event.target.files);
                    event.target.value = "";
                  }}
                />

                <button
                  onClick={() => document.getElementById("fileInput")?.click()}
                  className="p-3 text-gray-500 hover:text-indigo-500 transition-colors rounded-full hover:bg-gray-200 dark:hover:bg-slate-700"
                  aria-label="Attach image"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414-6.586a4 4 0 00-5.656-5.656l-6.415 6.585a6 6 0 108.486 8.486L20.5 13" /></svg>
                </button>

                <input
                  value={newMessage}
                  onChange={(event) => void handleTyping(event.target.value)}
                  placeholder={`Type a message to ${activeCompanyName}...`}
                  className="flex-1 bg-transparent px-3 py-3 focus:outline-none text-gray-900 dark:text-gray-100 placeholder-gray-500 dark:placeholder-gray-400 text-base md:text-sm"
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.nativeEvent.isComposing) void sendMessage();
                  }}
                />

                <button
                  onClick={() => void sendMessage()}
                  disabled={isSending || (!newMessage.trim() && !imageFile)}
                  aria-label={isSending ? "Sending" : "Send message"}
                  className="p-3 bg-indigo-500 text-white rounded-full hover:bg-indigo-600 transition disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
                >
                  <svg className="w-5 h-5 rotate-90" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19V6m0 0l-5 5m5-5l5 5" /></svg>
                </button>
              </div>

              {imageFile && (
                <div className="mt-2 text-xs text-indigo-600 dark:text-indigo-400 px-4">
                  Attached: {imageFile.name}
                </div>
              )}

              {sendError && (
                <p role="alert" className="mt-2 text-xs text-red-600 dark:text-red-400 px-4">
                  {sendError}
                </p>
              )}
            </div>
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
