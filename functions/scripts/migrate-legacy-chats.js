// Copies the old Dologaming chats (chats/{uid}) into the company layout
// (companies/dologaming/...), so every chat works the same way.
//
// Safe by default: without --apply it only prints what it would do.
// It never deletes anything; the old chats stay where they are.
//
// Run from the functions folder:
//   gcloud auth application-default login      (once)
//   node scripts/migrate-legacy-chats.js        (dry run)
//   node scripts/migrate-legacy-chats.js --apply

const { initializeApp } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");

const PROJECT_ID = process.env.GCLOUD_PROJECT || "dologaming-4278e";
const COMPANY_ID = "dologaming";
const COMPANY_NAME = "Dologaming";
const apply = process.argv.includes("--apply");

initializeApp({ projectId: PROJECT_ID });
const db = getFirestore();

const main = async () => {
  console.log(`${apply ? "APPLYING" : "DRY RUN"} on project ${PROJECT_ID}`);

  const company = db.doc(`companies/${COMPANY_ID}`);
  if (!(await company.get()).exists) {
    console.log(`companies/${COMPANY_ID} does not exist yet; it will be created.`);
    if (apply) await company.set({ companyId: COMPANY_ID, name: COMPANY_NAME, createdAt: FieldValue.serverTimestamp() });
  }

  // listDocuments also finds chats/{uid} that only exist as a parent of messages.
  const chatRefs = await db.collection("chats").listDocuments();
  let totalMessages = 0;

  for (const chatRef of chatRefs) {
    const userId = chatRef.id;
    const userSnap = await db.doc(`users/${userId}`).get();
    const userEmail = userSnap.get("email") || "Unknown user";
    // No orderBy: it would skip old messages that have no createdAt.
    const messages = await chatRef.collection("messages").get();
    totalMessages += messages.size;

    const sorted = [...messages.docs].sort(
      (a, b) => (a.get("createdAt")?.toMillis?.() ?? 0) - (b.get("createdAt")?.toMillis?.() ?? 0)
    );
    const last = sorted.at(-1)?.data();
    console.log(`- ${userEmail} (${userId}): ${messages.size} messages`);
    if (!apply) continue;

    const membership = {
      companyId: COMPANY_ID,
      companyName: COMPANY_NAME,
      userId,
      userEmail,
      status: "approved",
      approvedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    };
    const conversationRef = db.doc(`companies/${COMPANY_ID}/conversations/${userId}`);

    let batch = db.batch();
    let ops = 0;
    const flush = async () => {
      if (ops === 0) return;
      await batch.commit();
      batch = db.batch();
      ops = 0;
    };

    batch.set(db.doc(`companies/${COMPANY_ID}/memberships/${userId}`), membership, { merge: true });
    batch.set(db.doc(`users/${userId}/memberships/${COMPANY_ID}`), membership, { merge: true });
    batch.set(conversationRef, {
      companyId: COMPANY_ID,
      companyName: COMPANY_NAME,
      userId,
      userEmail,
      lastMessageAt: last?.createdAt ?? null,
      lastMessageText: last ? (last.text || (last.imageUrl ? "Sent an image" : "")) : "",
      lastSenderRole: last?.senderRole ?? null,
      unreadForAdmin: messages.docs.filter((m) => m.get("senderRole") === "user" && !m.get("seen")).length,
      unreadForUser: messages.docs.filter((m) => m.get("senderRole") === "admin" && !m.get("seen")).length,
    }, { merge: true });
    ops += 3;

    for (const message of messages.docs) {
      // Same message ID, so running the script twice doesn't duplicate anything.
      batch.set(conversationRef.collection("messages").doc(message.id), message.data());
      ops += 1;
      if (ops >= 450) await flush();
    }
    await flush();
  }

  console.log(`${chatRefs.length} chats, ${totalMessages} messages ${apply ? "copied" : "would be copied"}.`);
};

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
