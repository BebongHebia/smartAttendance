import {
  AttendanceDetail,
  AttendanceRemark,
  AttendanceSession,
  SmartAttendanceDatabase,
} from '../types/schema';
import { addDaysISO, getRecentWeekdaysISO, getTodayISO, simpleHash } from '../utils/formatters';

export function buildSeedDatabase(): SmartAttendanceDatabase {
  const weekdays = getRecentWeekdaysISO(10);
  const today = getTodayISO();

  const users: SmartAttendanceDatabase['users'] = [
    {
      id: 1,
      userCode: 'USR-001',
      completeName: 'Elena Cruz',
      username: 'admin',
      passwordHash: simpleHash('admin123'),
      role: 'Super Admin',
    },
    {
      id: 2,
      userCode: 'USR-002',
      completeName: 'Marco Santos',
      username: 'msantos',
      passwordHash: simpleHash('admin123'),
      role: 'Admin',
    },
  ];

  const schools: SmartAttendanceDatabase['schools'] = [
    {
      id: 1,
      schoolCode: 'SCH-001',
      schoolName: 'Northridge High School',
      address: '142 Maplewood Ave, Quezon City',
      status: 'Active',
    },
    {
      id: 2,
      schoolCode: 'SCH-002',
      schoolName: 'Westside Science Academy',
      address: '88 Katipunan Extension, Marikina City',
      status: 'Active',
    },
  ];

  const school_years: SmartAttendanceDatabase['school_years'] = [
    {
      id: 1,
      syCode: 'SY-2026-NRH',
      schoolCode: 'SCH-001',
      schoolYear: '2026-2027',
      status: 'Active',
    },
    {
      id: 2,
      syCode: 'SY-2025-NRH',
      schoolCode: 'SCH-001',
      schoolYear: '2025-2026',
      status: 'Archived',
    },
    {
      id: 3,
      syCode: 'SY-2026-WSA',
      schoolCode: 'SCH-002',
      schoolYear: '2026-2027',
      status: 'Active',
    },
  ];

  const sections: SmartAttendanceDatabase['sections'] = [
    {
      id: 1,
      sectionCode: 'SEC-NRH-01',
      schoolCode: 'SCH-001',
      section: 'Rizal',
      status: 'Active',
    },
    {
      id: 2,
      sectionCode: 'SEC-NRH-02',
      schoolCode: 'SCH-001',
      section: 'Bonifacio',
      status: 'Active',
    },
    {
      id: 3,
      sectionCode: 'SEC-NRH-03',
      schoolCode: 'SCH-001',
      section: 'Mabini',
      status: 'Active',
    },
    {
      id: 4,
      sectionCode: 'SEC-WSA-01',
      schoolCode: 'SCH-002',
      section: 'Einstein',
      status: 'Active',
    },
    {
      id: 5,
      sectionCode: 'SEC-WSA-02',
      schoolCode: 'SCH-002',
      section: 'Curie',
      status: 'Active',
    },
  ];

  const school_year_sections: SmartAttendanceDatabase['school_year_sections'] = [
    { id: 1, syCode: 'SY-2026-NRH', sectionCode: 'SEC-NRH-01', grade_level: 'Grade 10' },
    { id: 2, syCode: 'SY-2026-NRH', sectionCode: 'SEC-NRH-02', grade_level: 'Grade 10' },
    { id: 3, syCode: 'SY-2026-NRH', sectionCode: 'SEC-NRH-03', grade_level: 'Grade 9' },
    { id: 4, syCode: 'SY-2026-WSA', sectionCode: 'SEC-WSA-01', grade_level: 'Grade 11' },
    { id: 5, syCode: 'SY-2026-WSA', sectionCode: 'SEC-WSA-02', grade_level: 'Grade 11' },
  ];

  const subjects: SmartAttendanceDatabase['subjects'] = [
    { id: 1, subjectCode: 'SUB-MATH10', schoolCode: 'SCH-001', subjectName: 'Mathematics 10' },
    { id: 2, subjectCode: 'SUB-SCI10', schoolCode: 'SCH-001', subjectName: 'Integrated Science 10' },
    { id: 3, subjectCode: 'SUB-ENG10', schoolCode: 'SCH-001', subjectName: 'English Literature' },
    { id: 4, subjectCode: 'SUB-FIL09', schoolCode: 'SCH-001', subjectName: 'Filipino 9' },
    { id: 5, subjectCode: 'SUB-PHYS11', schoolCode: 'SCH-002', subjectName: 'General Physics 1' },
    { id: 6, subjectCode: 'SUB-CALC11', schoolCode: 'SCH-002', subjectName: 'Pre-Calculus' },
  ];

  const teachers: SmartAttendanceDatabase['teachers'] = [
    { id: 1, teacherCode: 'TCH-001', schoolCode: 'SCH-001', teacherName: 'Prof. Ricardo Villanueva', status: 'Active' },
    { id: 2, teacherCode: 'TCH-002', schoolCode: 'SCH-001', teacherName: 'Ms. Angela Reyes', status: 'Active' },
    { id: 3, teacherCode: 'TCH-003', schoolCode: 'SCH-001', teacherName: 'Mr. Paolo Dizon', status: 'Active' },
    { id: 4, teacherCode: 'TCH-004', schoolCode: 'SCH-001', teacherName: 'Mrs. Carmen Lopez', status: 'Active' },
    { id: 5, teacherCode: 'TCH-005', schoolCode: 'SCH-002', teacherName: 'Dr. Henry Tan', status: 'Active' },
    { id: 6, teacherCode: 'TCH-006', schoolCode: 'SCH-002', teacherName: 'Ms. Bianca Morales', status: 'Active' },
  ];

  const subject_teaches: SmartAttendanceDatabase['subject_teaches'] = [
    { id: 1, subjectTeachesCode: 'STCH-001', schoolCode: 'SCH-001', teacherCode: 'TCH-001', subjectCode: 'SUB-MATH10' },
    { id: 2, subjectTeachesCode: 'STCH-002', schoolCode: 'SCH-001', teacherCode: 'TCH-002', subjectCode: 'SUB-SCI10' },
    { id: 3, subjectTeachesCode: 'STCH-003', schoolCode: 'SCH-001', teacherCode: 'TCH-003', subjectCode: 'SUB-ENG10' },
    { id: 4, subjectTeachesCode: 'STCH-004', schoolCode: 'SCH-001', teacherCode: 'TCH-004', subjectCode: 'SUB-FIL09' },
    { id: 5, subjectTeachesCode: 'STCH-005', schoolCode: 'SCH-002', teacherCode: 'TCH-005', subjectCode: 'SUB-PHYS11' },
    { id: 6, subjectTeachesCode: 'STCH-006', schoolCode: 'SCH-002', teacherCode: 'TCH-006', subjectCode: 'SUB-CALC11' },
    { id: 7, subjectTeachesCode: 'STCH-007', schoolCode: 'SCH-001', teacherCode: 'TCH-002', subjectCode: 'SUB-MATH10' },
  ];

  const subscriptions: SmartAttendanceDatabase['subscriptions'] = [
    { id: 1, subsCode: 'SUBS-001', teacherCode: 'TCH-001', dateAcquired: addDaysISO(today, -120), dateExpired: addDaysISO(today, 245) },
    { id: 2, subsCode: 'SUBS-002', teacherCode: 'TCH-002', dateAcquired: addDaysISO(today, -90), dateExpired: addDaysISO(today, 9) },
    { id: 3, subsCode: 'SUBS-003', teacherCode: 'TCH-003', dateAcquired: addDaysISO(today, -370), dateExpired: addDaysISO(today, -5) },
    { id: 4, subsCode: 'SUBS-004', teacherCode: 'TCH-004', dateAcquired: addDaysISO(today, -60), dateExpired: addDaysISO(today, 120) },
    { id: 5, subsCode: 'SUBS-005', teacherCode: 'TCH-005', dateAcquired: addDaysISO(today, -30), dateExpired: addDaysISO(today, 335) },
    { id: 6, subsCode: 'SUBS-006', teacherCode: 'TCH-006', dateAcquired: addDaysISO(today, -15), dateExpired: addDaysISO(today, 170) },
  ];

  const students: SmartAttendanceDatabase['students'] = [
    // Grade 10 Rizal (SYSD-NRH-10R)
    { id: 1, studentCode: 'STU-2026-001', schoolCode: 'SCH-001', completeName: 'Mateo Villanueva', sex: 'Male', bday: '2010-03-14', address: '18 Narra St, Quezon City', phone: '0917-555-0101', parentName: 'Roberto Villanueva', parentPhone: '0917-555-0201', status: 'Active' },
    { id: 2, studentCode: 'STU-2026-002', schoolCode: 'SCH-001', completeName: 'Sophia Mendoza', sex: 'Female', bday: '2010-07-22', address: '42 Kamias Rd, Quezon City', phone: '0917-555-0102', parentName: 'Clarissa Mendoza', parentPhone: '0917-555-0202', status: 'Active' },
    { id: 3, studentCode: 'STU-2026-003', schoolCode: 'SCH-001', completeName: 'Gabriel Reyes', sex: 'Male', bday: '2010-01-09', address: '71 Maginhawa St, Quezon City', phone: '0917-555-0103', parentName: 'Daniel Reyes', parentPhone: '0917-555-0203', status: 'Active' },
    { id: 4, studentCode: 'STU-2026-004', schoolCode: 'SCH-001', completeName: 'Isabella Torres', sex: 'Female', bday: '2010-11-02', address: '9 Scout Lozano, Quezon City', phone: '0917-555-0104', parentName: 'Lourdes Torres', parentPhone: '0917-555-0204', status: 'Active' },
    { id: 5, studentCode: 'STU-2026-005', schoolCode: 'SCH-001', completeName: 'Lucas Fernandez', sex: 'Male', bday: '2010-05-18', address: '115 Tomas Morato, Quezon City', phone: '0917-555-0105', parentName: 'Hector Fernandez', parentPhone: '0917-555-0205', status: 'Active' },
    { id: 6, studentCode: 'STU-2026-006', schoolCode: 'SCH-001', completeName: 'Camille Navarro', sex: 'Female', bday: '2010-09-29', address: '34 Anonas Ave, Quezon City', phone: '0917-555-0106', parentName: 'Teresa Navarro', parentPhone: '0917-555-0206', status: 'Active' },

    // Grade 10 Bonifacio (SYSD-NRH-10B)
    { id: 7, studentCode: 'STU-2026-007', schoolCode: 'SCH-001', completeName: 'Nathan Aquino', sex: 'Male', bday: '2010-02-11', address: '55 Aurora Blvd, Quezon City', phone: '0918-444-0107', parentName: 'Arturo Aquino', parentPhone: '0918-444-0207', status: 'Active' },
    { id: 8, studentCode: 'STU-2026-008', schoolCode: 'SCH-001', completeName: 'Hannah Ramos', sex: 'Female', bday: '2010-08-05', address: '12 Visayas Ave, Quezon City', phone: '0918-444-0108', parentName: 'Marites Ramos', parentPhone: '0918-444-0208', status: 'Active' },
    { id: 9, studentCode: 'STU-2026-009', schoolCode: 'SCH-001', completeName: 'Elijah Bautista', sex: 'Male', bday: '2010-04-27', address: '29 Mindanao Ave, Quezon City', phone: '0918-444-0109', parentName: 'Gregorio Bautista', parentPhone: '0918-444-0209', status: 'Active' },
    { id: 10, studentCode: 'STU-2026-010', schoolCode: 'SCH-001', completeName: 'Beatrice Castillo', sex: 'Female', bday: '2010-12-15', address: '63 Kalayaan Ave, Quezon City', phone: '0918-444-0110', parentName: 'Evelyn Castillo', parentPhone: '0918-444-0210', status: 'Active' },
    { id: 11, studentCode: 'STU-2026-011', schoolCode: 'SCH-001', completeName: 'Caleb Mercado', sex: 'Male', bday: '2010-06-30', address: '81 Commonwealth Ave, Quezon City', phone: '0918-444-0111', parentName: 'Ernesto Mercado', parentPhone: '0918-444-0211', status: 'Active' },

    // Grade 9 Mabini (SYSD-NRH-09M)
    { id: 12, studentCode: 'STU-2026-012', schoolCode: 'SCH-001', completeName: 'Chloe Pascual', sex: 'Female', bday: '2011-01-19', address: '22 Matino St, Quezon City', phone: '0918-444-0112', parentName: 'Grace Pascual', parentPhone: '0918-444-0212', status: 'Active' },
    { id: 13, studentCode: 'STU-2026-013', schoolCode: 'SCH-001', completeName: 'Julian Soriano', sex: 'Male', bday: '2011-04-08', address: '17 V. Luna Rd, Quezon City', phone: '0918-444-0113', parentName: 'Ramon Soriano', parentPhone: '0918-444-0213', status: 'Active' },
    { id: 14, studentCode: 'STU-2026-014', schoolCode: 'SCH-001', completeName: 'Andrea Domingo', sex: 'Female', bday: '2011-10-12', address: '93 Matalino St, Quezon City', phone: '0918-444-0114', parentName: 'Norma Domingo', parentPhone: '0918-444-0214', status: 'Active' },
    { id: 15, studentCode: 'STU-2026-015', schoolCode: 'SCH-001', completeName: 'Rafael Salazar', sex: 'Male', bday: '2011-06-03', address: '48 East Ave, Quezon City', phone: '0918-444-0115', parentName: 'Victor Salazar', parentPhone: '0918-444-0215', status: 'Active' },

    // Grade 11 Einstein (SYSD-WSA-11E)
    { id: 16, studentCode: 'STU-2026-016', schoolCode: 'SCH-002', completeName: 'Liam De Leon', sex: 'Male', bday: '2009-02-24', address: '14 Lilac St, Marikina City', phone: '0920-333-0116', parentName: 'Fernando De Leon', parentPhone: '0920-333-0216', status: 'Active' },
    { id: 17, studentCode: 'STU-2026-017', schoolCode: 'SCH-002', completeName: 'Mia Valdez', sex: 'Female', bday: '2009-05-11', address: '39 Olive St, Marikina City', phone: '0920-333-0117', parentName: 'Olivia Valdez', parentPhone: '0920-333-0217', status: 'Active' },
    { id: 18, studentCode: 'STU-2026-018', schoolCode: 'SCH-002', completeName: 'Adrian Garcia', sex: 'Male', bday: '2009-09-07', address: '72 Gil Fernando Ave, Marikina City', phone: '0920-333-0118', parentName: 'Oscar Garcia', parentPhone: '0920-333-0218', status: 'Active' },
    { id: 19, studentCode: 'STU-2026-019', schoolCode: 'SCH-002', completeName: 'Zoe Enriquez', sex: 'Female', bday: '2009-12-01', address: '108 Panorama St, Marikina City', phone: '0920-333-0119', parentName: 'Amelia Enriquez', parentPhone: '0920-333-0219', status: 'Active' },
    { id: 20, studentCode: 'STU-2026-020', schoolCode: 'SCH-002', completeName: 'Sebastian Ocampo', sex: 'Male', bday: '2009-07-16', address: '26 Chestnut St, Marikina City', phone: '0920-333-0120', parentName: 'Benito Ocampo', parentPhone: '0920-333-0220', status: 'Active' },

    // Grade 11 Curie (SYSD-WSA-11C)
    { id: 21, studentCode: 'STU-2026-021', schoolCode: 'SCH-002', completeName: 'Alyssa Lim', sex: 'Female', bday: '2009-03-28', address: '61 Shoe Ave, Marikina City', phone: '0920-333-0121', parentName: 'David Lim', parentPhone: '0920-333-0221', status: 'Active' },
    { id: 22, studentCode: 'STU-2026-022', schoolCode: 'SCH-002', completeName: 'Marco Pineda', sex: 'Male', bday: '2009-11-19', address: '84 Sumulong Hwy, Marikina City', phone: '0920-333-0122', parentName: 'Lydia Pineda', parentPhone: '0920-333-0222', status: 'Active' },
    { id: 23, studentCode: 'STU-2026-023', schoolCode: 'SCH-002', completeName: 'Patricia Tan', sex: 'Female', bday: '2009-08-22', address: '53 Redwood St, Marikina City', phone: '0920-333-0123', parentName: 'Richard Tan', parentPhone: '0920-333-0223', status: 'Active' },
    { id: 24, studentCode: 'STU-2026-024', schoolCode: 'SCH-002', completeName: 'Daniela Cruz', sex: 'Female', bday: '2009-04-04', address: '15 Acacia Rd, Marikina City', phone: '0920-333-0124', parentName: 'Sofia Cruz', parentPhone: '0920-333-0224', status: 'Transferred' },
  ];

  const school_year_section_details: SmartAttendanceDatabase['school_year_section_details'] = [
    // Grade 10 Rizal
    { id: 1, sySectionDetailsCode: 'SYSD-NRH-10R', sySectionId: 1, studentCode: 'STU-2026-001' },
    { id: 2, sySectionDetailsCode: 'SYSD-NRH-10R', sySectionId: 1, studentCode: 'STU-2026-002' },
    { id: 3, sySectionDetailsCode: 'SYSD-NRH-10R', sySectionId: 1, studentCode: 'STU-2026-003' },
    { id: 4, sySectionDetailsCode: 'SYSD-NRH-10R', sySectionId: 1, studentCode: 'STU-2026-004' },
    { id: 5, sySectionDetailsCode: 'SYSD-NRH-10R', sySectionId: 1, studentCode: 'STU-2026-005' },
    { id: 6, sySectionDetailsCode: 'SYSD-NRH-10R', sySectionId: 1, studentCode: 'STU-2026-006' },

    // Grade 10 Bonifacio
    { id: 7, sySectionDetailsCode: 'SYSD-NRH-10B', sySectionId: 2, studentCode: 'STU-2026-007' },
    { id: 8, sySectionDetailsCode: 'SYSD-NRH-10B', sySectionId: 2, studentCode: 'STU-2026-008' },
    { id: 9, sySectionDetailsCode: 'SYSD-NRH-10B', sySectionId: 2, studentCode: 'STU-2026-009' },
    { id: 10, sySectionDetailsCode: 'SYSD-NRH-10B', sySectionId: 2, studentCode: 'STU-2026-010' },
    { id: 11, sySectionDetailsCode: 'SYSD-NRH-10B', sySectionId: 2, studentCode: 'STU-2026-011' },

    // Grade 9 Mabini
    { id: 12, sySectionDetailsCode: 'SYSD-NRH-09M', sySectionId: 3, studentCode: 'STU-2026-012' },
    { id: 13, sySectionDetailsCode: 'SYSD-NRH-09M', sySectionId: 3, studentCode: 'STU-2026-013' },
    { id: 14, sySectionDetailsCode: 'SYSD-NRH-09M', sySectionId: 3, studentCode: 'STU-2026-014' },
    { id: 15, sySectionDetailsCode: 'SYSD-NRH-09M', sySectionId: 3, studentCode: 'STU-2026-015' },

    // Grade 11 Einstein
    { id: 16, sySectionDetailsCode: 'SYSD-WSA-11E', sySectionId: 4, studentCode: 'STU-2026-016' },
    { id: 17, sySectionDetailsCode: 'SYSD-WSA-11E', sySectionId: 4, studentCode: 'STU-2026-017' },
    { id: 18, sySectionDetailsCode: 'SYSD-WSA-11E', sySectionId: 4, studentCode: 'STU-2026-018' },
    { id: 19, sySectionDetailsCode: 'SYSD-WSA-11E', sySectionId: 4, studentCode: 'STU-2026-019' },
    { id: 20, sySectionDetailsCode: 'SYSD-WSA-11E', sySectionId: 4, studentCode: 'STU-2026-020' },

    // Grade 11 Curie
    { id: 21, sySectionDetailsCode: 'SYSD-WSA-11C', sySectionId: 5, studentCode: 'STU-2026-021' },
    { id: 22, sySectionDetailsCode: 'SYSD-WSA-11C', sySectionId: 5, studentCode: 'STU-2026-022' },
    { id: 23, sySectionDetailsCode: 'SYSD-WSA-11C', sySectionId: 5, studentCode: 'STU-2026-023' },
  ];

  const classes: SmartAttendanceDatabase['classes'] = [
    { id: 1, classCode: 'CLS-101', subjectCode: 'SUB-MATH10', sySectionDetailsCode: 'SYSD-NRH-10R', subjectTeachesCode: 'STCH-001', schedule: 'MWF 08:00 AM - 09:00 AM' },
    { id: 2, classCode: 'CLS-102', subjectCode: 'SUB-SCI10', sySectionDetailsCode: 'SYSD-NRH-10R', subjectTeachesCode: 'STCH-002', schedule: 'TTh 09:30 AM - 11:00 AM' },
    { id: 3, classCode: 'CLS-103', subjectCode: 'SUB-ENG10', sySectionDetailsCode: 'SYSD-NRH-10R', subjectTeachesCode: 'STCH-003', schedule: 'MWF 10:00 AM - 11:00 AM' },
    { id: 4, classCode: 'CLS-104', subjectCode: 'SUB-MATH10', sySectionDetailsCode: 'SYSD-NRH-10B', subjectTeachesCode: 'STCH-001', schedule: 'MWF 09:00 AM - 10:00 AM' },
    { id: 5, classCode: 'CLS-105', subjectCode: 'SUB-SCI10', sySectionDetailsCode: 'SYSD-NRH-10B', subjectTeachesCode: 'STCH-002', schedule: 'TTh 01:00 PM - 02:30 PM' },
    { id: 6, classCode: 'CLS-106', subjectCode: 'SUB-FIL09', sySectionDetailsCode: 'SYSD-NRH-09M', subjectTeachesCode: 'STCH-004', schedule: 'MWF 01:00 PM - 02:00 PM' },
    { id: 7, classCode: 'CLS-201', subjectCode: 'SUB-PHYS11', sySectionDetailsCode: 'SYSD-WSA-11E', subjectTeachesCode: 'STCH-005', schedule: 'TTh 08:00 AM - 09:30 AM' },
    { id: 8, classCode: 'CLS-202', subjectCode: 'SUB-CALC11', sySectionDetailsCode: 'SYSD-WSA-11C', subjectTeachesCode: 'STCH-006', schedule: 'MWF 10:30 AM - 11:30 AM' },
  ];

  const attendances: AttendanceSession[] = [];
  const attendance_details: AttendanceDetail[] = [];

  const rosterByCode = new Map<string, string[]>();
  school_year_section_details.forEach((d) => {
    const list = rosterByCode.get(d.sySectionDetailsCode) ?? [];
    list.push(d.studentCode);
    rosterByCode.set(d.sySectionDetailsCode, list);
  });

  const sessionPlans: { classCode: string; dayIndex: number; status: AttendanceSession['status']; startTime: string }[] = [
    { classCode: 'CLS-101', dayIndex: 0, status: 'Locked', startTime: '08:00' },
    { classCode: 'CLS-104', dayIndex: 1, status: 'Locked', startTime: '09:00' },
    { classCode: 'CLS-102', dayIndex: 2, status: 'Locked', startTime: '09:30' },
    { classCode: 'CLS-201', dayIndex: 3, status: 'Locked', startTime: '08:00' },
    { classCode: 'CLS-101', dayIndex: 4, status: 'Locked', startTime: '08:00' },
    { classCode: 'CLS-106', dayIndex: 5, status: 'Locked', startTime: '13:00' },
    { classCode: 'CLS-202', dayIndex: 5, status: 'Locked', startTime: '10:30' },
    { classCode: 'CLS-102', dayIndex: 6, status: 'Submitted', startTime: '09:30' },
    { classCode: 'CLS-104', dayIndex: 6, status: 'Submitted', startTime: '09:00' },
    { classCode: 'CLS-101', dayIndex: 7, status: 'Submitted', startTime: '08:00' },
    { classCode: 'CLS-201', dayIndex: 7, status: 'Submitted', startTime: '08:00' },
    { classCode: 'CLS-103', dayIndex: 8, status: 'Submitted', startTime: '10:00' },
    { classCode: 'CLS-105', dayIndex: 8, status: 'Submitted', startTime: '13:00' },
    { classCode: 'CLS-101', dayIndex: 9, status: 'Open', startTime: '08:00' },
    { classCode: 'CLS-104', dayIndex: 9, status: 'Submitted', startTime: '09:00' },
    { classCode: 'CLS-201', dayIndex: 9, status: 'Submitted', startTime: '08:00' },
  ];

  const lateProne = new Set(['STU-2026-003', 'STU-2026-005', 'STU-2026-009', 'STU-2026-018']);
  const absentProne = new Set(['STU-2026-005', 'STU-2026-011', 'STU-2026-015']);

  let attId = 1;
  let detId = 1;

  const formatArrival = (startHHMM: string, offsetMinutes: number): string => {
    const [hStr, mStr] = startHHMM.split(':');
    const total = parseInt(hStr, 10) * 60 + parseInt(mStr, 10) + offsetMinutes;
    let hh = Math.floor(total / 60);
    const mm = total % 60;
    const period = hh >= 12 ? 'PM' : 'AM';
    hh = hh % 12;
    if (hh === 0) hh = 12;
    return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')} ${period}`;
  };

  sessionPlans.forEach((plan) => {
    const cls = classes.find((c) => c.classCode === plan.classCode);
    if (!cls) return;
    const date = weekdays[plan.dayIndex] ?? weekdays[weekdays.length - 1];
    const attCode = `ATT-${date.replace(/-/g, '')}-${String(attId).padStart(2, '0')}`;

    attendances.push({
      id: attId,
      attendanceCode: attCode,
      classCode: cls.classCode,
      status: plan.status,
      date,
    });

    const roster = rosterByCode.get(cls.sySectionDetailsCode) ?? [];
    roster.forEach((studentCode, sIdx) => {
      const seedVal = (attId * 13 + sIdx * 7 + plan.dayIndex * 3) % 20;
      let remark: AttendanceRemark = 'Present';
      let isLate = false;
      let timeArrival = formatArrival(plan.startTime, -10 + (seedVal % 9));
      let note = '';

      if (absentProne.has(studentCode) && seedVal % 3 === 0) {
        remark = 'Absent';
        timeArrival = '';
        note = seedVal % 2 === 0 ? 'No prior notice' : 'Unexcused absence';
      } else if (lateProne.has(studentCode) && seedVal % 4 === 1) {
        remark = 'Late';
        isLate = true;
        timeArrival = formatArrival(plan.startTime, 12 + (seedVal % 14));
        note = 'Heavy traffic delay';
      } else if (seedVal === 17) {
        remark = 'Excused';
        timeArrival = '';
        note = 'Medical appointment';
      } else if (seedVal === 14) {
        remark = 'Late';
        isLate = true;
        timeArrival = formatArrival(plan.startTime, 10 + (seedVal % 8));
        note = 'Arrived after roll call';
      } else if (seedVal === 19) {
        remark = 'Absent';
        timeArrival = '';
        note = 'Family emergency';
      }

      attendance_details.push({
        id: detId,
        attendanceDetailCode: `ADET-${String(detId).padStart(4, '0')}`,
        attendanceCode: attCode,
        studentCode,
        remark,
        note,
        isLate,
        timeArrival,
      });
      detId++;
    });

    attId++;
  });

  return {
    users,
    schools,
    school_years,
    sections,
    school_year_sections,
    school_year_section_details,
    subjects,
    teachers,
    subject_teaches,
    subscriptions,
    students,
    classes,
    attendances,
    attendance_details,
  };
}
