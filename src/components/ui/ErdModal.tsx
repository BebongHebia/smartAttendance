import { useState } from 'react';
import { useAppData } from '../../context/AppDataContext';
import { Modal } from './Modal';

interface ErdModalProps {
  open: boolean;
  onClose: () => void;
}

export function ErdModal({ open, onClose }: ErdModalProps) {
  const { db } = useAppData();
  const [imgError, setImgError] = useState(false);

  const tables = [
    { name: 'users', count: db.users.length, fields: 'id, userCode, completeName, username, password' },
    { name: 'schools', count: db.schools.length, fields: 'id, schoolCode, schoolName, address, status' },
    { name: 'school_years', count: db.school_years.length, fields: 'id, syCode, schoolCode, schoolYear, status' },
    { name: 'sections', count: db.sections.length, fields: 'id, sectionCode, schoolCode, section, status' },
    { name: 'school_year_sections', count: db.school_year_sections.length, fields: 'id, syCode, sectionCode, grade_level' },
    { name: 'school_year_section_details', count: db.school_year_section_details.length, fields: 'id, sySectionDetailsCode, studentCode' },
    { name: 'subjects', count: db.subjects.length, fields: 'id, subjectCode, schoolCode, subjectName' },
    { name: 'teachers', count: db.teachers.length, fields: 'id, teacherCode, schoolCode, teacherName, status' },
    { name: 'subject_teaches', count: db.subject_teaches.length, fields: 'id, subjectTeachesCode, schoolCode, teacherCode, subjectCode' },
    { name: 'subscriptions', count: db.subscriptions.length, fields: 'id, subsCode, teacherCode, dateAcquired, dateExpired' },
    { name: 'students', count: db.students.length, fields: 'id, studentCode, schoolCode, completeName, sex, bday, address, phone, parentName, parentPhone, status' },
    { name: 'classes', count: db.classes.length, fields: 'id, classCode, subjectCode, sySectionDetailsCode, subjectTeachesCode, schedule' },
    { name: 'attendances', count: db.attendances.length, fields: 'id, attendanceCode, classCode, status, date' },
    { name: 'attendance_details', count: db.attendance_details.length, fields: 'id, attendanceDetailCode, attendanceCode, studentCode, remark, isLate, timeArrival' },
  ];

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Smart Attendance Database Schema (ERD)"
      description="Entity relationship reference aligned with live records stored in this workspace."
      maxWidthClass="max-w-4xl"
    >
      <div className="space-y-6">
        {!imgError && (
          <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50 p-3">
            <img
              src="/assets/aistudio/Smart_Attendance.drawio_d9e74e26.png"
              alt="Smart Attendance Entity Relationship Diagram"
              className="mx-auto max-h-[420px] w-auto object-contain"
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
            />
          </div>
        )}

        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="px-4 py-2.5">Table</th>
                <th className="px-4 py-2.5">Fields</th>
                <th className="px-4 py-2.5 text-right">Records</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {tables.map((t) => (
                <tr key={t.name} className="hover:bg-slate-50/70">
                  <td className="px-4 py-2.5 font-mono text-xs font-medium text-slate-900 whitespace-nowrap">
                    {t.name}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-xs text-slate-500">
                    {t.fields}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono text-xs font-semibold text-slate-800 tabular-nums">
                    {t.count}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Modal>
  );
}
