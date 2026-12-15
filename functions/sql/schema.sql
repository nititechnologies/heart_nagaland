-- PostgreSQL schema for HEART Nagaland Admin Panel (mirrored from Firestore)

CREATE TABLE IF NOT EXISTS colleges (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  district TEXT,
  code TEXT,
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  max_distance DOUBLE PRECISION,
  projects_count INTEGER DEFAULT 0,
  raw JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL DEFAULT 'Unknown',
  email TEXT DEFAULT '',
  role TEXT DEFAULT '',
  college_id TEXT DEFAULT '',
  college_name TEXT DEFAULT '',
  district TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  profile_completed BOOLEAN NOT NULL DEFAULT FALSE,
  face_registered BOOLEAN NOT NULL DEFAULT FALSE,
  photo_url TEXT,
  face_image_url TEXT,
  created_on TEXT,
  raw JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_users_college_id ON users (college_id);
CREATE INDEX IF NOT EXISTS idx_users_role ON users (role);
CREATE INDEX IF NOT EXISTS idx_users_district ON users (district);
CREATE INDEX IF NOT EXISTS idx_users_name ON users (name);

CREATE TABLE IF NOT EXISTS attendance (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  user_name TEXT DEFAULT 'Unknown',
  college_id TEXT DEFAULT '',
  college_name TEXT DEFAULT '',
  date TEXT NOT NULL,
  timestamp_iso TEXT,
  checkin_time TEXT,
  checkout_time TEXT,
  working_hours DOUBLE PRECISION NOT NULL DEFAULT 0,
  method TEXT DEFAULT 'Face Recognition',
  similarity DOUBLE PRECISION DEFAULT 0,
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  auto_checked_out BOOLEAN NOT NULL DEFAULT FALSE,
  events JSONB NOT NULL DEFAULT '[]'::jsonb,
  raw JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_attendance_date ON attendance (date DESC);
CREATE INDEX IF NOT EXISTS idx_attendance_college_date ON attendance (college_id, date DESC);
CREATE INDEX IF NOT EXISTS idx_attendance_user_date ON attendance (user_id, date DESC);

CREATE TABLE IF NOT EXISTS tickets (
  id TEXT PRIMARY KEY,
  user_id TEXT DEFAULT '',
  user_name TEXT DEFAULT 'Unknown',
  user_email TEXT DEFAULT '',
  user_phone TEXT DEFAULT '',
  college_id TEXT DEFAULT '',
  college_name TEXT DEFAULT '',
  issue_type TEXT DEFAULT 'Support',
  status TEXT DEFAULT 'Open',
  subject TEXT DEFAULT '',
  description TEXT DEFAULT '',
  date_raised TEXT DEFAULT '',
  date_closed TEXT,
  raw JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_tickets_college_id ON tickets (college_id);
CREATE INDEX IF NOT EXISTS idx_tickets_status ON tickets (status);
CREATE INDEX IF NOT EXISTS idx_tickets_date_raised ON tickets (date_raised DESC);

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  name TEXT DEFAULT '',
  college_id TEXT DEFAULT '',
  college_name TEXT DEFAULT '',
  status TEXT DEFAULT 'Ongoing',
  submissions_count INTEGER NOT NULL DEFAULT 0,
  raw JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_projects_college_id ON projects (college_id);

CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  title TEXT DEFAULT '',
  college_id TEXT DEFAULT '',
  status TEXT DEFAULT 'upcoming',
  start_date TEXT DEFAULT '',
  end_date TEXT DEFAULT '',
  raw JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_events_college_id ON events (college_id);

CREATE TABLE IF NOT EXISTS leaves (
  id TEXT PRIMARY KEY,
  user_id TEXT DEFAULT '',
  college_id TEXT DEFAULT '',
  status TEXT DEFAULT 'Approved',
  type TEXT DEFAULT '',
  start_date TEXT DEFAULT '',
  end_date TEXT DEFAULT '',
  raw JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_leaves_user_id ON leaves (user_id);
CREATE INDEX IF NOT EXISTS idx_leaves_college_id ON leaves (college_id);

CREATE TABLE IF NOT EXISTS circulars (
  id TEXT PRIMARY KEY,
  title TEXT DEFAULT '',
  status TEXT DEFAULT 'Sent',
  created_at TIMESTAMPTZ,
  raw JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS enrollment_data (
  id TEXT PRIMARY KEY,
  college_id TEXT DEFAULT '',
  college_name TEXT DEFAULT '',
  status TEXT DEFAULT '',
  submitted_at TIMESTAMPTZ,
  raw JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_enrollment_college_id ON enrollment_data (college_id);
