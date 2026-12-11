// Sends a push notification when a new chat message is written.
// Customer writes -> every admin of that company with a push token.
// Admin writes    -> the customer.
// Needs the Firebase Blaze (pay as you go) plan to deploy.

const { onDocumentCreated } = require("firebase-functions/v2/firestore");
const { logger } = require("firebase-functions");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const { getMessaging } = require("firebase-admin/messaging");

initializeApp();
const db = getFirestore();

const LEGACY_COMPANY_ID = "dologaming";
const APP_URL = process.env.APP_URL || "";

const DEAD_TOKEN_ERRORS = new Set([
  "messaging/registration-token-not-registered",
  "messaging/invalid-registration-token",
  "messaging/invalid-argument",
]);

const preview = (message) => {
  const text = (message.text || "").trim();
  if (text) return text.length > 120 ? `${text.slice(0, 117)}...` : text;
  return message.imageUrl ? "Sent an image" : "New message";
};

const tokensFor = async (userIds) => {
  const snaps = await Promise.all(userIds.map((id) => db.doc(`users/${id}`).get()));
  return snaps
    .filter((snap) => snap.exists && snap.get("fcmToken"))
    .map((snap) => ({ userId: snap.id, token: snap.get("fcmToken") }));
};

const companyAdminIds = async (companyId) => {
  const admins = await db
    .collection("users")
    .where("role", "==", "admin")
    .where("companyId", "==", companyId)
    .get();
  return admins.docs.map((doc) => doc.id);
};

const send = async (recipients, title, body, path) => {
  if (recipients.length === 0) return;

  const link = APP_URL ? `${APP_URL}${path}` : path;
  const response = await getMessaging().sendEach(
    recipients.map(({ token }) => ({
      token,
      notification: { title, body },
      data: { title, body, link },
      ...(APP_URL ? { webpush: { fcmOptions: { link } } } : {}),
    }))
  );

  // Remove tokens that no longer work (uninstalled, permission revoked, etc.).
  await Promise.all(
    response.responses.map((result, index) => {
      if (result.success || !DEAD_TOKEN_ERRORS.has(result.error?.code)) return null;
      return db.doc(`users/${recipients[index].userId}`).update({ fcmToken: FieldValue.delete() });
    })
  );

  logger.info("Chat push sent", { sent: response.successCount, failed: response.failureCount });
};

const notify = async ({ companyId, userId, message }) => {
  if (message.senderRole === "admin") {
    const companySnap = await db.doc(`companies/${companyId}`).get();
    const companyName = companySnap.get("name") || "Support";
    await send(await tokensFor([userId]), companyName, preview(message), "/dashboard");
    return;
  }

  if (message.senderRole === "user") {
    const title = message.senderLabel || "New customer message";
    await send(await tokensFor(await companyAdminIds(companyId)), title, preview(message), "/admin/dashboard");
  }
};

exports.sendChatPush = onDocumentCreated(
  "companies/{companyId}/conversations/{userId}/messages/{messageId}",
  async (event) => {
    if (!event.data) return;
    await notify({ ...event.params, message: event.data.data() });
  }
);

exports.sendLegacyChatPush = onDocumentCreated(
  "chats/{userId}/messages/{messageId}",
  async (event) => {
    if (!event.data) return;
    await notify({ companyId: LEGACY_COMPANY_ID, userId: event.params.userId, message: event.data.data() });
  }
);
