const { Pool } = require('pg');

let pool = null;

function getPool(connectionString) {
  const url = connectionString || process.env.SUPABASE_DATABASE_URL || process.env.DATABASE_URL;
  if (!url) {
    throw new Error('Missing SUPABASE_DATABASE_URL / DATABASE_URL');
  }
  if (!pool) {
    pool = new Pool({
      connectionString: url,
      ssl: { rejectUnauthorized: false },
      max: 10,
    });
  }
  return pool;
}

function serializeFirestoreValue(val) {
  if (val === null || val === undefined) return null;
  if (typeof val.toDate === 'function') {
    return val.toDate().toISOString();
  }
  if (val instanceof Date) {
    return val.toISOString();
  }
  if (Array.isArray(val)) {
    return val.map(serializeFirestoreValue);
  }
  if (typeof val === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) {
        out[k] = serializeFirestoreValue(v);
      }
    }
    return out;
  }
  return val;
}

function toIsoString(val) {
  if (!val) return null;
  if (typeof val.toDate === 'function') return val.toDate().toISOString();
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'object' && typeof val.seconds === 'number') {
    return new Date(val.seconds * 1000).toISOString();
  }
  const s = String(val).trim();
  if (!s) return null;
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d.toISOString();
}

function toNum(val, fallback = 0) {
  if (typeof val === 'number' && !isNaN(val)) return val;
  const n = Number(val);
  return isNaN(n) ? fallback : n;
}

function toNullableNum(val) {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return isNaN(n) ? null : n;
}

function mapCollegeRow(id, rawData) {
  const data = serializeFirestoreValue(rawData) || {};
  return {
    id,
    name: data.name || 'Unknown College',
    district: data.district || '',
    code: data.code || '',
    latitude: toNullableNum(data.latitude),
    longitude: toNullableNum(data.longitude),
    max_distance: toNullableNum(data.maxDistance),
    projects_count: toNum(data.projectsCount, 0),
    raw: JSON.stringify(data),
  };
}

function mapUserRow(id, rawData) {
  const data = serializeFirestoreValue(rawData) || {};
  const name = data.name || `${data.firstName || ''} ${data.lastName || ''}`.trim() || 'Unknown';
  const collegeId = data.collegeId || (typeof data.college === 'string' ? data.college : '') || '';
  return {
    id,
    name,
    email: data.email || '',
    role: data.role || '',
    college_id: String(collegeId),
    college_name: data.collegeName || '',
    district: data.district || '',
    phone: data.phoneNumber || data.phone || '',
    active: data.active !== false && String(data.status || '').toLowerCase() !== 'inactive',
    profile_completed: Boolean(data.profileCompleted),
    face_registered: Boolean(data.faceRegistered),
    photo_url: data.photoUrl || null,
    face_image_url: data.faceImageUrl || data.face_image_url || null,
    created_on: toIsoString(data.createdOn || data.createdAt) || '',
    raw: JSON.stringify(data),
  };
}

function mapAttendanceRow(id, rawData) {
  const data = serializeFirestoreValue(rawData) || {};
  const events = Array.isArray(data.events) ? data.events : [];
  const checkInTimes = events
    .filter((e) => e && ['check_in', 'check-in', 'checkIn'].includes(e.type))
    .map((e) => e.time || e.checkInTime)
    .filter(Boolean);
  const checkOutTimes = events
    .filter((e) => e && ['check_out', 'check-out', 'checkout', 'checkOut'].includes(e.type))
    .map((e) => e.time || e.checkoutTime)
    .filter(Boolean);

  let workingHours = toNum(data.workingHours, 0);
  if (workingHours === 0 && checkInTimes.length > 0 && checkOutTimes.length > 0) {
    let ci = 0;
    let co = 0;
    while (ci < checkInTimes.length && co < checkOutTimes.length) {
      const t1 = new Date(checkInTimes[ci]).getTime();
      const t2 = new Date(checkOutTimes[co]).getTime();
      if (!isNaN(t1) && !isNaN(t2) && t2 >= t1) {
        workingHours += (t2 - t1) / 3600000;
        ci++;
        co++;
      } else if (t2 < t1) {
        co++;
      } else {
        ci++;
      }
    }
  }

  const tsIso = toIsoString(data.timestamp) || (events[0] && toIsoString(events[0].time)) || toIsoString(data.createdAt) || '';
  const dateStr = (data.date || tsIso || '').slice(0, 10);

  return {
    id,
    user_id: String(data.userId || data.user_id || data.personId || data.teacher_id || data.employeeId || 'unknown'),
    user_name: String(data.userName || data.user_name || data.personName || data.teacher_name || 'Unknown'),
    college_id: String(data.collegeId || ''),
    college_name: String(data.collegeName || data.college_name || ''),
    date: dateStr,
    timestamp_iso: tsIso,
    checkin_time: checkInTimes[0] || toIsoString(data.checkInTime || data.checkinTime),
    checkout_time: checkOutTimes[checkOutTimes.length - 1] || toIsoString(data.checkoutTime),
    working_hours: workingHours,
    method: String(data.method || 'Face Recognition'),
    similarity: toNum(data.similarity ?? data.confidence, 0),
    latitude: toNullableNum(data.latitude),
    longitude: toNullableNum(data.longitude),
    auto_checked_out: Boolean(data.autoCheckedOut),
    events: JSON.stringify(events),
    raw: JSON.stringify(data),
  };
}

function mapTicketRow(id, rawData) {
  const data = serializeFirestoreValue(rawData) || {};
  const created = toIsoString(data.createdAt);
  const closed = toIsoString(data.dateClosed);
  return {
    id,
    user_id: String(data.userId || ''),
    user_name: String(data.userName || data.name || 'Unknown'),
    user_email: String(data.userEmail || data.email || ''),
    user_phone: String(data.phoneNumber || data.phone || data.userPhone || ''),
    college_id: String(data.collegeId || ''),
    college_name: String(data.collegeName || data.college_name || ''),
    issue_type: String(data.type || '').toLowerCase() === 'feedback' ? 'Feedback' : 'Support',
    status: String(data.status || '').toLowerCase() === 'resolved' ? 'Resolved' : 'Open',
    subject: String(data.subject || data.title || 'Support Request'),
    description: String(data.description || data.message || ''),
    date_raised: created ? created.slice(0, 10) : '',
    date_closed: closed ? closed.slice(0, 10) : null,
    raw: JSON.stringify(data),
  };
}

function mapProjectRow(id, rawData) {
  const data = serializeFirestoreValue(rawData) || {};
  return {
    id,
    name: String(data.name || data.title || ''),
    college_id: String(data.collegeId || ''),
    college_name: String(data.collegeName || ''),
    status: String(data.status || 'Ongoing'),
    submissions_count: toNum(data.submissionsCount, 0),
    raw: JSON.stringify(data),
  };
}

function mapEventRow(id, rawData) {
  const data = serializeFirestoreValue(rawData) || {};
  return {
    id,
    title: String(data.title || data.name || ''),
    college_id: String(data.collegeId || ''),
    status: String(data.status || 'upcoming'),
    start_date: String(data.startDate || data.date || ''),
    end_date: String(data.endDate || ''),
    raw: JSON.stringify(data),
  };
}

function mapLeaveRow(id, rawData) {
  const data = serializeFirestoreValue(rawData) || {};
  return {
    id,
    user_id: String(data.userId || ''),
    college_id: String(data.collegeId || ''),
    status: String(data.status || 'Approved'),
    type: String(data.type || ''),
    start_date: String(data.startDate || ''),
    end_date: String(data.endDate || ''),
    raw: JSON.stringify(data),
  };
}

function mapCircularRow(id, rawData) {
  const data = serializeFirestoreValue(rawData) || {};
  return {
    id,
    title: String(data.title || ''),
    status: String(data.status || 'Sent'),
    created_at: toIsoString(data.createdAt),
    raw: JSON.stringify(data),
  };
}

function mapEnrollmentRow(id, rawData) {
  const data = serializeFirestoreValue(rawData) || {};
  return {
    id,
    college_id: String(data.collegeId || ''),
    college_name: String(data.collegeName || ''),
    status: String(data.status || ''),
    submitted_at: toIsoString(data.submittedAt),
    raw: JSON.stringify(data),
  };
}

async function batchUpsert(client, table, columns, rows, jsonColumns = ['raw']) {
  if (rows.length === 0) return;
  const CHUNK_SIZE = 400;
  for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
    const chunk = rows.slice(i, i + CHUNK_SIZE);
    const values = [];
    const placeholders = chunk.map((row, rowIdx) => {
      const rowPlaceholders = columns.map((col, colIdx) => {
        values.push(row[col]);
        const paramNum = rowIdx * columns.length + colIdx + 1;
        return jsonColumns.includes(col) ? `$${paramNum}::jsonb` : `$${paramNum}`;
      });
      return `(${rowPlaceholders.join(', ')})`;
    });

    const updateSet = columns
      .filter((c) => c !== 'id')
      .map((c) => `${c} = EXCLUDED.${c}`)
      .concat('updated_at = NOW()')
      .join(', ');

    const sql = `INSERT INTO ${table} (${columns.join(', ')}) VALUES ${placeholders.join(', ')} ON CONFLICT (id) DO UPDATE SET ${updateSet}`;
    await client.query(sql, values);
  }
}

async function deleteById(client, table, id) {
  await client.query(`DELETE FROM ${table} WHERE id = $1`, [id]);
}

module.exports = {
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
};
