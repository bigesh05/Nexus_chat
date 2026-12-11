"use client";

import type { User } from "firebase/auth";
import { useEffect, useRef, useState } from "react";
import { db, getFirebaseAuth } from "../../lib/firebase";
import { registerPushToken } from "../../lib/push";
import AccountFooter from "../../components/AccountFooter";
import ChatComposer from "../../components/ChatComposer";
import ChatMessages from "../../components/ChatMessages";
import NotificationPrompt from "../../components/NotificationPrompt";
import { formatListTime } from "../../lib/format";
import { isSoundEnabled, useUnreadTitle } from "../../lib/preferences";
import ProfileDialog from "../../components/ProfileDialog";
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
  getUserMembershipRef,
  getChatImagePath,
  MAX_IMAGE_BYTES,
} from "../../lib/company-chat";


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
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [myProfile, setMyProfile] = useState<AppUserProfile | null>(null);
  const [company, setCompany] = useState<CompanyRecord | null>(null);
  // Names and phone numbers of this company's customers, fetched once each.
  const [customerProfiles, setCustomerProfiles] = useState<Record<string, AppUserProfile>>({});
  const [confirmRemoveFor, setConfirmRemoveFor] = useState<string | null>(null);
  const [actionError, setActionError] = useState("");
  const [inviteCopied, setInviteCopied] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const hasInteractedRef = useRef(false);
  const lastUnreadTotalRef = useRef<number | null>(null);
  const requestedProfilesRef = useRef<Set<string>>(new Set());
  const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const isTypingRef = useRef(false);
  const isSendingRef = useRef(false);

  const companyId = adminProfile?.companyId ?? "";
  const companyName = company?.name || adminProfile?.companyName || companyId;
  const myDisplayName = myProfile?.displayName ?? adminProfile?.displayName;
  const allApprovedMembers = approvedMembers;

  const customerName = (member: { userId: string; userEmail: string }) =>
    customerProfiles[member.userId]?.displayName || member.userEmail;

  const companyUsers: CompanyUserRow[] = allApprovedMembers
    .map((member) => ({
      ...member,
      conversation: conversationMap[member.userId],
    }))
    .filter((member) => {
      const search = searchQuery.toLowerCase();
      return (
        member.userEmail.toLowerCase().includes(search) ||
        (customerProfiles[member.userId]?.displayName ?? "").toLowerCase().includes(search) ||
        member.userId.toLowerCase().includes(search)
      );
    })
    .sort((a, b) => {
      const timeA = a.conversation?.lastMessageAt?.seconds ?? 0;
      const timeB = b.conversation?.lastMessageAt?.seconds ?? 0;
      return timeB - timeA || a.userEmail.localeCompare(b.userEmail);
    });

  const activeConversation = selectedUserId ? conversationMap[selectedUserId] : undefined;
  const unreadTotal = allApprovedMembers.reduce(
    (total, member) => total + (conversationMap[member.userId]?.unreadForAdmin ?? 0),
    0
  );
  useUnreadTitle(unreadTotal + pendingMembers.length, "Nexus Chat Admin");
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
        if (current && members.some((member) => member.userId === current)) return current;
        return members[0]?.userId ?? null;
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
  }, [companyId]);

  useEffect(() => {
    if (!companyId || allApprovedMembers.length === 0) return;

    const unsubscribers = allApprovedMembers.map((member) =>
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
  }, [allApprovedMembers, companyId]);

  useEffect(() => {
    if (!companyId || !selectedUserId) return;

    const messagesQuery = query(getMessagesCollection(db, companyId, selectedUserId), orderBy("createdAt"));

    const unsubscribe = onSnapshot(messagesQuery, (snapshot) => {
      const nextMessages = snapshot.docs.map((docSnap) => ({
        id: docSnap.id,
        ...(docSnap.data() as Omit<ChatMessageRecord, "id">),
      }));

      setMessages(nextMessages);
    }, (error) => console.warn("Message listener error:", error));

    return () => unsubscribe();
  }, [companyId, selectedUserId]);

  useEffect(() => {
    if (!companyId || !selectedUserId) return;

    const unsubscribe = onSnapshot(
      getTypingRef(db, companyId, selectedUserId, "user"),
      (docSnap) => {
      setIsUserTyping(Boolean(docSnap.data()?.isTyping));
    }, (error) => console.warn("Typing listener error:", error));

    return () => unsubscribe();
  }, [companyId, selectedUserId]);

  useEffect(() => {
    if (!selectedUserId) return;

    const unsubscribe = onSnapshot(doc(db, "users", selectedUserId), (docSnap) => {
      setSelectedUserProfile(docSnap.exists() ? (docSnap.data() as AppUserProfile) : null);
    }, (error) => console.warn("Selected user listener error:", error));

    return () => unsubscribe();
  }, [selectedUserId]);

  // Fetch each customer's profile once, for names in the list.
  const memberIdsKey = [...allApprovedMembers, ...pendingMembers].map((member) => member.userId).join(",");
  useEffect(() => {
    if (!memberIdsKey) return;
    const missing = memberIdsKey.split(",").filter((id) => !requestedProfilesRef.current.has(id));
    if (missing.length === 0) return;
    missing.forEach((id) => requestedProfilesRef.current.add(id));
    void Promise.all(
      missing.map((id) =>
        getDoc(doc(db, "users", id))
          .then((snap) => [id, snap.exists() ? (snap.data() as AppUserProfile) : null] as const)
          .catch(() => [id, null] as const)
      )
    ).then((entries) =>
      setCustomerProfiles((prev) => {
        const next = { ...prev };
        entries.forEach(([id, profile]) => {
          if (profile) next[id] = profile;
        });
        return next;
      })
    );
  }, [memberIdsKey]);

  useEffect(() => {
    const markInteracted = () => {
      hasInteractedRef.current = true;
    };
    document.addEventListener("pointerdown", markInteracted, { once: true });
    document.addEventListener("keydown", markInteracted, { once: true });
    return () => {
      document.removeEventListener("pointerdown", markInteracted);
      document.removeEventListener("keydown", markInteracted);
    };
  }, []);

  // A sound when any customer writes (not on first load).
  useEffect(() => {
    const previous = lastUnreadTotalRef.current;
    lastUnreadTotalRef.current = unreadTotal;
    if (previous === null || unreadTotal <= previous) return;
    if (hasInteractedRef.current && isSoundEnabled()) {
      audioRef.current?.play().catch(() => {});
    }
  }, [unreadTotal]);

  useEffect(() => {
    if (!companyId || !selectedUserId || messages.length === 0) return;

    const unseenMessages = messages.filter((message) => message.senderRole === "user" && !message.seen);
    if (unseenMessages.length === 0 && !activeConversation?.unreadForAdmin) return;

    if (activeConversation?.unreadForAdmin) {
      void setDoc(getConversationRef(db, companyId, selectedUserId), {
        unreadForAdmin: 0,
      }, { merge: true });
    }

    if (unseenMessages.length > 0) {
      void Promise.all(
        unseenMessages.map((message) =>
            setDoc(
            doc(getMessagesCollection(db, companyId, selectedUserId), message.id),
            { seen: true },
            { merge: true }
          )
        )
      );
    }
  }, [activeConversation?.unreadForAdmin, companyId, messages, selectedUserId]);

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

  // Decline a join request: the company's copy goes, the customer's copy says why.
  const declineMember = async (member: MembershipRecord) => {
    if (!companyId) return;
    setActionError("");
    try {
      await deleteDoc(getMembershipRef(db, companyId, member.userId));
      await setDoc(getUserMembershipRef(db, member.userId, companyId), {
        ...member,
        status: "declined",
        updatedAt: serverTimestamp(),
      }, { merge: true });
    } catch (error) {
      console.error("Decline failed:", error);
      setActionError("Couldn't decline that request. Try again.");
    }
  };

  // Remove an approved customer. Their chat history stays, but they lose access until approved again.
  const removeMember = async (userId: string) => {
    if (!companyId) return;
    const member = approvedMembers.find((item) => item.userId === userId);
    if (!member) return;
    setActionError("");
    try {
      await deleteDoc(getMembershipRef(db, companyId, userId));
      await setDoc(getUserMembershipRef(db, userId, companyId), {
        ...member,
        status: "removed",
        updatedAt: serverTimestamp(),
      }, { merge: true });
      setConfirmRemoveFor(null);
      setSelectedUserId(null);
    } catch (error) {
      console.error("Remove failed:", error);
      setActionError("Couldn't remove this customer. Try again.");
    }
  };

  const inviteLink = typeof window !== "undefined" && companyId ? `${window.location.origin}/join/${companyId}` : "";

  const copyInviteLink = async () => {
    if (!inviteLink) return;
    try {
      if (navigator.share && window.matchMedia("(pointer: coarse)").matches) {
        await navigator.share({ title: `Chat with ${companyName}`, url: inviteLink });
      } else {
        await navigator.clipboard.writeText(inviteLink);
        setInviteCopied(true);
        setTimeout(() => setInviteCopied(false), 2000);
      }
    } catch {
      // Share sheet closed, or clipboard blocked: nothing to do.
    }
  };

  const handleAdminTyping = async (text: string) => {
    setNewMessage(text);

    if (!companyId || !selectedUserId || !adminProfile) return;

    const typingRef = getTypingRef(db, companyId, selectedUserId, "admin");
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
    const chatUserId = selectedUserId;
    // Clear the composer right away so the next message can be typed (or an image
    // picked) while this one uploads; it is put back if sending fails.
    setNewMessage("");
    setAttachment(null);

    try {
      isTypingRef.current = false;
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      void setDoc(getTypingRef(db, companyId, selectedUserId, "admin"), {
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
        getMessagesCollection(db, companyId, selectedUserId),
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
    } catch (error) {
      console.error("Send failed:", error);
      setSendError("Your message wasn't sent. Check your connection and try again.");
      setNewMessage((current) => current || trimmedMessage);
      if (fileToSend) setAttachment((current) => current ?? { file: fileToSend, userId: chatUserId });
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
            <button
              type="button"
              onClick={() => void copyInviteLink()}
              className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
              title={inviteLink}
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 010 5.656l-3 3a4 4 0 01-5.656-5.656l1.5-1.5m6.656-1.5a4 4 0 015.656 0 4 4 0 010 5.656l-1.5 1.5m-6.656-6.656l3-3" /></svg>
              {inviteCopied ? "Invite link copied" : "Share invite link"}
            </button>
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
            {actionError && !selectedUserId && (
              <p role="alert" className="text-xs text-red-600 dark:text-red-400">{actionError}</p>
            )}
            {pendingMembers.map((member) => (
              <div key={member.userId} className="rounded-xl border border-amber-100 dark:border-amber-900/30 bg-amber-50/70 dark:bg-amber-900/10 p-3">
                <p className="text-sm font-semibold text-gray-800 dark:text-gray-200 truncate">{customerName(member)}</p>
                {customerProfiles[member.userId]?.displayName && (
                  <p className="text-xs text-gray-500 dark:text-gray-400 truncate mt-0.5">{member.userEmail}</p>
                )}
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    onClick={() => void approveMember(member)}
                    className="flex-1 px-3 py-2 bg-indigo-600 text-white rounded-lg text-sm font-semibold hover:bg-indigo-700 transition"
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => void declineMember(member)}
                    className="flex-1 px-3 py-2 rounded-lg text-sm font-semibold text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-slate-700 hover:bg-gray-100 dark:hover:bg-slate-800 transition"
                  >
                    Decline
                  </button>
                </div>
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
            const lastAt = member.conversation?.lastMessageAt?.toDate?.();

            return (
              <button
                key={member.userId}
                type="button"
                onClick={() => {
                  setSelectedUserId(member.userId);
                  setActionError("");
                  if (isPhoneWidth()) setIsSidebarOpen(false);
                }}
                className={`w-full text-left cursor-pointer px-4 py-3 rounded-xl flex justify-between items-start gap-2 transition-all duration-200 border-l-4 ${
                  isSelected
                    ? "bg-indigo-50 border-indigo-500 dark:bg-indigo-900/20 dark:border-indigo-400 shadow-sm"
                    : unreadCount > 0
                    ? "bg-white border-transparent hover:bg-gray-50 dark:bg-slate-800 dark:hover:bg-slate-800/80"
                    : "bg-transparent border-transparent hover:bg-gray-50 dark:hover:bg-slate-800/50"
                }`}
              >
                <div className="min-w-0 pr-2 flex-1">
                  <p className={`text-sm truncate ${isSelected ? "font-semibold text-indigo-900 dark:text-indigo-200" : "font-medium text-gray-700 dark:text-gray-300"} ${unreadCount > 0 ? "font-bold" : ""}`}>
                    {customerName(member)}
                  </p>
                  <p className={`text-xs truncate mt-1 ${unreadCount > 0 ? "text-gray-800 dark:text-gray-200 font-medium" : "text-gray-500 dark:text-gray-400"}`}>
                    {member.conversation?.lastMessageText
                      ? `${member.conversation.lastSenderRole === "admin" ? "You: " : ""}${member.conversation.lastMessageText}`
                      : "No messages yet"}
                  </p>
                </div>

                <div className="flex flex-col items-end gap-1.5 shrink-0">
                  {lastAt && (
                    <span className={`text-[11px] ${unreadCount > 0 ? "text-emerald-600 dark:text-emerald-400 font-semibold" : "text-gray-400"}`}>
                      {formatListTime(lastAt)}
                    </span>
                  )}
                  {unreadCount > 0 && (
                    <span className="bg-emerald-500 text-white text-xs font-bold min-w-5 h-5 px-1.5 flex items-center justify-center rounded-full shadow-sm">
                      {unreadCount > 9 ? "9+" : unreadCount}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {user && <NotificationPrompt userId={user.uid} />}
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
              <button
                type="button"
                onClick={() => {
                  setActionError("");
                  setConfirmRemoveFor((open) => (open === selectedUserId ? null : selectedUserId));
                }}
                className="shrink-0 p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-colors"
                title="Remove customer"
                aria-label="Remove customer"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7a4 4 0 11-8 0 4 4 0 018 0zM9 14a6 6 0 00-6 6v1h12v-1a6 6 0 00-6-6zM21 12h-6" /></svg>
              </button>
            </div>

            {confirmRemoveFor === selectedUserId && (
              <div className="px-4 md:px-8 py-3 bg-red-50 dark:bg-red-900/20 border-b border-red-100 dark:border-red-900/40 flex flex-wrap items-center gap-3 text-sm">
                <p className="text-red-800 dark:text-red-200 flex-1 min-w-[12rem]">
                  Remove this customer from {companyName}? They lose access to this chat until they ask to join again and you approve them.
                </p>
                <button
                  type="button"
                  onClick={() => void removeMember(selectedUserId)}
                  className="px-3 py-1.5 bg-red-600 text-white rounded-lg text-xs font-semibold hover:bg-red-700"
                >
                  Remove
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmRemoveFor(null)}
                  className="px-3 py-1.5 text-xs font-medium text-gray-600 dark:text-gray-300 hover:underline"
                >
                  Cancel
                </button>
                {actionError && <p role="alert" className="w-full text-xs text-red-600 dark:text-red-400">{actionError}</p>}
              </div>
            )}

            {isUserTyping && (
              <div className="w-full px-4 md:px-8 py-2 bg-indigo-50/80 dark:bg-indigo-900/20 backdrop-blur-sm border-b border-indigo-100 dark:border-indigo-900/30 text-xs text-indigo-700 dark:text-indigo-300 flex items-center space-x-2 z-0 animate-fade-in-up">
                <span className="font-medium animate-pulse">Customer is typing...</span>
              </div>
            )}

            <ChatMessages
              messages={messages}
              myRole="admin"
              currentUserId={user?.uid ?? ""}
              chatKey={selectedUserId}
              emptyText="No messages yet. Say hello to start the conversation."
            />

            <ChatComposer
              value={newMessage}
              onChange={(text) => void handleAdminTyping(text)}
              onSend={() => void sendMessage()}
              file={imageFile}
              onFiles={handleFileUpload}
              onRemoveFile={() => setAttachment(null)}
              isSending={isSending}
              placeholder={`Reply as ${companyName}...`}
              error={sendError}
            />
          </>
        )}
      </div>

      <audio ref={audioRef} src="/notifications.wav" preload="auto" />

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
