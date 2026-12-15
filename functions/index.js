const { onDocumentCreated, onDocumentWritten } = require("firebase-functions/v2/firestore");
const { defineSecret } = require("firebase-functions/params");
const admin = require("firebase-admin");
const {
  getPool,
  batchUpsert,
  deleteById,
  mapCollegeRow,
  mapUserRow,
  mapAttendanceRow,
  mapTicketRow,
  mapProjectRow,
  mapEventRow,
  mapLeaveRow,
  mapCircularRow,
  mapEnrollmentRow,
} = require("./sql/sync_helpers");

const supabaseDatabaseUrl = defineSecret("SUPABASE_DATABASE_URL");

admin.initializeApp();

const db = admin.firestore();
const messaging = admin.messaging();

exports.sendNotificationPush = onDocumentCreated(
  {
    document: "notifications/{notificationId}",
    region: "us-central1",
  },
  async (event) => {
    const snapshot = event.data;
    if (!snapshot) return;

    const notification = snapshot.data() || {};
    const notificationId = event.params.notificationId;
    const recipientIds = collectRecipientIds(notification);
    if (recipientIds.length === 0) {
      await snapshot.ref.set(
        {
          pushStatus: "skipped_no_recipients",
          pushCheckedAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true },
      );
      return;
    }

    const tokens = await getRecipientTokens(recipientIds);
    if (tokens.length === 0) {
      await snapshot.ref.set(
        {
          pushStatus: "skipped_no_tokens",
          pushCheckedAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true },
      );
      return;
    }

    const title = cleanText(notification.title) || titleForType(notification.type);
    const body =
      cleanText(notification.message) ||
      cleanText(notification.body) ||
      cleanText(notification.subtitle) ||
      "";
    const type = cleanText(notification.type) || "push";
    const data = stringifyData({
      id: notificationId,
      type,
      title,
      message: body,
      circularId: notification.circularId || notification.circular_id,
      eventId: notification.eventId || notification.event_id,
    });

    let successCount = 0;
    let failureCount = 0;
    for (const tokenBatch of chunk(tokens, 500)) {
      const response = await messaging.sendEachForMulticast({
        tokens: tokenBatch,
        notification: { title, body },
        data,
        android: {
          priority: "high",
          notification: {
            channelId: "heart_notifications",
            sound: "default",
            clickAction: "FLUTTER_NOTIFICATION_CLICK",
          },
        },
        apns: {
          payload: {
            aps: {
              sound: "default",
              category: "mark_read_category",
            },
          },
        },
      });
      successCount += response.successCount;
      failureCount += response.failureCount;
    }

    await snapshot.ref.set(
      {
        pushStatus: failureCount === 0 ? "sent" : "sent_with_failures",
        pushSentAt: admin.firestore.FieldValue.serverTimestamp(),
        pushSuccessCount: successCount,
        pushFailureCount: failureCount,
      },
      { merge: true },
    );
  },
);

exports.onCircularCreated = onDocumentCreated(
  {
    document: "circulars/{circularId}",
    region: "us-central1",
  },
  async (event) => {
    const snapshot = event.data;
    if (!snapshot) return;

    const circular = snapshot.data() || {};
    const circularId = event.params.circularId;
    const recipientIds = collectRecipientIds(circular);
    if (recipientIds.length === 0) return;

    const tokens = await getRecipientTokens(recipientIds);
    if (tokens.length === 0) return;

    const title = cleanText(circular.title) || "New Circular";
    const body =
      cleanText(circular.message) ||
      cleanText(circular.description) ||
      "";
    const data = stringifyData({
      id: circularId,
      type: "circular",
      title,
      message: body,
      circularId,
    });

    for (const tokenBatch of chunk(tokens, 500)) {
      await messaging.sendEachForMulticast({
        tokens: tokenBatch,
        notification: { title, body },
        data,
        android: {
          priority: "high",
          notification: {
            channelId: "heart_notifications",
            sound: "default",
            clickAction: "FLUTTER_NOTIFICATION_CLICK",
          },
        },
        apns: {
          payload: {
            aps: {
              sound: "default",
              category: "mark_read_category",
            },
          },
        },
      });
    }
  },
);

function collectRecipientIds(notification) {
  const ids = new Set();
  const recipients = notification.recipients;
  if (Array.isArray(recipients)) {
    for (const id of recipients) {
      if (typeof id === "string" && id.trim()) ids.add(id.trim());
    }
  }
  const recipientId = notification.recipientId;
  if (typeof recipientId === "string" && recipientId.trim()) {
    ids.add(recipientId.trim());
  }
  return [...ids];
}

async function getRecipientTokens(userIds) {
  const tokens = new Set();
  for (const idBatch of chunk(userIds, 300)) {
    const refs = idBatch.map((id) => db.collection("users").doc(id));
    const docs = await db.getAll(...refs);
    for (const doc of docs) {
      if (!doc.exists) continue;
      const data = doc.data() || {};
      if (typeof data.fcmToken === "string" && data.fcmToken.trim()) {
        tokens.add(data.fcmToken.trim());
      }
      if (Array.isArray(data.fcmTokens)) {
        for (const token of data.fcmTokens) {
          if (typeof token === "string" && token.trim()) {
            tokens.add(token.trim());
          }
        }
      }
    }
  }
  return [...tokens];
}

function stringifyData(data) {
  return Object.fromEntries(
    Object.entries(data)
      .filter(([, value]) => value !== undefined && value !== null)
      .map(([key, value]) => [key, String(value)]),
  );
}

function titleForType(type) {
  switch (cleanText(type).toLowerCase()) {
    case "circular":
      return "New Circular";
    case "event":
      return "New Event";
    case "invitation":
      return "New Invitation";
    default:
      return "New Notification";
  }
}

function cleanText(value) {
  return typeof value === "string" ? value.trim() : "";
}

function chunk(items, size) {
  const chunks = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

function createPostgresSyncTrigger({ collection, pgTable, columns, jsonCols = ["raw"], mapper }) {
  return onDocumentWritten(
    {
      document: `${collection}/{docId}`,
      region: "us-central1",
      secrets: [supabaseDatabaseUrl],
    },
    async (event) => {
      const connStr = supabaseDatabaseUrl.value() || process.env.SUPABASE_DATABASE_URL;
      if (!connStr) return;

      const docId = event.params.docId;
      const afterSnap = event.data && event.data.after;
      const pool = getPool(connStr);
      const client = await pool.connect();

      try {
        if (!afterSnap || !afterSnap.exists) {
          await deleteById(client, pgTable, docId);
        } else {
          const row = mapper(docId, afterSnap.data() || {});
          await batchUpsert(client, pgTable, columns, [row], jsonCols);
        }
      } finally {
        client.release();
      }
    },
  );
}

exports.syncCollegesToPostgres = createPostgresSyncTrigger({
  collection: "colleges",
  pgTable: "colleges",
  columns: ["id", "name", "district", "code", "latitude", "longitude", "max_distance", "projects_count", "raw"],
  mapper: mapCollegeRow,
});

exports.syncUsersToPostgres = createPostgresSyncTrigger({
  collection: "users",
  pgTable: "users",
  columns: ["id", "name", "email", "role", "college_id", "college_name", "district", "phone", "active", "profile_completed", "face_registered", "photo_url", "face_image_url", "created_on", "raw"],
  mapper: mapUserRow,
});

exports.syncAttendanceToPostgres = createPostgresSyncTrigger({
  collection: "attendance",
  pgTable: "attendance",
  columns: ["id", "user_id", "user_name", "college_id", "college_name", "date", "timestamp_iso", "checkin_time", "checkout_time", "working_hours", "method", "similarity", "latitude", "longitude", "auto_checked_out", "events", "raw"],
  jsonCols: ["events", "raw"],
  mapper: mapAttendanceRow,
});

exports.syncTicketsToPostgres = createPostgresSyncTrigger({
  collection: "tickets",
  pgTable: "tickets",
  columns: ["id", "user_id", "user_name", "user_email", "user_phone", "college_id", "college_name", "issue_type", "status", "subject", "description", "date_raised", "date_closed", "raw"],
  mapper: mapTicketRow,
});

exports.syncProjectsToPostgres = createPostgresSyncTrigger({
  collection: "projects",
  pgTable: "projects",
  columns: ["id", "name", "college_id", "college_name", "status", "submissions_count", "raw"],
  mapper: mapProjectRow,
});

exports.syncEventsToPostgres = createPostgresSyncTrigger({
  collection: "events",
  pgTable: "events",
  columns: ["id", "title", "college_id", "status", "start_date", "end_date", "raw"],
  mapper: mapEventRow,
});

exports.syncLeavesToPostgres = createPostgresSyncTrigger({
  collection: "leaves",
  pgTable: "leaves",
  columns: ["id", "user_id", "college_id", "status", "type", "start_date", "end_date", "raw"],
  mapper: mapLeaveRow,
});

exports.syncCircularsToPostgres = createPostgresSyncTrigger({
  collection: "circulars",
  pgTable: "circulars",
  columns: ["id", "title", "status", "created_at", "raw"],
  mapper: mapCircularRow,
});

exports.syncEnrollmentToPostgres = createPostgresSyncTrigger({
  collection: "enrollmentData",
  pgTable: "enrollment_data",
  columns: ["id", "college_id", "college_name", "status", "submitted_at", "raw"],
  mapper: mapEnrollmentRow,
});
