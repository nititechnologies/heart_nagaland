/**
 * One-time Firestore schema backfill script.
 *
 * Usage:
 *   GOOGLE_APPLICATION_CREDENTIALS=/path/to/serviceAccountKey.json node backfill_schema.js --dry-run
 *   GOOGLE_APPLICATION_CREDENTIALS=/path/to/serviceAccountKey.json node backfill_schema.js
 */

const admin = require('firebase-admin');

const isDryRun = process.argv.includes('--dry-run');

if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.applicationDefault(),
  });
}

const db = admin.firestore();

async function commitUpdates(updates) {
  if (isDryRun || updates.length === 0) return;
  const BATCH_SIZE = 400;
  for (let i = 0; i < updates.length; i += BATCH_SIZE) {
    const batch = db.batch();
    const chunk = updates.slice(i, i + BATCH_SIZE);
    for (const { ref, data } of chunk) {
      batch.update(ref, data);
    }
    await batch.commit();
  }
}

async function main() {
  console.log(`Starting Firestore schema backfill (${isDryRun ? 'DRY RUN' : 'LIVE'})...`);

  const collegesSnap = await db.collection('colleges').get();
  const collegeIdToName = new Map();
  const collegeKeyToId = new Map();
  for (const doc of collegesSnap.docs) {
    const name = (doc.data().name || '').trim();
    collegeIdToName.set(doc.id, name);
    collegeKeyToId.set(doc.id.toLowerCase(), doc.id);
    if (name) collegeKeyToId.set(name.toLowerCase(), doc.id);
  }

  const resolveCollegeId = (val) => {
    if (!val) return '';
    const str = typeof val === 'object' ? (val.id || val.name || '') : String(val);
    return collegeKeyToId.get(str.trim().toLowerCase()) || '';
  };

  // 1. Users: ensure canonical collegeId
  const usersSnap = await db.collection('users').get();
  const userById = new Map();
  const userByEmail = new Map();
  const userUpdates = [];

  for (const doc of usersSnap.docs) {
    const data = doc.data();
    const canonicalCollegeId = resolveCollegeId(data.collegeId) || resolveCollegeId(data.college);
    const userInfo = {
      id: doc.id,
      name: data.name || `${data.firstName || ''} ${data.lastName || ''}`.trim() || 'User',
      email: (data.email || '').trim().toLowerCase(),
      collegeId: canonicalCollegeId,
      collegeName: collegeIdToName.get(canonicalCollegeId) || '',
    };
    userById.set(doc.id, userInfo);
    if (userInfo.email) userByEmail.set(userInfo.email, userInfo);

    if (canonicalCollegeId && data.collegeId !== canonicalCollegeId) {
      userUpdates.push({ ref: doc.ref, data: { collegeId: canonicalCollegeId } });
    }
  }
  await commitUpdates(userUpdates);
  console.log(`users: ${userUpdates.length} update(s)`);

  // 2. Attendance: ensure userId, userName, collegeId, collegeName
  const attendanceSnap = await db.collection('attendance').get();
  const attendanceUpdates = [];
  for (const doc of attendanceSnap.docs) {
    const data = doc.data();
    const uid = data.userId || data.user_id || data.personId || data.teacher_id || data.employeeId || '';
    const user = userById.get(uid);
    const cid =
      resolveCollegeId(data.collegeId) ||
      resolveCollegeId(data.collegeName) ||
      resolveCollegeId(data.college_name) ||
      user?.collegeId ||
      '';
    const cname = collegeIdToName.get(cid) || data.collegeName || data.college_name || '';
    const uname = data.userName || data.user_name || data.personName || data.teacher_name || user?.name || '';

    const patch = {};
    if (uid && data.userId !== uid) patch.userId = uid;
    if (uname && data.userName !== uname) patch.userName = uname;
    if (cid && data.collegeId !== cid) patch.collegeId = cid;
    if (cname && data.collegeName !== cname) patch.collegeName = cname;

    if (Object.keys(patch).length > 0) {
      attendanceUpdates.push({ ref: doc.ref, data: patch });
    }
  }
  await commitUpdates(attendanceUpdates);
  console.log(`attendance: ${attendanceUpdates.length} update(s)`);

  // 3. Tickets & supportTickets: ensure collegeId and collegeName
  for (const colName of ['tickets', 'supportTickets']) {
    const snap = await db.collection(colName).get();
    const updates = [];
    for (const doc of snap.docs) {
      const data = doc.data();
      const emailKey = (data.userEmail || data.email || '').trim().toLowerCase();
      const user = userById.get(data.userId || '') || userByEmail.get(emailKey);
      const cid =
        resolveCollegeId(data.collegeId) ||
        resolveCollegeId(data.collegeName) ||
        resolveCollegeId(data.college_name) ||
        user?.collegeId ||
        '';
      const cname = collegeIdToName.get(cid) || data.collegeName || data.college_name || '';
      const patch = {};
      if (cid && data.collegeId !== cid) patch.collegeId = cid;
      if (cname && data.collegeName !== cname) patch.collegeName = cname;
      if (user?.id && !data.userId) patch.userId = user.id;
      if (Object.keys(patch).length > 0) {
        updates.push({ ref: doc.ref, data: patch });
      }
    }
    await commitUpdates(updates);
    console.log(`${colName}: ${updates.length} update(s)`);
  }

  // 4. Projects: sync submissionsCount
  const [projectsSnap, submissionsSnap] = await Promise.all([
    db.collection('projects').get(),
    db.collection('submissions').get(),
  ]);
  const countsByProject = new Map();
  for (const doc of submissionsSnap.docs) {
    const pid = doc.data().projectId;
    if (pid) countsByProject.set(pid, (countsByProject.get(pid) || 0) + 1);
  }
  const projectUpdates = [];
  for (const doc of projectsSnap.docs) {
    const count = countsByProject.get(doc.id) || 0;
    if (doc.data().submissionsCount !== count) {
      projectUpdates.push({ ref: doc.ref, data: { submissionsCount: count } });
    }
  }
  await commitUpdates(projectUpdates);
  console.log(`projects: ${projectUpdates.length} update(s)`);

  // 5. EnrollmentData: ensure canonical collegeId
  const enrollmentSnap = await db.collection('enrollmentData').get();
  const enrollmentUpdates = [];
  for (const doc of enrollmentSnap.docs) {
    const data = doc.data();
    const cid =
      resolveCollegeId(data.collegeId) ||
      resolveCollegeId(data.college) ||
      resolveCollegeId(data.collegeName) ||
      '';
    if (cid && data.collegeId !== cid) {
      enrollmentUpdates.push({ ref: doc.ref, data: { collegeId: cid } });
    }
  }
  await commitUpdates(enrollmentUpdates);
  console.log(`enrollmentData: ${enrollmentUpdates.length} update(s)`);

  console.log('Done.');
}

main().catch((err) => {
  console.error('Backfill failed:', err);
  process.exit(1);
});
