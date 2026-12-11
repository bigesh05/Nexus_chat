import type { Firestore, Timestamp } from "firebase/firestore";
import { collection, doc } from "firebase/firestore";

// Must match the limit in storage.rules.
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

// Storage path for an image in one customer's conversation with a company.
export const getChatImagePath = (companyId: string, userId: string, fileName: string) =>
  `company_chat_images/${companyId}/${userId}/${Date.now()}_${fileName.replace(/[^a-zA-Z0-9._-]/g, "_")}`;

// declined / removed only ever appear on the customer's own copy (users/{uid}/memberships);
// the company's copy is deleted at the same time.
export type MembershipStatus = "pending" | "approved" | "declined" | "removed";

export type AppUserProfile = {
  email?: string | null;
  role?: "admin" | "user";
  companyId?: string;
  companyName?: string;
  displayName?: string;
  phone?: string;
  about?: string;
  online?: boolean;
  lastSeen?: Timestamp;
};

export type CompanyRecord = {
  companyId?: string;
  name: string;
  description?: string;
  website?: string;
  supportEmail?: string;
  phone?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
  updatedBy?: string;
};

// Fields a company admin may edit on companies/{companyId}. Must match firestore.rules.
export const EDITABLE_COMPANY_FIELDS = ["name", "description", "website", "supportEmail", "phone"] as const;

// Fields anyone may edit on their own users/{uid} profile from the profile screen.
export const EDITABLE_PROFILE_FIELDS = ["displayName", "phone", "about"] as const;

export type MembershipRecord = {
  companyId: string;
  companyName: string;
  userId: string;
  userEmail: string;
  status: MembershipStatus;
  requestedAt?: Timestamp;
  approvedAt?: Timestamp;
  updatedAt?: Timestamp;
};

export type ConversationRecord = {
  companyId: string;
  companyName: string;
  userId: string;
  userEmail: string;
  lastMessageAt?: Timestamp;
  lastMessageText?: string;
  lastSenderRole?: "admin" | "user";
  unreadForAdmin?: number;
  unreadForUser?: number;
};

export type ChatMessageRecord = {
  id: string;
  text?: string;
  senderId?: string;
  senderRole?: "admin" | "user";
  senderLabel?: string;
  createdAt?: Timestamp;
  seen?: boolean;
  imageUrl?: string | null;
};

export const getCompanyRef = (db: Firestore, companyId: string) =>
  doc(db, "companies", companyId);

export const getMembershipRef = (db: Firestore, companyId: string, userId: string) =>
  doc(db, "companies", companyId, "memberships", userId);

export const getUserMembershipRef = (db: Firestore, userId: string, companyId: string) =>
  doc(db, "users", userId, "memberships", companyId);

export const getConversationRef = (db: Firestore, companyId: string, userId: string) =>
  doc(db, "companies", companyId, "conversations", userId);

export const getMessagesCollection = (db: Firestore, companyId: string, userId: string) =>
  collection(db, "companies", companyId, "conversations", userId, "messages");

export const getTypingRef = (db: Firestore, companyId: string, userId: string, actor: "admin" | "user") =>
  doc(db, "companies", companyId, "conversations", userId, "typing", actor);
