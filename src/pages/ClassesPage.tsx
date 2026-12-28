import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarCheck2,
  CheckCircle2,
  ClipboardCheck,
  Info,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { BulkActionBar, SelectAllCheckbox, useBulkSelection } from '../components/ui/BulkSelectionBar';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { Pagination, usePagination } from '../components/ui/Pagination';
import { useAppData } from '../context/AppDataContext';
import { ClassRecord } from '../types/schema';
import {
  SCHEDULE_WEEKDAYS,
  formatScheduleString,
  generateCode,
  getNextId,
  minutesToTime24,
  parseSchedule,
  schedulesOverlap,
  suggestFreeTimeSlots,
  time24ToMinutes,
} from '../utils/formatters';

interface ScheduleConflict {
  kind: 'Section' | 'Teacher' | 'Subject';
  classCode: string;
  subjectName: string;
  teacherName: string;
  sectionLabel: string;
  schedule: string;
  overlapDays: string[];
}

export function ClassesPage() {
  const {
    db,
    addClass,
    updateClass,
    deleteClass,
    bulkDeleteClasses,
    getDetailsCodeForSySection,
    openAttendanceForClass,
    notify,
  } = useAppData();

  const [viewMode, setViewMode] = useState<'table' | 'timetable'>('table');
  const [search, setSearch] = useState('');
  const [schoolFilter, setSchoolFilter] = useState('ALL');
  const [teacherFilter, setTeacherFilter] = useState('ALL');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ClassRecord | null>(null);
  const [pendingDelete, setPendingDelete] = useState<ClassRecord | null>(null);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);

  // Cascading form fields: School -> School Year -> Assigned Section + Subject -> Teacher (subjectTeachesCode)
  const [classSchoolCode, setClassSchoolCode] = useState('');
  const [classSyCode, setClassSyCode] = useState('');
  const [classCode, setClassCode] = useState('');
  const [subjectCode, setSubjectCode] = useState('');
  const [subjectTeachesCode, setSubjectTeachesCode] = useState('');
  const [sySectionDetailsCode, setSySectionDetailsCode] = useState('');
  const [schedule, setSchedule] = useState('');
  const [selectedDays, setSelectedDays] = useState<string[]>(['Mon', 'Wed', 'Fri']);
  const [startTime, setStartTime] = useState('08:00');
  const [endTime, setEndTime] = useState('09:00');
  const [suggestedSlots, setSuggestedSlots] = useState<
    { startTime24: string; endTime24: string; schedule: string }[]
  >([]);
  const [formError, setFormError] = useState('');

  const lookups = useMemo(() => {
    const subjectMap = new Map(db.subjects.map((s) => [s.subjectCode, s]));
    const schoolMap = new Map(db.schools.map((s) => [s.schoolCode, s.schoolName]));
    const sySectionMap = new Map(db.school_year_sections.map((s) => [s.id, s]));
    const sectionMap = new Map(db.sections.map((s) => [s.sectionCode, s.section]));
    const syMap = new Map(db.school_years.map((s) => [s.syCode, s]));
    const teacherMap = new Map(db.teachers.map((t) => [t.teacherCode, t]));
    const subjectTeachMap = new Map(
      db.subject_teaches.map((st) => [st.subjectTeachesCode, st])
    );

    const rosterOptionsMap = new Map<
      string,
      { code: string; label: string; studentCount: number; syCode: string; schoolCode: string }
    >();

    db.school_year_section_details.forEach((d) => {
      const existing = rosterOptionsMap.get(d.sySectionDetailsCode);
      if (existing) {
        existing.studentCount += 1;
        return;
      }
      const sys = sySectionMap.get(d.sySectionId);
      const secName = sys ? sectionMap.get(sys.sectionCode) ?? sys.sectionCode : '';
      const sy = sys ? syMap.get(sys.syCode) : undefined;
      rosterOptionsMap.set(d.sySectionDetailsCode, {
        code: d.sySectionDetailsCode,
        label: sys
          ? `${sys.grade_level} - ${secName} (${sy?.schoolYear ?? sys.syCode})`
          : d.sySectionDetailsCode,
        studentCount: 1,
        syCode: sys?.syCode ?? '',
        schoolCode: sy?.schoolCode ?? '',
      });
    });

    // Ensure assigned sections without enrolled students can still resolve cleanly
    db.school_year_sections.forEach((sys) => {
      const code = getDetailsCodeForSySection(sys.id);
      if (!rosterOptionsMap.has(code)) {
        const secName = sectionMap.get(sys.sectionCode) ?? sys.sectionCode;
        const sy = syMap.get(sys.syCode);
        rosterOptionsMap.set(code, {
          code,
          label: `${sys.grade_level} - ${secName} (${sy?.schoolYear ?? sys.syCode})`,
          studentCount: 0,
          syCode: sys.syCode,
          schoolCode: sy?.schoolCode ?? '',
        });
      }
    });

    return {
      subjectMap,
      schoolMap,
      sySectionMap,
      sectionMap,
      syMap,
      teacherMap,
      subjectTeachMap,
      rosterOptionsMap,
    };
  }, [db, getDetailsCodeForSySection]);

  const filterTeachers = useMemo(() => {
    const list =
      schoolFilter === 'ALL'
        ? db.teachers
        : db.teachers.filter((t) => t.schoolCode === schoolFilter);
    return [...list].sort((a, b) => a.teacherName.localeCompare(b.teacherName));
  }, [db.teachers, schoolFilter]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.classes.filter((cls) => {
      const sub = lookups.subjectMap.get(cls.subjectCode);
      const st = lookups.subjectTeachMap.get(cls.subjectTeachesCode);
      if (schoolFilter !== 'ALL' && sub?.schoolCode !== schoolFilter) return false;
      if (teacherFilter !== 'ALL' && st?.teacherCode !== teacherFilter) return false;
      if (!q) return true;
      const rosterLabel = lookups.rosterOptionsMap.get(cls.sySectionDetailsCode)?.label ?? '';
      const teacherName = st ? lookups.teacherMap.get(st.teacherCode)?.teacherName ?? '' : '';
      return [
        cls.classCode,
        sub?.subjectName ?? '',
        cls.sySectionDetailsCode,
        cls.subjectTeachesCode,
        teacherName,
        rosterLabel,
        cls.schedule,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [db.classes, search, schoolFilter, teacherFilter, lookups]);

  const pagination = usePagination(filtered, 10);
  const selection = useBulkSelection(pagination.paginatedItems, filtered);

  // Cascading modal options
  const modalSchoolYears = useMemo(() => {
    if (!classSchoolCode) return [];
    return db.school_years
      .filter((sy) => sy.schoolCode === classSchoolCode)
      .sort((a, b) => (a.status === 'Active' ? -1 : b.status === 'Active' ? 1 : 0));
  }, [db.school_years, classSchoolCode]);

  const modalSubjects = useMemo(() => {
    if (!classSchoolCode) return [];
    return db.subjects.filter((s) => s.schoolCode === classSchoolCode);
  }, [db.subjects, classSchoolCode]);

  const modalSectionOptions = useMemo(() => {
    if (!classSchoolCode || !classSyCode) return [];
    return db.school_year_sections
      .filter((sys) => sys.syCode === classSyCode)
      .map((sys) => {
        const secName = lookups.sectionMap.get(sys.sectionCode) ?? sys.sectionCode;
        const detailsCode = getDetailsCodeForSySection(sys.id);
        const count = db.school_year_section_details.filter(
          (d) => d.sySectionId === sys.id
        ).length;
        return {
          sySectionId: sys.id,
          code: detailsCode,
          label: `${sys.grade_level} - ${secName}`,
          studentCount: count,
        };
      });
  }, [
    db.school_year_sections,
    db.school_year_section_details,
    classSchoolCode,
    classSyCode,
    lookups.sectionMap,
    getDetailsCodeForSySection,
  ]);

  const modalTeachingAssignments = useMemo(() => {
    if (!classSchoolCode || !subjectCode) return [];
    return db.subject_teaches
      .filter((st) => st.schoolCode === classSchoolCode && st.subjectCode === subjectCode)
      .map((st) => {
        const teacher = lookups.teacherMap.get(st.teacherCode);
        return {
          ...st,
          teacherName: teacher?.teacherName ?? st.teacherCode,
          teacherStatus: teacher?.status ?? 'Active',
        };
      });
  }, [db.subject_teaches, classSchoolCode, subjectCode, lookups.teacherMap]);

  // Automated Conflict Detection
  const scheduleAnalysis = useMemo(() => {
    const startMins = time24ToMinutes(startTime);
    const endMins = time24ToMinutes(endTime);
    const invalidTimeRange = endMins <= startMins;
    const noDaysSelected = selectedDays.length === 0;

    const currentTeacherCode = lookups.subjectTeachMap.get(subjectTeachesCode)?.teacherCode;
    const candidateParsed = schedule.trim()
      ? parseSchedule(schedule.trim())
      : {
          days: selectedDays,
          timeRange: '',
          startHour: startMins / 60,
          startMinutes: startMins,
          endMinutes: Math.max(endMins, startMins + 1),
        };

    const conflicts: ScheduleConflict[] = [];
    const duplicateSubjectNotice: ClassRecord[] = [];
    const blockingSchedules = [] as ReturnType<typeof parseSchedule>[];

    db.classes.forEach((cls) => {
      if (editing && cls.id === editing.id) return;

      const existingParsed = parseSchedule(cls.schedule);
      const clsTeach = lookups.subjectTeachMap.get(cls.subjectTeachesCode);
      const clsTeacherCode = clsTeach?.teacherCode;
      const clsTeacherName = clsTeacherCode
        ? lookups.teacherMap.get(clsTeacherCode)?.teacherName ?? clsTeacherCode
        : 'Unassigned';
      const clsSubName = lookups.subjectMap.get(cls.subjectCode)?.subjectName ?? cls.subjectCode;
      const clsRosterLabel =
        lookups.rosterOptionsMap.get(cls.sySectionDetailsCode)?.label ?? cls.sySectionDetailsCode;

      const sameSection =
        Boolean(sySectionDetailsCode) && cls.sySectionDetailsCode === sySectionDetailsCode;
      const sameTeacher =
        Boolean(currentTeacherCode) && Boolean(clsTeacherCode) && clsTeacherCode === currentTeacherCode;
      const sameSubjectInSection = sameSection && Boolean(subjectCode) && cls.subjectCode === subjectCode;

      if (sameSection || sameTeacher) {
        blockingSchedules.push(existingParsed);
      }

      if (!invalidTimeRange && !noDaysSelected) {
        const overlapDays = schedulesOverlap(candidateParsed, existingParsed);
        if (overlapDays.length > 0) {
          if (sameSubjectInSection) {
            conflicts.push({
              kind: 'Subject',
              classCode: cls.classCode,
              subjectName: clsSubName,
              teacherName: clsTeacherName,
              sectionLabel: clsRosterLabel,
              schedule: cls.schedule,
              overlapDays,
            });
          } else if (sameSection) {
            conflicts.push({
              kind: 'Section',
              classCode: cls.classCode,
              subjectName: clsSubName,
              teacherName: clsTeacherName,
              sectionLabel: clsRosterLabel,
              schedule: cls.schedule,
              overlapDays,
            });
          }
          if (sameTeacher && !sameSubjectInSection) {
            conflicts.push({
              kind: 'Teacher',
              classCode: cls.classCode,
              subjectName: clsSubName,
              teacherName: clsTeacherName,
              sectionLabel: clsRosterLabel,
              schedule: cls.schedule,
              overlapDays,
            });
          }
        } else if (sameSubjectInSection) {
          duplicateSubjectNotice.push(cls);
        }
      }
    });

    const durationMinutes = endMins > startMins ? endMins - startMins : 60;

    return {
      invalidTimeRange,
      noDaysSelected,
      conflicts,
      duplicateSubjectNotice,
      blockingSchedules,
      durationMinutes,
    };
  }, [
    db.classes,
    editing,
    selectedDays,
    startTime,
    endTime,
    schedule,
    sySectionDetailsCode,
    subjectCode,
    subjectTeachesCode,
    lookups,
  ]);

  const timetableByDay = useMemo(() => {
    const map = new Map<
      string,
      (ClassRecord & {
        subjectName: string;
        teacherName: string;
        sectionLabel: string;
        timeRange: string;
        startHour: number;
      })[]
    >();
    SCHEDULE_WEEKDAYS.forEach((d) => map.set(d, []));

    filtered.forEach((cls) => {
      const parsed = parseSchedule(cls.schedule);
      const sub = lookups.subjectMap.get(cls.subjectCode);
      const sectionLabel =
        lookups.rosterOptionsMap.get(cls.sySectionDetailsCode)?.label ?? cls.sySectionDetailsCode;
      const st = lookups.subjectTeachMap.get(cls.subjectTeachesCode);
      const teacherName = st
        ? lookups.teacherMap.get(st.teacherCode)?.teacherName ?? st.teacherCode
        : 'Unassigned';

      parsed.days.forEach((day) => {
        const list = map.get(day);
        if (list) {
          list.push({
            ...cls,
            subjectName: sub?.subjectName ?? cls.subjectCode,
            teacherName,
            sectionLabel,
            timeRange: parsed.timeRange || cls.schedule,
            startHour: parsed.startHour,
          });
        }
      });
    });

    map.forEach((list) => list.sort((a, b) => a.startHour - b.startHour));
    return map;
  }, [filtered, lookups]);

  const syncSchedule = (days: string[], start: string, end: string) => {
    setSchedule(formatScheduleString(days, start, end));
    setSuggestedSlots([]);
    setFormError('');
  };

  const toggleDay = (day: string) => {
    const next = selectedDays.includes(day)
      ? selectedDays.filter((d) => d !== day)
      : [...selectedDays, day];
    setSelectedDays(next);
    syncSchedule(next, startTime, endTime);
  };

  const handleAutoSuggest = () => {
    if (selectedDays.length === 0) {
      setFormError('Select at least one weekday before suggesting free time slots.');
      return;
    }
    const suggestions = suggestFreeTimeSlots(
      selectedDays,
      scheduleAnalysis.durationMinutes,
      scheduleAnalysis.blockingSchedules,
      3
    );
    setSuggestedSlots(suggestions);
    if (suggestions.length > 0) {
      setStartTime(suggestions[0].startTime24);
      setEndTime(suggestions[0].endTime24);
      setSchedule(suggestions[0].schedule);
      setFormError('');
    } else {
      notify(
        'info',
        'No free slots available',
        'Try choosing different weekdays or a shorter class duration.'
      );
    }
  };

  const handleModalSchoolChange = (nextSchool: string) => {
    setClassSchoolCode(nextSchool);
    const activeSy =
      db.school_years.find((sy) => sy.schoolCode === nextSchool && sy.status === 'Active') ??
      db.school_years.find((sy) => sy.schoolCode === nextSchool);
    const nextSyCode = activeSy?.syCode ?? '';
    setClassSyCode(nextSyCode);

    const firstSubject = db.subjects.find((s) => s.schoolCode === nextSchool);
    const nextSubjectCode = firstSubject?.subjectCode ?? '';
    setSubjectCode(nextSubjectCode);

    const firstTeach = db.subject_teaches.find(
      (st) => st.schoolCode === nextSchool && st.subjectCode === nextSubjectCode
    );
    setSubjectTeachesCode(firstTeach?.subjectTeachesCode ?? '');

    const firstSys = db.school_year_sections.find((sys) => sys.syCode === nextSyCode);
    setSySectionDetailsCode(firstSys ? getDetailsCodeForSySection(firstSys.id) : '');
    setSuggestedSlots([]);
    setFormError('');
  };

  const handleModalSyChange = (nextSyCode: string) => {
    setClassSyCode(nextSyCode);
    const firstSys = db.school_year_sections.find((sys) => sys.syCode === nextSyCode);
    setSySectionDetailsCode(firstSys ? getDetailsCodeForSySection(firstSys.id) : '');
    setSuggestedSlots([]);
    setFormError('');
  };

  const handleModalSubjectChange = (nextSubjectCode: string) => {
    setSubjectCode(nextSubjectCode);
    const firstTeach = db.subject_teaches.find(
      (st) => st.schoolCode === classSchoolCode && st.subjectCode === nextSubjectCode
    );
    setSubjectTeachesCode(firstTeach?.subjectTeachesCode ?? '');
    setSuggestedSlots([]);
    setFormError('');
  };

  const openCreate = () => {
    setEditing(null);
    setClassCode(generateCode('CLS', 100 + getNextId(db.classes)));
    setClassSchoolCode('');
    setClassSyCode('');
    setSubjectCode('');
    setSubjectTeachesCode('');
    setSySectionDetailsCode('');
    setSelectedDays(['Mon', 'Wed', 'Fri']);
    setStartTime('08:00');
    setEndTime('09:00');
    setSchedule(formatScheduleString(['Mon', 'Wed', 'Fri'], '08:00', '09:00'));
    setSuggestedSlots([]);
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = (cls: ClassRecord) => {
    const sub = lookups.subjectMap.get(cls.subjectCode);
    const roster = lookups.rosterOptionsMap.get(cls.sySectionDetailsCode);
    const derivedSchool = sub?.schoolCode ?? roster?.schoolCode ?? '';
    const derivedSy =
      roster?.syCode ??
      db.school_years.find((sy) => sy.schoolCode === derivedSchool && sy.status === 'Active')
        ?.syCode ??
      '';

    const parsed = parseSchedule(cls.schedule);
    setEditing(cls);
    setClassCode(cls.classCode);
    setClassSchoolCode(derivedSchool);
    setClassSyCode(derivedSy);
    setSubjectCode(cls.subjectCode);
    setSubjectTeachesCode(cls.subjectTeachesCode);
    setSySectionDetailsCode(cls.sySectionDetailsCode);
    setSelectedDays(parsed.days.length > 0 ? parsed.days : ['Mon', 'Wed', 'Fri']);
    setStartTime(minutesToTime24(parsed.startMinutes));
    setEndTime(minutesToTime24(parsed.endMinutes));
    setSchedule(cls.schedule);
    setSuggestedSlots([]);
    setFormError('');
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!classSchoolCode || !classSyCode) {
      setFormError('Please select a school and school year first.');
      return;
    }
    if (
      !classCode.trim() ||
      !subjectCode ||
      !subjectTeachesCode ||
      !sySectionDetailsCode ||
      !schedule.trim()
    ) {
      setFormError(
        'All fields including assigned teacher and class schedule are required.'
      );
      return;
    }
    if (scheduleAnalysis.noDaysSelected) {
      setFormError('Please select at least one day of the week.');
      return;
    }
    if (scheduleAnalysis.invalidTimeRange) {
      setFormError('End time must be later than start time.');
      return;
    }
    if (scheduleAnalysis.conflicts.length > 0) {
      setFormError(
        'Resolve the detected schedule conflict(s) before saving, or use Auto-Suggest Free Slot.'
      );
      return;
    }

    const payload = {
      classCode: classCode.trim(),
      subjectCode,
      sySectionDetailsCode,
      subjectTeachesCode,
      schedule: schedule.trim(),
    };
    const res = editing ? updateClass(editing.id, payload) : addClass(payload);
    if (!res.ok) {
      setFormError(res.error ?? 'Could not save class.');
      return;
    }
    setModalOpen(false);
  };

  const hasHardConflicts =
    scheduleAnalysis.conflicts.length > 0 ||
    scheduleAnalysis.invalidTimeRange ||
    scheduleAnalysis.noDaysSelected;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Class</h1>
          <p className="mt-1 text-sm text-slate-500">
            Organize subjects, assigned teachers, section rosters, and conflict-checked schedules.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Add Class
        </button>
      </div>

      {/* Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center flex-1">
          <div className="relative w-full sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                pagination.resetPage();
              }}
              placeholder="Search class, subject, teacher, or schedule..."
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>
          <select
            value={schoolFilter}
            onChange={(e) => {
              setSchoolFilter(e.target.value);
              setTeacherFilter('ALL');
              pagination.resetPage();
            }}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-600 focus:outline-none"
          >
            <option value="ALL">All Schools</option>
            {db.schools.map((s) => (
              <option key={s.id} value={s.schoolCode}>
                {s.schoolName}
              </option>
            ))}
          </select>
          <select
            value={teacherFilter}
            onChange={(e) => {
              setTeacherFilter(e.target.value);
              pagination.resetPage();
            }}
            disabled={filterTeachers.length === 0}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 disabled:bg-slate-50 disabled:text-slate-400 focus:border-blue-600 focus:outline-none"
          >
            <option value="ALL">
              {filterTeachers.length === 0 ? 'No Teachers' : 'All Teachers'}
            </option>
            {filterTeachers.map((t) => (
              <option key={t.id} value={t.teacherCode}>
                {t.teacherName}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 w-fit">
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              viewMode === 'table'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Table View
          </button>
          <button
            type="button"
            onClick={() => setViewMode('timetable')}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              viewMode === 'timetable'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Weekly Schedule
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<CalendarCheck2 className="h-8 w-8" />}
          title="No classes scheduled"
          description="Create a class linking a subject, assigned teacher, section roster, and schedule."
          actionLabel="Add Class"
          onAction={openCreate}
        />
      ) : viewMode === 'table' ? (
        <div className="space-y-3">
          <BulkActionBar
            selectedCount={selection.selectedCount}
            totalFilteredCount={filtered.length}
            onSelectAllFiltered={() => selection.selectIds(filtered.map((cls) => cls.id))}
            onClear={selection.clearSelection}
            onDelete={() => setConfirmBulkDelete(true)}
            deleteLabel="Delete Classes"
          />
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="w-10 px-4 py-3">
                      <SelectAllCheckbox
                        checked={selection.isAllSelected}
                        indeterminate={selection.isSomeSelected}
                        onChange={selection.toggleAll}
                        ariaLabel="Select all classes on this page"
                      />
                    </th>
                    <th className="px-5 py-3">Class Code</th>
                    <th className="px-5 py-3">Subject</th>
                    <th className="px-5 py-3">Teacher</th>
                    <th className="px-5 py-3">Section Roster</th>
                    <th className="px-5 py-3">Schedule</th>
                    <th className="px-5 py-3 text-right">Students</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {pagination.paginatedItems.map((cls) => {
                    const sub = lookups.subjectMap.get(cls.subjectCode);
                    const roster = lookups.rosterOptionsMap.get(cls.sySectionDetailsCode);
                    const st = lookups.subjectTeachMap.get(cls.subjectTeachesCode);
                    const teacher = st ? lookups.teacherMap.get(st.teacherCode) : undefined;

                    return (
                      <tr
                        key={cls.id}
                        className={`hover:bg-slate-50/70 ${selection.isSelected(cls.id) ? 'bg-blue-50/40' : ''}`}
                      >
                        <td className="w-10 px-4 py-3.5">
                          <input
                            type="checkbox"
                            checked={selection.isSelected(cls.id)}
                            onChange={() => selection.toggleOne(cls.id)}
                            aria-label={`Select ${cls.classCode}`}
                            className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600/30 cursor-pointer"
                          />
                        </td>
                        <td className="px-5 py-3.5 font-mono text-xs font-medium text-slate-700 whitespace-nowrap">
                          {cls.classCode}
                        </td>
                        <td className="px-5 py-3.5">
                          <p className="font-semibold text-slate-900">
                            {sub?.subjectName ?? cls.subjectCode}
                          </p>
                          <p className="text-xs text-slate-500">
                            {sub ? lookups.schoolMap.get(sub.schoolCode) : ''}
                          </p>
                        </td>
                        <td className="px-5 py-3.5">
                          <p className="text-xs font-semibold text-slate-800">
                            {teacher?.teacherName ?? 'Unassigned'}
                          </p>
                          <p className="font-mono text-[11px] text-slate-500">
                            {cls.subjectTeachesCode || '—'}
                          </p>
                        </td>
                        <td className="px-5 py-3.5">
                          <p className="text-xs font-medium text-slate-800">
                            {roster?.label ?? cls.sySectionDetailsCode}
                          </p>
                          <p className="font-mono text-[11px] text-slate-500">
                            {cls.sySectionDetailsCode}
                          </p>
                        </td>
                        <td className="px-5 py-3.5 font-mono text-xs text-slate-700 whitespace-nowrap tabular-nums">
                          {cls.schedule}
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono text-xs text-slate-700 tabular-nums">
                          {roster?.studentCount ?? 0}
                        </td>
                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openAttendanceForClass(cls.classCode)}
                            className="mr-2 inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-50 transition-colors"
                          >
                            <ClipboardCheck className="h-3.5 w-3.5" />
                            Attendance
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(cls)}
                            className="inline-flex rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                            aria-label={`Edit ${cls.classCode}`}
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingDelete(cls)}
                            className="ml-1 inline-flex rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700"
                            aria-label={`Delete ${cls.classCode}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination
              currentPage={pagination.page}
              totalItems={pagination.totalItems}
              pageSize={pagination.pageSize}
              onPageChange={pagination.setPage}
              onPageSizeChange={pagination.setPageSize}
            />
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {SCHEDULE_WEEKDAYS.map((day) => {
            const items = timetableByDay.get(day) ?? [];
            return (
              <div
                key={day}
                className="flex flex-col rounded-xl border border-slate-200 bg-white overflow-hidden"
              >
                <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5">
                  <h2 className="text-xs font-semibold text-slate-900">{day}</h2>
                  <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                    {items.length}
                  </span>
                </div>
                <div className="flex-1 divide-y divide-slate-100 p-3 space-y-2.5">
                  {items.length === 0 ? (
                    <p className="py-6 text-center text-xs text-slate-400">No classes</p>
                  ) : (
                    items.map((item) => (
                      <div key={`${day}-${item.id}`} className="pt-2.5 first:pt-0">
                        <p className="font-mono text-[11px] font-medium text-blue-700 tabular-nums">
                          {item.timeRange}
                        </p>
                        <p className="mt-0.5 text-xs font-semibold text-slate-900">
                          {item.subjectName}
                        </p>
                        <p className="text-[11px] text-slate-600 truncate">
                          {item.teacherName}
                        </p>
                        <p className="text-[11px] text-slate-400 truncate">
                          {item.classCode} · {item.sectionLabel}
                        </p>
                        <button
                          type="button"
                          onClick={() => openAttendanceForClass(item.classCode)}
                          className="mt-1.5 text-[11px] font-semibold text-blue-700 hover:text-blue-800"
                        >
                          Take Attendance
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add/Edit Class Modal with Cascading Selectors & Automated Conflict Detection */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Class' : 'Add Class'}
        description="Select school, year, section, subject, and assigned teacher. Conflicts are detected automatically."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {formError}
            </p>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">1. School</label>
              <select
                value={classSchoolCode}
                onChange={(e) => handleModalSchoolChange(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                required
              >
                <option value="">Select a school...</option>
                {db.schools.map((s) => (
                  <option key={s.id} value={s.schoolCode}>
                    {s.schoolName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">2. School Year</label>
              <select
                value={classSyCode}
                disabled={!classSchoolCode || modalSchoolYears.length === 0}
                onChange={(e) => handleModalSyChange(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-50 disabled:text-slate-400 focus:border-blue-600 focus:outline-none"
                required
              >
                <option value="">
                  {!classSchoolCode
                    ? 'Select a school first...'
                    : modalSchoolYears.length === 0
                      ? 'No school years'
                      : 'Select a school year...'}
                </option>
                {modalSchoolYears.map((sy) => (
                  <option key={sy.id} value={sy.syCode}>
                    {sy.schoolYear} ({sy.status})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Class Code</label>
              <input
                type="text"
                value={classCode}
                onChange={(e) => setClassCode(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-blue-600 focus:outline-none"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                3. Assigned Section Roster
              </label>
              <select
                value={sySectionDetailsCode}
                disabled={!classSyCode || modalSectionOptions.length === 0}
                onChange={(e) => {
                  setSySectionDetailsCode(e.target.value);
                  setSuggestedSlots([]);
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-50 disabled:text-slate-400 focus:border-blue-600 focus:outline-none"
                required
              >
                <option value="">
                  {!classSyCode
                    ? 'Select a school year first...'
                    : modalSectionOptions.length === 0
                      ? 'No sections assigned'
                      : 'Select a section...'}
                </option>
                {modalSectionOptions.map((opt) => (
                  <option key={opt.sySectionId} value={opt.code}>
                    {opt.label} · {opt.studentCount} student{opt.studentCount === 1 ? '' : 's'}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">4. Subject</label>
              <select
                value={subjectCode}
                disabled={!classSchoolCode || modalSubjects.length === 0}
                onChange={(e) => handleModalSubjectChange(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-50 disabled:text-slate-400 focus:border-blue-600 focus:outline-none"
                required
              >
                <option value="">
                  {!classSchoolCode
                    ? 'Select a school first...'
                    : modalSubjects.length === 0
                      ? 'No subjects for this school'
                      : 'Select a subject...'}
                </option>
                {modalSubjects.map((sub) => (
                  <option key={sub.id} value={sub.subjectCode}>
                    {sub.subjectName} ({sub.subjectCode})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                5. Teacher Assignment
              </label>
              <select
                value={subjectTeachesCode}
                disabled={!subjectCode || modalTeachingAssignments.length === 0}
                onChange={(e) => {
                  setSubjectTeachesCode(e.target.value);
                  setSuggestedSlots([]);
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-50 disabled:text-slate-400 focus:border-blue-600 focus:outline-none"
                required
              >
                <option value="">
                  {!subjectCode
                    ? 'Select a subject first...'
                    : modalTeachingAssignments.length === 0
                      ? 'No teacher assigned to subject'
                      : 'Select teaching assignment...'}
                </option>
                {modalTeachingAssignments.map((st) => (
                  <option key={st.id} value={st.subjectTeachesCode}>
                    {st.teacherName} ({st.subjectTeachesCode})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {subjectCode && modalTeachingAssignments.length === 0 && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                No teacher is assigned to this subject yet. Open <strong>Teacher → Subject Assignments</strong> to link a teacher before scheduling.
              </span>
            </div>
          )}

          {/* Interactive Schedule Builder + Automated Free-Slot Suggestions */}
          <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-700">Automated Schedule Builder</p>
              <button
                type="button"
                onClick={handleAutoSuggest}
                disabled={!classSchoolCode || (!sySectionDetailsCode && !subjectTeachesCode)}
                className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-white px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-50 disabled:opacity-40 disabled:pointer-events-none transition-colors whitespace-nowrap shrink-0"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Auto-Suggest Free Slot
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {SCHEDULE_WEEKDAYS.map((day) => {
                const active = selectedDays.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => toggleDay(day)}
                    className={`rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors ${
                      active
                        ? 'border-blue-700 bg-blue-700 text-white'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {day}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600">Start Time</label>
                <input
                  type="time"
                  value={startTime}
                  onChange={(e) => {
                    setStartTime(e.target.value);
                    syncSchedule(selectedDays, e.target.value, endTime);
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs tabular-nums focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600">End Time</label>
                <input
                  type="time"
                  value={endTime}
                  onChange={(e) => {
                    setEndTime(e.target.value);
                    syncSchedule(selectedDays, startTime, e.target.value);
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs tabular-nums focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>

            {suggestedSlots.length > 0 && (
              <div className="pt-1">
                <p className="text-[11px] font-medium text-slate-500">
                  Conflict-free options ({scheduleAnalysis.durationMinutes} min):
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {suggestedSlots.map((slot) => {
                    const isPicked = schedule === slot.schedule;
                    return (
                      <button
                        key={slot.schedule}
                        type="button"
                        onClick={() => {
                          setStartTime(slot.startTime24);
                          setEndTime(slot.endTime24);
                          setSchedule(slot.schedule);
                          setFormError('');
                        }}
                        className={`rounded-md border px-2.5 py-1 font-mono text-[11px] font-medium tabular-nums transition-colors ${
                          isPicked
                            ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-blue-400 hover:text-blue-700'
                        }`}
                      >
                        {slot.schedule}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">Schedule String</label>
            <input
              type="text"
              value={schedule}
              onChange={(e) => {
                setSchedule(e.target.value);
                setFormError('');
              }}
              placeholder="e.g. MWF 08:00 AM - 09:00 AM"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-blue-600 focus:outline-none"
              required
            />
          </div>

          {/* Real-time Conflict Detection Panel */}
          {scheduleAnalysis.invalidTimeRange ? (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>End time must be later than start time.</span>
            </div>
          ) : scheduleAnalysis.noDaysSelected ? (
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>Select at least one weekday to run conflict detection.</span>
            </div>
          ) : scheduleAnalysis.conflicts.length > 0 ? (
            <div className="space-y-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
              <div className="flex items-center gap-2 font-semibold">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>
                  {scheduleAnalysis.conflicts.length} Schedule Conflict
                  {scheduleAnalysis.conflicts.length === 1 ? '' : 's'} Detected
                </span>
              </div>
              <ul className="space-y-1.5 pl-6 list-disc">
                {scheduleAnalysis.conflicts.map((c, idx) => (
                  <li key={`${c.kind}-${c.classCode}-${idx}`}>
                    <span className="font-semibold">{c.kind} conflict</span> with{' '}
                    <span className="font-mono font-medium">{c.classCode}</span> ({c.subjectName}
                    {c.kind === 'Teacher' ? ` · ${c.sectionLabel}` : ` · ${c.teacherName}`}) on{' '}
                    <span className="font-semibold">{c.overlapDays.join(', ')}</span> —{' '}
                    <span className="font-mono tabular-nums">{c.schedule}</span>
                  </li>
                ))}
              </ul>
              <p className="pl-6 text-[11px] text-red-700">
                Click <strong>Auto-Suggest Free Slot</strong> above to jump to an open time slot.
              </p>
            </div>
          ) : (sySectionDetailsCode || subjectTeachesCode) && schedule.trim() ? (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>No schedule conflicts detected for this section or teacher.</span>
            </div>
          ) : null}

          {/* Non-blocking informational notice if same subject exists on section at a different time */}
          {scheduleAnalysis.duplicateSubjectNotice.length > 0 &&
            scheduleAnalysis.conflicts.length === 0 && (
              <div className="flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-800">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  Note: This subject is already scheduled for the selected section at a different time (
                  {scheduleAnalysis.duplicateSubjectNotice
                    .map((c) => `${c.classCode}: ${c.schedule}`)
                    .join(', ')}
                  ).
                </span>
              </div>
            )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={
                !classSchoolCode ||
                !classSyCode ||
                !subjectCode ||
                !subjectTeachesCode ||
                !sySectionDetailsCode ||
                hasHardConflicts
              }
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-40 disabled:pointer-events-none"
            >
              {editing ? 'Save Changes' : 'Create Class'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete Class"
        message={`Delete class "${pendingDelete?.classCode}"? Classes with existing attendance sessions cannot be deleted.`}
        confirmLabel="Delete"
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) {
            const res = deleteClass(pendingDelete.id);
            if (!res.ok) notify('error', 'Cannot delete class', res.error);
          }
          setPendingDelete(null);
        }}
      />

      <ConfirmDialog
        open={confirmBulkDelete}
        title="Delete Selected Classes"
        message={`Delete ${selection.selectedCount} selected class(es)? Classes with existing attendance sessions will be skipped safely.`}
        confirmLabel={`Delete (${selection.selectedCount})`}
        onCancel={() => setConfirmBulkDelete(false)}
        onConfirm={() => {
          bulkDeleteClasses(selection.getSelectedArray());
          selection.clearSelection();
          setConfirmBulkDelete(false);
        }}
      />
    </div>
  );
}
