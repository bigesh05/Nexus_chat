"use client";

import Image from "next/image";
import type { User } from "firebase/auth";
import { useEffect, useMemo, useRef, useState } from "react";
import { db, getFirebaseAuth } from "../../lib/firebase";
import { registerPushToken } from "../../lib/push";
import AccountFooter from "../../components/AccountFooter";
import ProfileDialog from "../../components/ProfileDialog";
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
  getUserMembershipRef,
  getChatImagePath,
  MAX_IMAGE_BYTES,
} from "../../lib/company-chat";

const LEGACY_COMPANY_ID = "dologaming";
const LEGACY_COMPANY_NAME = "Dologaming";

type CompanyUserRow = MembershipRecord & {
  conversation?: ConversationRecord;
};

// Matches Tailwind's md breakpoint: below it the sidebar and the chat share one screen.
const isPhoneWidth = () =>
  typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches;

export default function AdminDashboard() {
  const router = useRouter();
  const auth = getFirebaseAuth();

  const [user, setUser] = useState<User | null>(null);
  const [adminProfile, setAdminProfile] = useState<AppUserProfile | null>(null);
  const [isAdminReady, setIsAdminReady] = useState(false);
  const [approvedMembers, setApprovedMembers] = useState<MembershipRecord[]>([]);
  const [pendingMembers, setPendingMembers] = useState<MembershipRecord[]>([]);
  const [conversationMap, setConversationMap] = useState<Record<string, ConversationRecord>>({});
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageRecord[]>([]);
  const [newMessage, setNewMessage] = useState("");
  const [isSending, setIsSending] = useState(false);
  // An attached image belongs to the chat it was picked in, so switching chats can't send it to the wrong customer.
  const [attachment, setAttachment] = useState<{ file: File; userId: string } | null>(null);
  const [sendError, setSendError] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [isUserTyping, setIsUserTyping] = useState(false);
  const [selectedUserProfile, setSelectedUserProfile] = useState<AppUserProfile | null>(null);
  const [legacyChatUserIds, setLegacyChatUserIds] = useState<string[]>([]);
  const [userDirectory, setUserDirectory] = useState<Record<string, AppUserProfile>>({});
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [myProfile, setMyProfile] = useState<AppUserProfile | null>(null);
  const [company, setCompany] = useState<CompanyRecord | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const isTypingRef = useRef(false);
  const isSendingRef = useRef(false);

  const companyId = adminProfile?.companyId ?? "";
  const companyName = company?.name || adminProfile?.companyName || companyId;
  const myDisplayName = myProfile?.displayName ?? adminProfile?.displayName;
  const isLegacyCompany = companyId === LEGACY_COMPANY_ID;

  const legacyUsers = useMemo<MembershipRecord[]>(() => {
    if (!isLegacyCompany) return [];

    return legacyChatUserIds
      .filter((userId) => !approvedMembers.some((member) => member.userId === userId))
      .map((userId) => ({
        companyId: LEGACY_COMPANY_ID,
        companyName: LEGACY_COMPANY_NAME,
        userId,
        userEmail: userDirectory[userId]?.email ?? userId,
        status: "approved" as const,
      }));
  }, [approvedMembers, isLegacyCompany, legacyChatUserIds, userDirectory]);

  const allApprovedMembers = useMemo(
    () => [...approvedMembers, ...legacyUsers],
    [approvedMembers, legacyUsers]
  );
  const isLegacySelectedUser = isLegacyCompany && !!selectedUserId && legacyChatUserIds.includes(selectedUserId);

  const companyUsers: CompanyUserRow[] = allApprovedMembers
    .map((member) => ({
      ...member,
      conversation: conversationMap[member.userId],
    }))
    .filter((member) =>
      member.userEmail.toLowerCase().includes(searchQuery.toLowerCase()) ||
      member.userId.toLowerCase().includes(searchQuery.toLowerCase())
    )
    .sort((a, b) => {
      const timeA = a.conversation?.lastMessageAt?.seconds ?? 0;
      const timeB = b.conversation?.lastMessageAt?.seconds ?? 0;
      return timeB - timeA || a.userEmail.localeCompare(b.userEmail);
    });

  const activeConversation = selectedUserId ? conversationMap[selectedUserId] : undefined;
  const imageFile = attachment && attachment.userId === selectedUserId ? attachment.file : null;

  useEffect(() => {
    if (!auth) return;

    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (!currentUser) {
        router.push("/admin");
        return;
      }

      const profileSnap = await getDoc(doc(db, "users", currentUser.uid));
      const profile = profileSnap.data() as AppUserProfile | undefined;

      if (!profileSnap.exists() || profile?.role !== "admin" || !profile.companyId) {
        await signOut(auth);
        router.push("/admin");
        return;
      }

      setUser(currentUser);
      setAdminProfile(profile);
      setIsAdminReady(true);
    });

    return () => unsubscribe();
  }, [auth, router]);

  useEffect(() => {
    if (!user || !adminProfile) return;

    const adminRef = doc(db, "users", user.uid);

    const goOnline = async () => {
      if (!getFirebaseAuth()?.currentUser) return;
      await setDoc(adminRef, {
        online: true,
        lastSeen: serverTimestamp(),
        role: "admin",
        companyId: adminProfile.companyId,
      }, { merge: true });
    };

    const goOffline = async () => {
      if (!getFirebaseAuth()?.currentUser) return;
      await setDoc(adminRef, {
        online: false,
        lastSeen: serverTimestamp(),
        role: "admin",
        companyId: adminProfile.companyId,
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
  }, [adminProfile, user]);

  useEffect(() => {
    if (!user) return;

    const unsubscribe = onSnapshot(doc(db, "users", user.uid), (docSnap) => {
      setMyProfile(docSnap.exists() ? (docSnap.data() as AppUserProfile) : null);
    }, (error) => console.warn("Own profile listener error:", error));

    return () => unsubscribe();
  }, [user]);

  useEffect(() => {
    if (!companyId) return;

    const unsubscribe = onSnapshot(getCompanyRef(db, companyId), (docSnap) => {
      setCompany(docSnap.exists() ? (docSnap.data() as CompanyRecord) : null);
    }, (error) => console.warn("Company listener error:", error));

    return () => unsubscribe();
  }, [companyId]);

  useEffect(() => {
    if (!companyId) return;

    const approvedQuery = query(
      collection(db, "companies", companyId, "memberships"),
      where("status", "==", "approved")
    );

    const pendingQuery = query(
      collection(db, "companies", companyId, "memberships"),
      where("status", "==", "pending")
    );

    const unsubscribeApproved = onSnapshot(approvedQuery, (snapshot) => {
      const members = snapshot.docs.map((docSnap) => docSnap.data() as MembershipRecord);
      setApprovedMembers(members.sort((a, b) => a.userEmail.localeCompare(b.userEmail)));
      setSelectedUserId((current) => {
        if (current && (members.some((member) => member.userId === current) || legacyChatUserIds.includes(current))) return current;
        return members[0]?.userId ?? legacyChatUserIds[0] ?? null;
      });
    }, (error) => console.warn("Approved membership listener error:", error));

    const unsubscribePending = onSnapshot(pendingQuery, (snapshot) => {
      const members = snapshot.docs.map((docSnap) => docSnap.data() as MembershipRecord);
      setPendingMembers(members.sort((a, b) => a.userEmail.localeCompare(b.userEmail)));
    }, (error) => console.warn("Pending membership listener error:", error));

    return () => {
      unsubscribeApproved();
      unsubscribePending();
    };
  }, [companyId, legacyChatUserIds]);

  useEffect(() => {
    if (!isLegacyCompany) return;

    const unsubscribeChats = onSnapshot(collection(db, "chats"), (snapshot) => {
      const ids = snapshot.docs.map((docSnap) => docSnap.id);
      setLegacyChatUserIds(ids);
      setSelectedUserId((current) => current ?? ids[0] ?? null);
    }, (error) => console.warn("Legacy chat listener error:", error));

    return () => unsubscribeChats();
  }, [isLegacyCompany]);

  // Look up emails for legacy chat users one by one: the rules only let an admin read
  // profiles of their own customers, never the whole users collection.
  const legacyIdsKey = legacyChatUserIds.join(",");
  useEffect(() => {
    if (!isLegacyCompany || !legacyIdsKey) return;

    let cancelled = false;
    const ids = legacyIdsKey.split(",");
    void Promise.all(
      ids.map((userId) =>
        getDoc(doc(db, "users", userId))
          .then((snap) => [userId, snap.exists() ? (snap.data() as AppUserProfile) : null] as const)
          .catch(() => [userId, null] as const)
      )
    ).then((entries) => {
      if (cancelled) return;
      const nextDirectory: Record<string, AppUserProfile> = {};
      entries.forEach(([userId, profile]) => {
        if (profile) nextDirectory[userId] = profile;
      });
      setUserDirectory(nextDirectory);
    });

    return () => {
      cancelled = true;
    };
  }, [isLegacyCompany, legacyIdsKey]);

  useEffect(() => {
    if (!companyId || allApprovedMembers.length === 0) return;

    const unsubscribers = allApprovedMembers
      .filter((member) => !(isLegacyCompany && legacyChatUserIds.includes(member.userId)))
      .map((member) =>
      onSnapshot(getConversationRef(db, companyId, member.userId), (docSnap) => {
        setConversationMap((prev) => {
          const next = { ...prev };

          if (!docSnap.exists()) {
            delete next[member.userId];
            return next;
          }

          next[member.userId] = docSnap.data() as ConversationRecord;
          return next;
        });
      }, (error) => console.warn("Conversation listener error:", error))
    );

    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
  }, [allApprovedMembers, companyId, isLegacyCompany, legacyChatUserIds]);

  useEffect(() => {
    if (!companyId || !selectedUserId) return;

    const messagesQuery = isLegacySelectedUser
      ? query(collection(db, "chats", selectedUserId, "messages"), orderBy("createdAt"))
      : query(getMessagesCollection(db, companyId, selectedUserId), orderBy("createdAt"));

    const unsubscribe = onSnapshot(messagesQuery, (snapshot) => {
      const nextMessages = snapshot.docs.map((docSnap) => ({
        id: docSnap.id,
        ...(docSnap.data() as Omit<ChatMessageRecord, "id">),
      }));

      setMessages(nextMessages);
    }, (error) => console.warn("Message listener error:", error));

    return () => unsubscribe();
  }, [companyId, isLegacySelectedUser, selectedUserId]);

  useEffect(() => {
    if (!companyId || !selectedUserId) return;

    const unsubscribe = onSnapshot(
      isLegacySelectedUser ? doc(db, "chats", selectedUserId, "typing", "user") : getTypingRef(db, companyId, selectedUserId, "user"),
      (docSnap) => {
      setIsUserTyping(Boolean(docSnap.data()?.isTyping));
    }, (error) => console.warn("Typing listener error:", error));

    return () => unsubscribe();
  }, [companyId, isLegacySelectedUser, selectedUserId]);

  useEffect(() => {
    if (!selectedUserId) return;

    const unsubscribe = onSnapshot(doc(db, "users", selectedUserId), (docSnap) => {
      setSelectedUserProfile(docSnap.exists() ? (docSnap.data() as AppUserProfile) : null);
    }, (error) => console.warn("Selected user listener error:", error));

    return () => unsubscribe();
  }, [selectedUserId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "auto" });
  }, [messages]);

  useEffect(() => {
    if (!companyId || !selectedUserId || messages.length === 0) return;

    const unseenMessages = messages.filter((message) => message.senderRole === "user" && !message.seen);
    if (unseenMessages.length === 0 && (!activeConversation?.unreadForAdmin || isLegacySelectedUser)) return;

    if (activeConversation?.unreadForAdmin && !isLegacySelectedUser) {
      void setDoc(getConversationRef(db, companyId, selectedUserId), {
        unreadForAdmin: 0,
      }, { merge: true });
    }

    if (unseenMessages.length > 0) {
      void Promise.all(
        unseenMessages.map((message) =>
            setDoc(
            isLegacySelectedUser
              ? doc(db, "chats", selectedUserId, "messages", message.id)
              : doc(getMessagesCollection(db, companyId, selectedUserId), message.id),
            { seen: true },
            { merge: true }
          )
        )
      );
    }
  }, [activeConversation?.unreadForAdmin, companyId, isLegacySelectedUser, messages, selectedUserId]);

  const handleLogout = async () => {
    if (!auth || !user || !adminProfile) return;

    try {
      await setDoc(doc(db, "users", user.uid), {
        online: false,
        lastSeen: serverTimestamp(),
        role: "admin",
        companyId: adminProfile.companyId,
      }, { merge: true });

      await signOut(auth);
      router.push("/admin");
    } catch (error) {
      console.error("Logout failed:", error);
    }
  };

  const approveMember = async (member: MembershipRecord) => {
    if (!companyId) return;

    await setDoc(getMembershipRef(db, companyId, member.userId), {
      status: "approved",
      approvedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }, { merge: true });

    await setDoc(getUserMembershipRef(db, member.userId, companyId), {
      ...member,
      status: "approved",
      approvedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }, { merge: true });

    await setDoc(getConversationRef(db, companyId, member.userId), {
      companyId,
      companyName: member.companyName,
      userId: member.userId,
      userEmail: member.userEmail,
      unreadForAdmin: 0,
      unreadForUser: 0,
    }, { merge: true });
  };

  const handleAdminTyping = async (text: string) => {
    setNewMessage(text);

    if (!companyId || !selectedUserId || !adminProfile) return;

    const typingRef = isLegacySelectedUser
      ? doc(db, "chats", selectedUserId, "typing", "admin")
      : getTypingRef(db, companyId, selectedUserId, "admin");
    const senderLabel = myDisplayName || user?.email || `${companyName} support`;

    if (!isTypingRef.current) {
      isTypingRef.current = true;
      await setDoc(typingRef, {
        isTyping: true,
        senderLabel,
      }, { merge: true });
    }

    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);

    typingTimeoutRef.current = setTimeout(async () => {
      isTypingRef.current = false;
      await setDoc(typingRef, { isTyping: false }, { merge: true });
    }, 1500);
  };

  // Let this admin get a push notification when a customer writes.
  useEffect(() => {
    if (!user || !adminProfile) return;
    void registerPushToken(user.uid);
  }, [adminProfile, user]);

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

    if (!selectedUserId) return;
    setAttachment({ file, userId: selectedUserId });
    setSendError("");
  };

  const sendMessage = async () => {
    if (!companyId || !selectedUserId || !user) return;
    if (!newMessage.trim() && !imageFile) return;
    // Ignore a second Enter or click while the first send is still running.
    if (isSendingRef.current) return;

    isSendingRef.current = true;
    setIsSending(true);
    setSendError("");

    const trimmedMessage = newMessage.trim();
    const senderLabel = myDisplayName || user.email || `${companyName} support`;
    const fileToSend = imageFile;

    try {
      isTypingRef.current = false;
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      void setDoc(isLegacySelectedUser ? doc(db, "chats", selectedUserId, "typing", "admin") : getTypingRef(db, companyId, selectedUserId, "admin"), {
        isTyping: false,
        senderLabel,
      }, { merge: true }).catch(() => undefined);

      let imageUrl: string | null = null;
      if (fileToSend) {
        const storageRef = ref(getStorage(), getChatImagePath(companyId, selectedUserId, fileToSend.name));
        await uploadBytes(storageRef, fileToSend, {
          contentType: fileToSend.type,
          customMetadata: { companyId, customerId: selectedUserId, uploadedBy: user.uid, senderRole: "admin" },
        });
        imageUrl = await getDownloadURL(storageRef);
      }

      await addDoc(
        isLegacySelectedUser
          ? collection(db, "chats", selectedUserId, "messages")
          : getMessagesCollection(db, companyId, selectedUserId),
        {
          text: trimmedMessage,
          senderId: user.uid,
          senderRole: "admin",
          senderLabel,
          createdAt: serverTimestamp(),
          seen: false,
          imageUrl,
        }
      );

      // The message is saved: clear the box now so a retry can't send it twice.
      setNewMessage("");
      setAttachment(null);

      if (!isLegacySelectedUser) {
        await setDoc(getConversationRef(db, companyId, selectedUserId), {
          companyId,
          companyName,
          userId: selectedUserId,
          userEmail: companyUsers.find((member) => member.userId === selectedUserId)?.userEmail ?? "Unknown user",
          lastMessageAt: serverTimestamp(),
          lastMessageText: trimmedMessage || "Sent an image",
          lastSenderRole: "admin",
          unreadForAdmin: 0,
          unreadForUser: increment(1),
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

  if (!isAdminReady) {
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
              {companyName}
            </h2>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">Manage requests and customer conversations</p>
          </div>
          <button
            onClick={() => setIsSidebarOpen(false)}
            className="p-2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-200/50 dark:hover:bg-slate-800 rounded-lg transition-colors"
            title="Close Sidebar"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 19l-7-7 7-7m8 14l-7-7 7-7" /></svg>
          </button>
        </div>

        <div className="p-4 border-b border-gray-100 dark:border-slate-800">
          <div className="relative">
            <svg className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
            <input
              type="text"
              placeholder="Search customers"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              className="w-full pl-9 pr-4 py-2 bg-gray-100 dark:bg-slate-800 border border-transparent focus:border-indigo-500 rounded-xl text-base md:text-sm focus:outline-none transition-colors dark:text-gray-100 placeholder-gray-500"
            />
          </div>
        </div>

        <div className="p-4 border-b border-gray-100 dark:border-slate-800">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xs font-semibold uppercase tracking-[0.2em] text-gray-500 dark:text-gray-400">
              Join Requests
            </h3>
            <span className="text-xs text-gray-400">{pendingMembers.length}</span>
          </div>
          <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
            {pendingMembers.length === 0 && (
              <p className="text-sm text-gray-400">No pending requests.</p>
            )}
            {pendingMembers.map((member) => (
              <div key={member.userId} className="rounded-xl border border-amber-100 dark:border-amber-900/30 bg-amber-50/70 dark:bg-amber-900/10 p-3">
                <p className="text-sm font-semibold text-gray-800 dark:text-gray-200 truncate">{member.userEmail}</p>
                <p className="text-xs text-gray-500 dark:text-gray-400 font-mono mt-1">{member.userId.slice(0, 10)}...</p>
                <button
                  type="button"
                  onClick={() => void approveMember(member)}
                  className="mt-3 w-full px-3 py-2 bg-indigo-600 text-white rounded-lg text-sm font-semibold hover:bg-indigo-700 transition"
                >
                  Approve Request
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {companyUsers.length === 0 && (
            <p className="text-gray-500 dark:text-gray-400 text-sm text-center mt-10">
              Approved customers will appear here.
            </p>
          )}

          {companyUsers.map((member) => {
            const isSelected = selectedUserId === member.userId;
            const unreadCount = member.conversation?.unreadForAdmin ?? 0;

            return (
              <button
                key={member.userId}
                type="button"
                onClick={() => {
                  setSelectedUserId(member.userId);
                  if (isPhoneWidth()) setIsSidebarOpen(false);
                }}
                className={`w-full text-left cursor-pointer p-4 rounded-xl flex justify-between items-center transition-all duration-200 border-l-4 ${
                  isSelected
                    ? "bg-indigo-50 border-indigo-500 dark:bg-indigo-900/20 dark:border-indigo-400 shadow-sm"
                    : unreadCount > 0
                    ? "bg-white border-transparent hover:bg-gray-50 dark:bg-slate-800 dark:hover:bg-slate-800/80"
                    : "bg-transparent border-transparent hover:bg-gray-50 dark:hover:bg-slate-800/50"
                }`}
              >
                <div className="min-w-0 pr-2">
                  <p className={`text-sm truncate ${isSelected ? "font-semibold text-indigo-900 dark:text-indigo-200" : "font-medium text-gray-700 dark:text-gray-300"} ${unreadCount > 0 ? "font-bold" : ""}`}>
                    {member.userEmail}
                  </p>
                  <p className="text-xs text-gray-400 dark:text-gray-500 truncate font-mono mt-0.5">
                    {member.userId.slice(0, 8)}...
                  </p>
                  {member.conversation?.lastMessageText && (
                    <p className="text-xs text-gray-500 dark:text-gray-400 truncate mt-2">
                      {member.conversation.lastMessageText}
                    </p>
                  )}
                </div>

                {unreadCount > 0 && (
                  <span className="bg-emerald-500 text-white text-xs font-bold w-6 h-6 flex items-center justify-center rounded-full shadow-sm">
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {user && (
          <AccountFooter
            name={myDisplayName}
            email={user.email}
            subtitle={`Admin · ${companyName}`}
            onOpenProfile={() => setIsProfileOpen(true)}
            onSignOut={() => void handleLogout()}
          />
        )}
      </div>

      {/* On phones the list and the chat take turns filling the screen. */}
      <div className={`flex-1 flex-col relative bg-transparent overflow-hidden min-w-0 ${isSidebarOpen ? "hidden md:flex" : "flex"}`}>
        {!isSidebarOpen && (
          <button
            onClick={() => setIsSidebarOpen(true)}
            className="absolute top-5 left-5 z-40 p-2.5 bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 shadow-md text-gray-500 hover:text-indigo-600 dark:text-gray-400 dark:hover:text-indigo-400 rounded-xl transition-all hover:scale-105 active:scale-95 flex items-center gap-2 font-medium text-sm"
            title="Open Sidebar"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h7" /></svg>
            <span className="pr-1 hidden sm:inline">Customers</span>
          </button>
        )}

        {!selectedUserId ? (
          <div className="flex-1 flex flex-col items-center justify-center bg-gray-50/50 dark:bg-[#020617]/50 backdrop-blur-sm">
            <div className="bg-white/50 dark:bg-slate-800/50 rounded-full p-6 shadow-sm mb-4 border border-gray-100 dark:border-slate-700">
              <svg className="w-12 h-12 text-gray-300 dark:text-slate-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" /></svg>
            </div>
            <p className="text-gray-500 dark:text-gray-400 text-lg font-medium">Select a customer to begin chatting</p>
          </div>
        ) : (
          <>
            <div className={`px-4 md:px-8 py-3 md:py-5 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md border-b border-gray-200 dark:border-slate-800 shadow-sm flex justify-between items-center z-10 transition-all duration-300 ${!isSidebarOpen ? "pl-20 md:pl-24" : ""}`}>
              <div className="flex items-center gap-4">
                <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-indigo-500 to-blue-500 flex items-center justify-center text-white font-bold shadow-sm">
                  {(selectedUserProfile?.displayName || selectedUserProfile?.email)?.[0]?.toUpperCase() ?? "C"}
                </div>
                <div>
                  <h2 className="text-lg font-bold text-gray-900 dark:text-white">
                    {selectedUserProfile?.displayName || selectedUserProfile?.email || companyUsers.find((member) => member.userId === selectedUserId)?.userEmail || selectedUserId}
                  </h2>
                  {selectedUserProfile?.displayName && (
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      {selectedUserProfile.email}
                      {selectedUserProfile.phone ? ` · ${selectedUserProfile.phone}` : ""}
                    </p>
                  )}
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <span className={`w-2 h-2 rounded-full ${selectedUserProfile?.online ? "bg-emerald-500" : "bg-gray-400"}`}></span>
                    <p className="text-xs font-medium text-gray-500 dark:text-gray-400">
                      {selectedUserProfile?.online
                        ? "Customer online"
                        : selectedUserProfile?.lastSeen?.toDate
                        ? `Last active ${selectedUserProfile.lastSeen.toDate().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
                        : "Offline"}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {isUserTyping && (
              <div className="w-full px-4 md:px-8 py-2 bg-indigo-50/80 dark:bg-indigo-900/20 backdrop-blur-sm border-b border-indigo-100 dark:border-indigo-900/30 text-xs text-indigo-700 dark:text-indigo-300 flex items-center space-x-2 z-0 animate-fade-in-up">
                <span className="font-medium animate-pulse">Customer is typing...</span>
              </div>
            )}

            <div className="flex-1 p-4 md:p-8 overflow-y-auto space-y-4">
              {messages.length === 0 && (
                <div className="text-center text-gray-400 py-10 text-sm">No messages yet. Say hello to start the conversation.</div>
              )}
              {messages.map((message) => {
                const isAdminMessage = message.senderRole === "admin";

                return (
                  <div
                    key={message.id}
                    className={`flex ${isAdminMessage ? "justify-end" : "justify-start"} animate-fade-in-up`}
                  >
                    <div
                      className={`max-w-[75%] sm:max-w-md px-5 py-3 rounded-2xl shadow-sm relative ${
                        isAdminMessage
                          ? "bg-indigo-600 text-white rounded-br-none"
                          : "bg-white dark:bg-slate-800 text-gray-800 dark:text-gray-100 border border-gray-100 dark:border-slate-700 rounded-bl-none"
                      }`}
                    >
                      {message.imageUrl && (
                        <Image
                          src={message.imageUrl}
                          alt="Image attachment"
                          width={1200}
                          height={900}
                          unoptimized
                          className="max-w-full h-auto rounded-xl mb-2"
                        />
                      )}
                      {message.text && <p className="break-words leading-relaxed text-sm">{message.text}</p>}
                      <div className={`flex items-center mt-2 space-x-1 text-[10px] ${isAdminMessage ? "text-indigo-100 justify-end" : "text-gray-400 justify-start"}`}>
                        {message.createdAt?.toDate && (
                          <span>
                            {message.createdAt.toDate().toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        )}
                        {isAdminMessage && (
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

            <div className="p-3 md:p-6 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md border-t border-gray-200 dark:border-slate-800 shadow-lg z-10">
              <div className="max-w-full mx-auto flex items-end gap-2 bg-gray-100 dark:bg-slate-800 p-1.5 rounded-3xl border border-gray-200 dark:border-slate-700 focus-within:ring-2 focus-within:ring-indigo-500/50 transition-all">
                <input
                  type="file"
                  accept="image/*"
                  id="adminFileInput"
                  className="hidden"
                  onChange={(event) => {
                    handleFileUpload(event.target.files);
                    event.target.value = "";
                  }}
                />

                <button
                  onClick={() => document.getElementById("adminFileInput")?.click()}
                  className="p-3 text-gray-500 hover:text-indigo-500 transition-colors rounded-full hover:bg-gray-200 dark:hover:bg-slate-700"
                  aria-label="Attach image"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414-6.586a4 4 0 00-5.656-5.656l-6.415 6.585a6 6 0 108.486 8.486L20.5 13" /></svg>
                </button>

                <input
                  value={newMessage}
                  onChange={(event) => void handleAdminTyping(event.target.value)}
                  placeholder={`Type a message from ${companyName} support...`}
                  className="flex-1 bg-transparent px-4 py-3 focus:outline-none text-gray-900 dark:text-gray-100 placeholder-gray-500 dark:placeholder-gray-400 text-base md:text-sm"
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.nativeEvent.isComposing) void sendMessage();
                  }}
                />
                <button
                  onClick={() => void sendMessage()}
                  disabled={isSending || (!newMessage.trim() && !imageFile)}
                  aria-label={isSending ? "Sending" : "Send message"}
                  className="p-3 bg-indigo-600 text-white rounded-full hover:bg-indigo-700 transition disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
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

      {isProfileOpen && user && (
        <ProfileDialog
          user={user}
          role="admin"
          companyId={companyId}
          onClose={() => setIsProfileOpen(false)}
        />
      )}
    </div>
  );
}
