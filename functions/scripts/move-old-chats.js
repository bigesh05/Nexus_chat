// One-off: copies chats from the old top-level `chats/{uid}` collection (from
// before the app had companies) into a company: companies/{companyId}/...
// Each customer becomes an approved member of that company.
//
// Safe by default: without --apply it only prints what it would do.
// It never deletes anything; the old chats stay where they are.
//
// Run from the functions folder:
//   gcloud auth application-default login                      (once)
//   node scripts/move-old-chats.js --company=<companyId>          (dry run)
//   node scripts/move-old-chats.js --company=<companyId> --apply

const { initializeApp } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");

const PROJECT_ID = process.env.GCLOUD_PROJECT || "dologaming-4278e";
const companyArg = process.argv.find((arg) => arg.startsWith("--company="));
const COMPANY_ID = companyArg ? companyArg.slice("--company=".length).trim() : "";
const apply = process.argv.includes("--apply");

if (!COMPANY_ID) {
  console.error("Usage: node scripts/move-old-chats.js --company=<companyId> [--apply]");
  process.exit(1);
}

initializeApp({ projectId: PROJECT_ID });
const db = getFirestore();

const main = async () => {
  console.log(`${apply ? "APPLYING" : "DRY RUN"} on project ${PROJECT_ID}`);

  // The company must already exist (create it in the Firebase console first).
  const companySnap = await db.doc(`companies/${COMPANY_ID}`).get();
  if (!companySnap.exists) {
    console.error(`companies/${COMPANY_ID} does not exist. Create the company first, then run this again.`);
    process.exit(1);
  }
  const COMPANY_NAME = companySnap.get("name") || COMPANY_ID;
  console.log(`Target company: ${COMPANY_NAME} (${COMPANY_ID})`);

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
