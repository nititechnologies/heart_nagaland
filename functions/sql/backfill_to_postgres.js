/**
 * Backfills all Firestore collections into Supabase PostgreSQL.
 *
 * Usage:
 *   GOOGLE_APPLICATION_CREDENTIALS=/path/to/sa.json SUPABASE_DATABASE_URL=... node sql/backfill_to_postgres.js
 */

const admin = require('firebase-admin');
const {
  getPool,
  batchUpsert,
  mapCollegeRow,
  mapUserRow,
  mapAttendanceRow,
  mapTicketRow,
  mapProjectRow,
  mapEventRow,
  mapLeaveRow,
  mapCircularRow,
  mapEnrollmentRow,
} = require('./sync_helpers');

if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.applicationDefault(),
  });
}

const db = admin.firestore();

const COLLECTIONS = [
  {
    fsName: 'colleges',
    pgTable: 'colleges',
    columns: ['id', 'name', 'district', 'code', 'latitude', 'longitude', 'max_distance', 'projects_count', 'raw'],
    jsonCols: ['raw'],
    mapper: mapCollegeRow,
  },
  {
    fsName: 'users',
    pgTable: 'users',
    columns: ['id', 'name', 'email', 'role', 'college_id', 'college_name', 'district', 'phone', 'active', 'profile_completed', 'face_registered', 'photo_url', 'face_image_url', 'created_on', 'raw'],
    jsonCols: ['raw'],
    mapper: mapUserRow,
  },
  {
    fsName: 'attendance',
    pgTable: 'attendance',
    columns: ['id', 'user_id', 'user_name', 'college_id', 'college_name', 'date', 'timestamp_iso', 'checkin_time', 'checkout_time', 'working_hours', 'method', 'similarity', 'latitude', 'longitude', 'auto_checked_out', 'events', 'raw'],
    jsonCols: ['events', 'raw'],
    mapper: mapAttendanceRow,
  },
  {
    fsName: 'tickets',
    pgTable: 'tickets',
    columns: ['id', 'user_id', 'user_name', 'user_email', 'user_phone', 'college_id', 'college_name', 'issue_type', 'status', 'subject', 'description', 'date_raised', 'date_closed', 'raw'],
    jsonCols: ['raw'],
    mapper: mapTicketRow,
  },
  {
    fsName: 'projects',
    pgTable: 'projects',
    columns: ['id', 'name', 'college_id', 'college_name', 'status', 'submissions_count', 'raw'],
    jsonCols: ['raw'],
    mapper: mapProjectRow,
  },
  {
    fsName: 'events',
    pgTable: 'events',
    columns: ['id', 'title', 'college_id', 'status', 'start_date', 'end_date', 'raw'],
    jsonCols: ['raw'],
    mapper: mapEventRow,
  },
  {
    fsName: 'leaves',
    pgTable: 'leaves',
    columns: ['id', 'user_id', 'college_id', 'status', 'type', 'start_date', 'end_date', 'raw'],
    jsonCols: ['raw'],
    mapper: mapLeaveRow,
  },
  {
    fsName: 'circulars',
    pgTable: 'circulars',
    columns: ['id', 'title', 'status', 'created_at', 'raw'],
    jsonCols: ['raw'],
    mapper: mapCircularRow,
  },
  {
    fsName: 'enrollmentData',
    pgTable: 'enrollment_data',
    columns: ['id', 'college_id', 'college_name', 'status', 'submitted_at', 'raw'],
    jsonCols: ['raw'],
    mapper: mapEnrollmentRow,
  },
];

async function main() {
  const pool = getPool();
  const client = await pool.connect();

  try {
    for (const cfg of COLLECTIONS) {
      const snap = await db.collection(cfg.fsName).get();
      const rows = snap.docs.map((d) => cfg.mapper(d.id, d.data()));
      await batchUpsert(client, cfg.pgTable, cfg.columns, rows, cfg.jsonCols);
      console.log(`${cfg.fsName} -> ${cfg.pgTable}: ${rows.length} row(s) upserted`);
    }
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error('Postgres backfill failed:', err);
  process.exit(1);
});
