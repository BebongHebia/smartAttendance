export type RecordStatus = 'Active' | 'Inactive';
export type SchoolYearStatus = 'Active' | 'Inactive' | 'Archived';
export type StudentStatus = 'Active' | 'Inactive' | 'Transferred' | 'Graduated';
export type AttendanceSessionStatus = 'Open' | 'Submitted' | 'Locked';
export type AttendanceRemark = 'Present' | 'Late' | 'Absent' | 'Excused';
export type SexType = 'Male' | 'Female';
export type SubscriptionComputedStatus = 'Active' | 'Expiring Soon' | 'Expired' | 'Scheduled';

/** ERD Table: users */
export interface AdminUser {
  id: number;
  userCode: string;
  completeName: string;
  username: string;
  passwordHash?: string;
  role: 'Super Admin' | 'Admin';
}

/** ERD Table: schools */
export interface School {
  id: number;
  schoolCode: string;
  schoolName: string;
  address: string;
  status: RecordStatus;
}

/** ERD Table: school_years */
export interface SchoolYear {
  id: number;
  syCode: string;
  schoolCode: string;
  schoolYear: string;
  status: SchoolYearStatus;
}

/** ERD Table: sections */
export interface Section {
  id: number;
  sectionCode: string;
  schoolCode: string;
  section: string;
  status: RecordStatus;
}

/** ERD Table: school_year_sections */
export interface SchoolYearSection {
  id: number;
  syCode: string;
  sectionCode: string;
  grade_level: string;
}

/** ERD Table: school_year_section_details */
export interface SchoolYearSectionDetail {
  id: number;
  sySectionDetailsCode: string;
  sySectionId: number;
  studentCode: string;
}

/** ERD Table: subjects */
export interface Subject {
  id: number;
  subjectCode: string;
  schoolCode: string;
  subjectName: string;
}

/** ERD Table: teachers */
export interface Teacher {
  id: number;
  teacherCode: string;
  schoolCode: string;
  teacherName: string;
  status: RecordStatus;
}

/** ERD Table: subject_teaches */
export interface SubjectTeach {
  id: number;
  subjectTeachesCode: string;
  schoolCode: string;
  teacherCode: string;
  subjectCode: string;
}

/** ERD Table: subscriptions */
export interface Subscription {
  id: number;
  subsCode: string;
  teacherCode: string;
  dateAcquired: string;
  dateExpired: string;
}

/** ERD Table: students */
export interface Student {
  id: number;
  studentCode: string;
  schoolCode: string;
  completeName: string;
  sex: SexType;
  bday: string;
  address: string;
  phone: string;
  parentName: string;
  parentPhone: string;
  status: StudentStatus;
}

/** ERD Table: classes */
export interface ClassRecord {
  id: number;
  classCode: string;
  subjectCode: string;
  sySectionDetailsCode: string;
  subjectTeachesCode: string;
  schedule: string;
}

/** ERD Table: attendances */
export interface AttendanceSession {
  id: number;
  attendanceCode: string;
  classCode: string;
  status: AttendanceSessionStatus;
  date: string;
}

/** ERD Table: attendance_details */
export interface AttendanceDetail {
  id: number;
  attendanceDetailCode: string;
  attendanceCode: string;
  studentCode: string;
  remark: AttendanceRemark;
  note?: string;
  isLate: boolean;
  timeArrival: string;
}

export interface SmartAttendanceDatabase {
  users: AdminUser[];
  schools: School[];
  school_years: SchoolYear[];
  sections: Section[];
  school_year_sections: SchoolYearSection[];
  school_year_section_details: SchoolYearSectionDetail[];
  subjects: Subject[];
  teachers: Teacher[];
  subject_teaches: SubjectTeach[];
  subscriptions: Subscription[];
  students: Student[];
  classes: ClassRecord[];
  attendances: AttendanceSession[];
  attendance_details: AttendanceDetail[];
}

export type PageId =
  | 'dashboard'
  | 'schools'
  | 'school_years'
  | 'sections'
  | 'subjects'
  | 'teachers'
  | 'students'
  | 'classes'
  | 'subscriptions'
  | 'attendance'
  | 'reports';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  title: string;
  description?: string;
}
