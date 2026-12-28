import mysql from 'mysql2/promise';
import type { RowDataPacket } from 'mysql2/promise';
import type { SmartAttendanceDatabase } from '../src/types/schema';
import type { MysqlConfig } from './types';
import { isValidSqlIdentifier } from './security';

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
    id INT PRIMARY KEY,
    userCode VARCHAR(64) NOT NULL UNIQUE,
    completeName VARCHAR(255) NOT NULL,
    username VARCHAR(128) NOT NULL UNIQUE,
    passwordHash VARCHAR(255) NOT NULL,
    role VARCHAR(64) NOT NULL DEFAULT 'Admin'
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS schools (
    id INT PRIMARY KEY,
    schoolCode VARCHAR(64) NOT NULL UNIQUE,
    schoolName VARCHAR(255) NOT NULL,
    address VARCHAR(500) NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'Active'
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS school_years (
    id INT PRIMARY KEY,
    syCode VARCHAR(64) NOT NULL UNIQUE,
    schoolCode VARCHAR(64) NOT NULL,
    schoolYear VARCHAR(64) NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'Active'
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS sections (
    id INT PRIMARY KEY,
    sectionCode VARCHAR(64) NOT NULL UNIQUE,
    schoolCode VARCHAR(64) NOT NULL,
    section VARCHAR(128) NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'Active'
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS school_year_sections (
    id INT PRIMARY KEY,
    syCode VARCHAR(64) NOT NULL,
    sectionCode VARCHAR(64) NOT NULL,
    grade_level VARCHAR(64) NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS school_year_section_details (
    id INT PRIMARY KEY,
    sySectionDetailsCode VARCHAR(128) NOT NULL,
    sySectionId INT NOT NULL,
    studentCode VARCHAR(64) NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS subjects (
    id INT PRIMARY KEY,
    subjectCode VARCHAR(64) NOT NULL UNIQUE,
    schoolCode VARCHAR(64) NOT NULL,
    subjectName VARCHAR(255) NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS teachers (
    id INT PRIMARY KEY,
    teacherCode VARCHAR(64) NOT NULL UNIQUE,
    schoolCode VARCHAR(64) NOT NULL,
    teacherName VARCHAR(255) NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'Active'
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS subject_teaches (
    id INT PRIMARY KEY,
    subjectTeachesCode VARCHAR(64) NOT NULL UNIQUE,
    schoolCode VARCHAR(64) NOT NULL,
    teacherCode VARCHAR(64) NOT NULL,
    subjectCode VARCHAR(64) NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS subscriptions (
    id INT PRIMARY KEY,
    subsCode VARCHAR(64) NOT NULL UNIQUE,
    teacherCode VARCHAR(64) NOT NULL,
    dateAcquired VARCHAR(32) NOT NULL,
    dateExpired VARCHAR(32) NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS students (
    id INT PRIMARY KEY,
    studentCode VARCHAR(64) NOT NULL UNIQUE,
    schoolCode VARCHAR(64) NOT NULL,
    completeName VARCHAR(255) NOT NULL,
    sex VARCHAR(16) NOT NULL,
    bday VARCHAR(32) NOT NULL,
    address VARCHAR(500) NOT NULL,
    phone VARCHAR(64) NOT NULL,
    parentName VARCHAR(255) NOT NULL,
    parentPhone VARCHAR(64) NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'Active'
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS classes (
    id INT PRIMARY KEY,
    classCode VARCHAR(64) NOT NULL UNIQUE,
    subjectCode VARCHAR(64) NOT NULL,
    sySectionDetailsCode VARCHAR(128) NOT NULL,
    subjectTeachesCode VARCHAR(64) NOT NULL,
    schedule VARCHAR(128) NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS attendances (
    id INT PRIMARY KEY,
    attendanceCode VARCHAR(64) NOT NULL UNIQUE,
    classCode VARCHAR(64) NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'Open',
    date VARCHAR(32) NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS attendance_details (
    id INT PRIMARY KEY,
    attendanceDetailCode VARCHAR(64) NOT NULL UNIQUE,
    attendanceCode VARCHAR(64) NOT NULL,
    studentCode VARCHAR(64) NOT NULL,
    remark VARCHAR(32) NOT NULL,
    note VARCHAR(500) NULL,
    isLate TINYINT(1) NOT NULL DEFAULT 0,
    timeArrival VARCHAR(32) NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
];

const DELETE_ORDER = [
  'attendance_details',
  'attendances',
  'classes',
  'school_year_section_details',
  'school_year_sections',
  'subscriptions',
  'subject_teaches',
  'students',
  'teachers',
  'subjects',
  'sections',
  'school_years',
  'schools',
  'users',
] as const;

async function ensureDatabaseExists(config: MysqlConfig): Promise<void> {
  if (!isValidSqlIdentifier(config.database)) {
    throw new Error('Invalid MySQL database name. Use letters, numbers, and underscores only.');
  }
  const conn = await mysql.createConnection({
    host: config.host,
    port: config.port,
    user: config.user,
    password: config.password,
    connectTimeout: 4000,
  });
  try {
    await conn.query(
      `CREATE DATABASE IF NOT EXISTS \`${config.database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
    );
  } finally {
    await conn.end();
  }
}

async function openMysqlConnection(config: MysqlConfig): Promise<mysql.Connection> {
  await ensureDatabaseExists(config);
  const conn = await mysql.createConnection({
    host: config.host,
    port: config.port,
    user: config.user,
    password: config.password,
    database: config.database,
    connectTimeout: 4000,
  });
  for (const stmt of SCHEMA_STATEMENTS) {
    await conn.query(stmt);
  }
  return conn;
}

export async function testMysqlConnection(
  config: MysqlConfig
): Promise<{ ok: boolean; message: string; version?: string }> {
  try {
    const conn = await openMysqlConnection(config);
    try {
      const [rows] = await conn.query<RowDataPacket[]>('SELECT VERSION() AS version');
      const version = String(rows[0]?.version ?? 'MySQL');
      return {
        ok: true,
        message: `Connected to MySQL (${config.database}) on ${config.host}:${config.port}.`,
        version,
      };
    } finally {
      await conn.end();
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to connect to MySQL server.';
    return { ok: false, message };
  }
}

export async function readMysqlDatabase(config: MysqlConfig): Promise<SmartAttendanceDatabase> {
  const conn = await openMysqlConnection(config);
  try {
    const [users] = await conn.execute<RowDataPacket[]>('SELECT id, userCode, completeName, username, passwordHash, role FROM users ORDER BY id');
    const [schools] = await conn.execute<RowDataPacket[]>('SELECT id, schoolCode, schoolName, address, status FROM schools ORDER BY id');
    const [school_years] = await conn.execute<RowDataPacket[]>('SELECT id, syCode, schoolCode, schoolYear, status FROM school_years ORDER BY id');
    const [sections] = await conn.execute<RowDataPacket[]>('SELECT id, sectionCode, schoolCode, section, status FROM sections ORDER BY id');
    const [school_year_sections] = await conn.execute<RowDataPacket[]>('SELECT id, syCode, sectionCode, grade_level FROM school_year_sections ORDER BY id');
    const [school_year_section_details] = await conn.execute<RowDataPacket[]>('SELECT id, sySectionDetailsCode, sySectionId, studentCode FROM school_year_section_details ORDER BY id');
    const [subjects] = await conn.execute<RowDataPacket[]>('SELECT id, subjectCode, schoolCode, subjectName FROM subjects ORDER BY id');
    const [teachers] = await conn.execute<RowDataPacket[]>('SELECT id, teacherCode, schoolCode, teacherName, status FROM teachers ORDER BY id');
    const [subject_teaches] = await conn.execute<RowDataPacket[]>('SELECT id, subjectTeachesCode, schoolCode, teacherCode, subjectCode FROM subject_teaches ORDER BY id');
    const [subscriptions] = await conn.execute<RowDataPacket[]>('SELECT id, subsCode, teacherCode, dateAcquired, dateExpired FROM subscriptions ORDER BY id');
    const [students] = await conn.execute<RowDataPacket[]>('SELECT id, studentCode, schoolCode, completeName, sex, bday, address, phone, parentName, parentPhone, status FROM students ORDER BY id');
    const [classes] = await conn.execute<RowDataPacket[]>('SELECT id, classCode, subjectCode, sySectionDetailsCode, subjectTeachesCode, schedule FROM classes ORDER BY id');
    const [attendances] = await conn.execute<RowDataPacket[]>('SELECT id, attendanceCode, classCode, status, date FROM attendances ORDER BY id');
    const [attendance_details] = await conn.execute<RowDataPacket[]>('SELECT id, attendanceDetailCode, attendanceCode, studentCode, remark, note, isLate, timeArrival FROM attendance_details ORDER BY id');

    return {
      users: users as SmartAttendanceDatabase['users'],
      schools: schools as SmartAttendanceDatabase['schools'],
      school_years: school_years as SmartAttendanceDatabase['school_years'],
      sections: sections as SmartAttendanceDatabase['sections'],
      school_year_sections: school_year_sections as SmartAttendanceDatabase['school_year_sections'],
      school_year_section_details: school_year_section_details as SmartAttendanceDatabase['school_year_section_details'],
      subjects: subjects as SmartAttendanceDatabase['subjects'],
      teachers: teachers as SmartAttendanceDatabase['teachers'],
      subject_teaches: subject_teaches as SmartAttendanceDatabase['subject_teaches'],
      subscriptions: subscriptions as SmartAttendanceDatabase['subscriptions'],
      students: students as SmartAttendanceDatabase['students'],
      classes: classes as SmartAttendanceDatabase['classes'],
      attendances: attendances as SmartAttendanceDatabase['attendances'],
      attendance_details: attendance_details.map((row) => ({
        id: Number(row.id),
        attendanceDetailCode: String(row.attendanceDetailCode),
        attendanceCode: String(row.attendanceCode),
        studentCode: String(row.studentCode),
        remark: row.remark,
        note: row.note ?? '',
        isLate: Boolean(row.isLate),
        timeArrival: String(row.timeArrival ?? ''),
      })) as SmartAttendanceDatabase['attendance_details'],
    };
  } finally {
    await conn.end();
  }
}

export async function writeMysqlDatabase(
  config: MysqlConfig,
  db: SmartAttendanceDatabase
): Promise<void> {
  const conn = await openMysqlConnection(config);
  try {
    await conn.beginTransaction();
    for (const table of DELETE_ORDER) {
      await conn.execute(`DELETE FROM ${table}`);
    }

    for (const r of db.users) {
      await conn.execute(
        'INSERT INTO users (id, userCode, completeName, username, passwordHash, role) VALUES (?, ?, ?, ?, ?, ?)',
        [r.id, r.userCode, r.completeName, r.username, r.passwordHash ?? '', r.role]
      );
    }
    for (const r of db.schools) {
      await conn.execute(
        'INSERT INTO schools (id, schoolCode, schoolName, address, status) VALUES (?, ?, ?, ?, ?)',
        [r.id, r.schoolCode, r.schoolName, r.address, r.status]
      );
    }
    for (const r of db.school_years) {
      await conn.execute(
        'INSERT INTO school_years (id, syCode, schoolCode, schoolYear, status) VALUES (?, ?, ?, ?, ?)',
        [r.id, r.syCode, r.schoolCode, r.schoolYear, r.status]
      );
    }
    for (const r of db.sections) {
      await conn.execute(
        'INSERT INTO sections (id, sectionCode, schoolCode, section, status) VALUES (?, ?, ?, ?, ?)',
        [r.id, r.sectionCode, r.schoolCode, r.section, r.status]
      );
    }
    for (const r of db.school_year_sections) {
      await conn.execute(
        'INSERT INTO school_year_sections (id, syCode, sectionCode, grade_level) VALUES (?, ?, ?, ?)',
        [r.id, r.syCode, r.sectionCode, r.grade_level]
      );
    }
    for (const r of db.school_year_section_details) {
      await conn.execute(
        'INSERT INTO school_year_section_details (id, sySectionDetailsCode, sySectionId, studentCode) VALUES (?, ?, ?, ?)',
        [r.id, r.sySectionDetailsCode, r.sySectionId, r.studentCode]
      );
    }
    for (const r of db.subjects) {
      await conn.execute(
        'INSERT INTO subjects (id, subjectCode, schoolCode, subjectName) VALUES (?, ?, ?, ?)',
        [r.id, r.subjectCode, r.schoolCode, r.subjectName]
      );
    }
    for (const r of db.teachers) {
      await conn.execute(
        'INSERT INTO teachers (id, teacherCode, schoolCode, teacherName, status) VALUES (?, ?, ?, ?, ?)',
        [r.id, r.teacherCode, r.schoolCode, r.teacherName, r.status]
      );
    }
    for (const r of db.subject_teaches) {
      await conn.execute(
        'INSERT INTO subject_teaches (id, subjectTeachesCode, schoolCode, teacherCode, subjectCode) VALUES (?, ?, ?, ?, ?)',
        [r.id, r.subjectTeachesCode, r.schoolCode, r.teacherCode, r.subjectCode]
      );
    }
    for (const r of db.subscriptions) {
      await conn.execute(
        'INSERT INTO subscriptions (id, subsCode, teacherCode, dateAcquired, dateExpired) VALUES (?, ?, ?, ?, ?)',
        [r.id, r.subsCode, r.teacherCode, r.dateAcquired, r.dateExpired]
      );
    }
    for (const r of db.students) {
      await conn.execute(
        'INSERT INTO students (id, studentCode, schoolCode, completeName, sex, bday, address, phone, parentName, parentPhone, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [r.id, r.studentCode, r.schoolCode, r.completeName, r.sex, r.bday, r.address, r.phone, r.parentName, r.parentPhone, r.status]
      );
    }
    for (const r of db.classes) {
      await conn.execute(
        'INSERT INTO classes (id, classCode, subjectCode, sySectionDetailsCode, subjectTeachesCode, schedule) VALUES (?, ?, ?, ?, ?, ?)',
        [r.id, r.classCode, r.subjectCode, r.sySectionDetailsCode, r.subjectTeachesCode, r.schedule]
      );
    }
    for (const r of db.attendances) {
      await conn.execute(
        'INSERT INTO attendances (id, attendanceCode, classCode, status, date) VALUES (?, ?, ?, ?, ?)',
        [r.id, r.attendanceCode, r.classCode, r.status, r.date]
      );
    }
    for (const r of db.attendance_details) {
      await conn.execute(
        'INSERT INTO attendance_details (id, attendanceDetailCode, attendanceCode, studentCode, remark, note, isLate, timeArrival) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [r.id, r.attendanceDetailCode, r.attendanceCode, r.studentCode, r.remark, r.note ?? '', r.isLate ? 1 : 0, r.timeArrival]
      );
    }

    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    await conn.end();
  }
}
