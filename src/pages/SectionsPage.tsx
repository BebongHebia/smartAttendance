import React, { useMemo, useState } from 'react';
import { Layers, Pencil, Plus, Search, Trash2, UserMinus, UserPlus } from 'lucide-react';
import { BulkActionBar, SelectAllCheckbox, useBulkSelection } from '../components/ui/BulkSelectionBar';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { Pagination, usePagination } from '../components/ui/Pagination';
import { StatusText } from '../components/ui/StatusText';
import { useAppData } from '../context/AppDataContext';
import { RecordStatus, SchoolYearSection, Section } from '../types/schema';
import { generateCode, getNextId } from '../utils/formatters';

type SectionTab = 'sections' | 'assignments' | 'roster';

const GRADE_LEVELS = [
  'Grade 7',
  'Grade 8',
  'Grade 9',
  'Grade 10',
  'Grade 11',
  'Grade 12',
];

export function SectionsPage() {
  const {
    db,
    addSection,
    updateSection,
    deleteSection,
    bulkDeleteSections,
    addSchoolYearSection,
    updateSchoolYearSection,
    deleteSchoolYearSection,
    bulkDeleteSchoolYearSections,
    enrollStudentInSection,
    unenrollStudentFromSection,
    bulkUnenrollStudents,
    getDetailsCodeForSySection,
    notify,
  } = useAppData();

  const [tab, setTab] = useState<SectionTab>('sections');
  const [search, setSearch] = useState('');
  const [schoolFilter, setSchoolFilter] = useState('ALL');

  // Section CRUD modal state
  const [secModalOpen, setSecModalOpen] = useState(false);
  const [editingSec, setEditingSec] = useState<Section | null>(null);
  const [pendingDeleteSec, setPendingDeleteSec] = useState<Section | null>(null);
  const [sectionCode, setSectionCode] = useState('');
  const [secSchoolCode, setSecSchoolCode] = useState('');
  const [sectionName, setSectionName] = useState('');
  const [secStatus, setSecStatus] = useState<RecordStatus>('Active');
  const [secError, setSecError] = useState('');

  // School Year Section Assignment modal state (School -> Active School Year + School Sections)
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [editingAssign, setEditingAssign] = useState<SchoolYearSection | null>(null);
  const [pendingDeleteAssign, setPendingDeleteAssign] = useState<SchoolYearSection | null>(null);
  const [assignSchoolCode, setAssignSchoolCode] = useState('');
  const [assignSyCode, setAssignSyCode] = useState('');
  const [assignSectionCode, setAssignSectionCode] = useState('');
  const [assignGradeLevel, setAssignGradeLevel] = useState('Grade 10');
  const [assignError, setAssignError] = useState('');

  // Roster enrollment state (School -> School Year -> Assigned Section -> Students of that School)
  const [rosterSchoolCode, setRosterSchoolCode] = useState<string>('');
  const [rosterSyCode, setRosterSyCode] = useState<string>('');
  const [selectedSySectionId, setSelectedSySectionId] = useState<number>(0);
  const [studentToEnroll, setStudentToEnroll] = useState('');
  const [customDetailsCode, setCustomDetailsCode] = useState('');

  const [confirmBulkDeleteSec, setConfirmBulkDeleteSec] = useState(false);
  const [confirmBulkDeleteAssign, setConfirmBulkDeleteAssign] = useState(false);
  const [confirmBulkUnenroll, setConfirmBulkUnenroll] = useState(false);

  const schoolMap = useMemo(
    () => new Map(db.schools.map((s) => [s.schoolCode, s.schoolName])),
    [db.schools]
  );
  const syMap = useMemo(() => new Map(db.school_years.map((sy) => [sy.syCode, sy])), [db.school_years]);
  const sectionMap = useMemo(() => new Map(db.sections.map((s) => [s.sectionCode, s])), [db.sections]);
  const studentMap = useMemo(() => new Map(db.students.map((s) => [s.studentCode, s])), [db.students]);

  const filteredSections = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.sections.filter((s) => {
      if (schoolFilter !== 'ALL' && s.schoolCode !== schoolFilter) return false;
      if (!q) return true;
      return (
        s.sectionCode.toLowerCase().includes(q) ||
        s.section.toLowerCase().includes(q) ||
        (schoolMap.get(s.schoolCode) ?? '').toLowerCase().includes(q)
      );
    });
  }, [db.sections, search, schoolFilter, schoolMap]);

  const filteredAssignments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.school_year_sections.filter((sys) => {
      const sy = syMap.get(sys.syCode);
      const sec = sectionMap.get(sys.sectionCode);
      if (schoolFilter !== 'ALL' && sy?.schoolCode !== schoolFilter) return false;
      if (!q) return true;
      return [sys.syCode, sy?.schoolYear ?? '', sec?.section ?? '', sys.grade_level]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [db.school_year_sections, syMap, sectionMap, schoolFilter, search]);

  // Cascading options for Assign Section modal
  const activeSchoolYearsForAssign = useMemo(() => {
    if (!assignSchoolCode) return [];
    return db.school_years.filter(
      (sy) =>
        sy.schoolCode === assignSchoolCode &&
        (sy.status === 'Active' || (editingAssign && sy.syCode === editingAssign.syCode))
    );
  }, [db.school_years, assignSchoolCode, editingAssign]);

  const sectionsForAssign = useMemo(() => {
    if (!assignSchoolCode) return [];
    return db.sections.filter(
      (sec) =>
        sec.schoolCode === assignSchoolCode &&
        (sec.status === 'Active' || (editingAssign && sec.sectionCode === editingAssign.sectionCode))
    );
  }, [db.sections, assignSchoolCode, editingAssign]);

  // Cascading options for Enrollment Roster tab
  const schoolYearsForRoster = useMemo(() => {
    if (!rosterSchoolCode) return [];
    return db.school_years
      .filter((sy) => sy.schoolCode === rosterSchoolCode)
      .sort((a, b) => (a.status === 'Active' ? -1 : b.status === 'Active' ? 1 : 0));
  }, [db.school_years, rosterSchoolCode]);

  const assignedSectionsForRoster = useMemo(() => {
    if (!rosterSchoolCode || !rosterSyCode) return [];
    return db.school_year_sections.filter((sys) => sys.syCode === rosterSyCode);
  }, [db.school_year_sections, rosterSchoolCode, rosterSyCode]);

  const activeSySection = useMemo(() => {
    if (!selectedSySectionId) return null;
    return assignedSectionsForRoster.find((s) => s.id === selectedSySectionId) ?? null;
  }, [assignedSectionsForRoster, selectedSySectionId]);

  const activeRosterDetails = useMemo(() => {
    if (!activeSySection) return [];
    return db.school_year_section_details.filter(
      (d) => d.sySectionId === activeSySection.id
    );
  }, [db.school_year_section_details, activeSySection]);

  const activeDetailsCode = useMemo(() => {
    if (!activeSySection) return '';
    return getDetailsCodeForSySection(activeSySection.id);
  }, [activeSySection, getDetailsCodeForSySection]);

  const eligibleStudents = useMemo(() => {
    if (!rosterSchoolCode || !activeSySection) return [];
    const enrolledCodes = new Set(activeRosterDetails.map((d) => d.studentCode));
    return db.students.filter(
      (st) =>
        st.schoolCode === rosterSchoolCode &&
        !enrolledCodes.has(st.studentCode) &&
        st.status === 'Active'
    );
  }, [rosterSchoolCode, activeSySection, activeRosterDetails, db.students]);

  // Pagination hooks
  const sectionsPagination = usePagination(filteredSections, 10);
  const assignmentsPagination = usePagination(filteredAssignments, 10);
  const rosterPagination = usePagination(activeRosterDetails, 10);

  const secSelection = useBulkSelection(sectionsPagination.paginatedItems, filteredSections);
  const assignSelection = useBulkSelection(assignmentsPagination.paginatedItems, filteredAssignments);
  const rosterSelection = useBulkSelection(rosterPagination.paginatedItems, activeRosterDetails);

  const openCreateSection = () => {
    setEditingSec(null);
    setSectionCode(generateCode('SEC', getNextId(db.sections)));
    setSecSchoolCode(db.schools[0]?.schoolCode ?? '');
    setSectionName('');
    setSecStatus('Active');
    setSecError('');
    setSecModalOpen(true);
  };

  const openEditSection = (sec: Section) => {
    setEditingSec(sec);
    setSectionCode(sec.sectionCode);
    setSecSchoolCode(sec.schoolCode);
    setSectionName(sec.section);
    setSecStatus(sec.status);
    setSecError('');
    setSecModalOpen(true);
  };

  const handleSectionSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!sectionCode.trim() || !secSchoolCode || !sectionName.trim()) {
      setSecError('All required fields must be filled in.');
      return;
    }
    const payload = {
      sectionCode: sectionCode.trim(),
      schoolCode: secSchoolCode,
      section: sectionName.trim(),
      status: secStatus,
    };
    const res = editingSec ? updateSection(editingSec.id, payload) : addSection(payload);
    if (!res.ok) {
      setSecError(res.error ?? 'Could not save section.');
      return;
    }
    setSecModalOpen(false);
  };

  const openCreateAssign = () => {
    setEditingAssign(null);
    setAssignSchoolCode('');
    setAssignSyCode('');
    setAssignSectionCode('');
    setAssignGradeLevel('Grade 10');
    setAssignError('');
    setAssignModalOpen(true);
  };

  const openEditAssign = (sys: SchoolYearSection) => {
    const sy = syMap.get(sys.syCode);
    setEditingAssign(sys);
    setAssignSchoolCode(sy?.schoolCode ?? '');
    setAssignSyCode(sys.syCode);
    setAssignSectionCode(sys.sectionCode);
    setAssignGradeLevel(sys.grade_level);
    setAssignError('');
    setAssignModalOpen(true);
  };

  const handleAssignSchoolChange = (nextSchool: string) => {
    setAssignSchoolCode(nextSchool);
    const activeSys = db.school_years.filter(
      (sy) => sy.schoolCode === nextSchool && sy.status === 'Active'
    );
    const secs = db.sections.filter(
      (sec) => sec.schoolCode === nextSchool && sec.status === 'Active'
    );
    setAssignSyCode(activeSys[0]?.syCode ?? '');
    setAssignSectionCode(secs[0]?.sectionCode ?? '');
    setAssignError('');
  };

  const handleAssignSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignSchoolCode) {
      setAssignError('Please select a school first.');
      return;
    }
    if (!assignSyCode || !assignSectionCode || !assignGradeLevel.trim()) {
      setAssignError('Please select an active school year, section, and grade level.');
      return;
    }
    const payload = {
      syCode: assignSyCode,
      sectionCode: assignSectionCode,
      grade_level: assignGradeLevel.trim(),
    };
    const detailsCode = `SYSD-${assignSectionCode.replace(/[^A-Za-z0-9]/g, '').slice(-4)}`;
    const res = editingAssign
      ? updateSchoolYearSection(editingAssign.id, payload)
      : addSchoolYearSection(payload, detailsCode);
    if (!res.ok) {
      setAssignError(res.error ?? 'Could not save assignment.');
      return;
    }
    setAssignModalOpen(false);
  };

  const handleRosterSchoolChange = (nextSchool: string) => {
    setRosterSchoolCode(nextSchool);
    setRosterSyCode('');
    setSelectedSySectionId(0);
    setStudentToEnroll('');
    setCustomDetailsCode('');
    rosterPagination.resetPage();
  };

  const handleRosterSyChange = (nextSy: string) => {
    setRosterSyCode(nextSy);
    setSelectedSySectionId(0);
    setStudentToEnroll('');
    setCustomDetailsCode('');
    rosterPagination.resetPage();
  };

  const handleRosterSectionChange = (nextId: number) => {
    setSelectedSySectionId(nextId);
    setStudentToEnroll('');
    setCustomDetailsCode('');
    rosterPagination.resetPage();
  };

  const handleManageRosterShortcut = (sys: SchoolYearSection) => {
    const sy = syMap.get(sys.syCode);
    setRosterSchoolCode(sy?.schoolCode ?? '');
    setRosterSyCode(sys.syCode);
    setSelectedSySectionId(sys.id);
    setCustomDetailsCode('');
    setStudentToEnroll('');
    rosterPagination.resetPage();
    setTab('roster');
  };

  const handleEnroll = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSySection || !studentToEnroll) return;
    const codeToUse = customDetailsCode.trim() || activeDetailsCode;
    const res = enrollStudentInSection(activeSySection.id, codeToUse, studentToEnroll);
    if (!res.ok) {
      notify('error', 'Enrollment failed', res.error);
      return;
    }
    setStudentToEnroll('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Section</h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage sections, grade-level assignments per school year, and enrolled student rosters.
          </p>
        </div>

        {tab === 'sections' && (
          <button
            type="button"
            onClick={openCreateSection}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            Add Section
          </button>
        )}
        {tab === 'assignments' && (
          <button
            type="button"
            onClick={openCreateAssign}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            Assign Section
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 w-fit">
        {(
          [
            { id: 'sections', label: `Sections (${db.sections.length})` },
            { id: 'assignments', label: `School Year Assignments (${db.school_year_sections.length})` },
            { id: 'roster', label: 'Enrollment Roster' },
          ] as { id: SectionTab; label: string }[]
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              tab === t.id
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab !== 'roster' && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative w-full sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                sectionsPagination.resetPage();
                assignmentsPagination.resetPage();
              }}
              placeholder="Search section, grade level, or code..."
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>
          <select
            value={schoolFilter}
            onChange={(e) => {
              setSchoolFilter(e.target.value);
              sectionsPagination.resetPage();
              assignmentsPagination.resetPage();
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
        </div>
      )}

      {tab === 'sections' &&
        (filteredSections.length === 0 ? (
          <EmptyState
            icon={<Layers className="h-8 w-8" />}
            title="No sections found"
            description="Create a section record to assign grade levels and enroll students."
            actionLabel="Add Section"
            onAction={openCreateSection}
          />
        ) : (
          <div className="space-y-3">
            <BulkActionBar
              selectedCount={secSelection.selectedCount}
              totalFilteredCount={filteredSections.length}
              onSelectAllFiltered={() => secSelection.selectIds(filteredSections.map((s) => s.id))}
              onClear={secSelection.clearSelection}
              onDelete={() => setConfirmBulkDeleteSec(true)}
              deleteLabel="Delete Sections"
            />
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="w-10 px-4 py-3">
                        <SelectAllCheckbox
                          checked={secSelection.isAllSelected}
                          indeterminate={secSelection.isSomeSelected}
                          onChange={secSelection.toggleAll}
                          ariaLabel="Select all sections on this page"
                        />
                      </th>
                      <th className="px-5 py-3">Section Code</th>
                      <th className="px-5 py-3">Section Name</th>
                      <th className="px-5 py-3">School</th>
                      <th className="px-5 py-3 text-right">SY Offerings</th>
                      <th className="px-5 py-3">Status</th>
                      <th className="px-5 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {sectionsPagination.paginatedItems.map((sec) => {
                      const offerings = db.school_year_sections.filter(
                        (sys) => sys.sectionCode === sec.sectionCode
                      ).length;
                      return (
                        <tr
                          key={sec.id}
                          className={`hover:bg-slate-50/70 ${secSelection.isSelected(sec.id) ? 'bg-blue-50/40' : ''}`}
                        >
                          <td className="w-10 px-4 py-3.5">
                            <input
                              type="checkbox"
                              checked={secSelection.isSelected(sec.id)}
                              onChange={() => secSelection.toggleOne(sec.id)}
                              aria-label={`Select ${sec.section}`}
                              className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600/30 cursor-pointer"
                            />
                          </td>
                          <td className="px-5 py-3.5 font-mono text-xs font-medium text-slate-700 whitespace-nowrap">
                            {sec.sectionCode}
                          </td>
                          <td className="px-5 py-3.5 font-semibold text-slate-900">
                            {sec.section}
                          </td>
                          <td className="px-5 py-3.5 text-slate-600">
                            {schoolMap.get(sec.schoolCode) ?? sec.schoolCode}
                          </td>
                          <td className="px-5 py-3.5 text-right font-mono text-xs text-slate-700 tabular-nums">
                            {offerings}
                          </td>
                          <td className="px-5 py-3.5 whitespace-nowrap">
                            <StatusText status={sec.status} />
                          </td>
                          <td className="px-5 py-3.5 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => openEditSection(sec)}
                              className="inline-flex rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                              aria-label={`Edit ${sec.section}`}
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setPendingDeleteSec(sec)}
                              className="ml-1 inline-flex rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700"
                              aria-label={`Delete ${sec.section}`}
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
                currentPage={sectionsPagination.page}
                totalItems={sectionsPagination.totalItems}
                pageSize={sectionsPagination.pageSize}
                onPageChange={sectionsPagination.setPage}
                onPageSizeChange={sectionsPagination.setPageSize}
              />
            </div>
          </div>
        ))}

      {tab === 'assignments' &&
        (filteredAssignments.length === 0 ? (
          <EmptyState
            icon={<Layers className="h-8 w-8" />}
            title="No school year assignments"
            description="Assign a section and grade level to an academic school year."
            actionLabel="Assign Section"
            onAction={openCreateAssign}
          />
        ) : (
          <div className="space-y-3">
            <BulkActionBar
              selectedCount={assignSelection.selectedCount}
              totalFilteredCount={filteredAssignments.length}
              onSelectAllFiltered={() => assignSelection.selectIds(filteredAssignments.map((a) => a.id))}
              onClear={assignSelection.clearSelection}
              onDelete={() => setConfirmBulkDeleteAssign(true)}
              deleteLabel="Remove Assignments"
            />
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="w-10 px-4 py-3">
                        <SelectAllCheckbox
                          checked={assignSelection.isAllSelected}
                          indeterminate={assignSelection.isSomeSelected}
                          onChange={assignSelection.toggleAll}
                          ariaLabel="Select all assignments on this page"
                        />
                      </th>
                      <th className="px-5 py-3">School Year</th>
                      <th className="px-5 py-3">School</th>
                      <th className="px-5 py-3">Grade Level</th>
                      <th className="px-5 py-3">Section</th>
                      <th className="px-5 py-3">Roster Code</th>
                      <th className="px-5 py-3 text-right">Enrolled</th>
                      <th className="px-5 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {assignmentsPagination.paginatedItems.map((sys) => {
                      const sy = syMap.get(sys.syCode);
                      const sec = sectionMap.get(sys.sectionCode);
                      const enrolledCount = db.school_year_section_details.filter(
                        (d) => d.sySectionId === sys.id
                      ).length;
                      const detailsCode = getDetailsCodeForSySection(sys.id);
                      return (
                        <tr
                          key={sys.id}
                          className={`hover:bg-slate-50/70 ${assignSelection.isSelected(sys.id) ? 'bg-blue-50/40' : ''}`}
                        >
                          <td className="w-10 px-4 py-3.5">
                            <input
                              type="checkbox"
                              checked={assignSelection.isSelected(sys.id)}
                              onChange={() => assignSelection.toggleOne(sys.id)}
                              aria-label={`Select assignment ${sec?.section ?? sys.sectionCode}`}
                              className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600/30 cursor-pointer"
                            />
                          </td>
                          <td className="px-5 py-3.5 tabular-nums">
                            <p className="font-medium text-slate-900">{sy?.schoolYear ?? sys.syCode}</p>
                            <p className="font-mono text-xs text-slate-500">{sys.syCode}</p>
                          </td>
                          <td className="px-5 py-3.5 text-xs text-slate-600">
                            {sy ? schoolMap.get(sy.schoolCode) : '—'}
                          </td>
                          <td className="px-5 py-3.5 font-medium text-slate-900 whitespace-nowrap">
                            {sys.grade_level}
                          </td>
                          <td className="px-5 py-3.5 text-slate-700">
                            {sec?.section ?? sys.sectionCode}
                          </td>
                          <td className="px-5 py-3.5 font-mono text-xs text-slate-600 whitespace-nowrap">
                            {detailsCode}
                          </td>
                          <td className="px-5 py-3.5 text-right font-mono text-xs font-semibold text-slate-800 tabular-nums">
                            {enrolledCount}
                          </td>
                          <td className="px-5 py-3.5 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => handleManageRosterShortcut(sys)}
                              className="mr-2 text-xs font-semibold text-blue-700 hover:text-blue-800"
                            >
                              Manage Roster
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditAssign(sys)}
                              className="inline-flex rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                              aria-label="Edit assignment"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setPendingDeleteAssign(sys)}
                              className="ml-1 inline-flex rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700"
                              aria-label="Delete assignment"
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
                currentPage={assignmentsPagination.page}
                totalItems={assignmentsPagination.totalItems}
                pageSize={assignmentsPagination.pageSize}
                onPageChange={assignmentsPagination.setPage}
                onPageSizeChange={assignmentsPagination.setPageSize}
              />
            </div>
          </div>
        ))}

      {tab === 'roster' && (
        <div className="space-y-5">
          {/* Cascading Selection: School -> School Year -> Assigned Section */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  1. School
                </label>
                <select
                  value={rosterSchoolCode}
                  onChange={(e) => handleRosterSchoolChange(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  <option value="">Select a school...</option>
                  {db.schools.map((s) => (
                    <option key={s.id} value={s.schoolCode}>
                      {s.schoolName} ({s.schoolCode})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  2. School Year
                </label>
                <select
                  value={rosterSyCode}
                  disabled={!rosterSchoolCode || schoolYearsForRoster.length === 0}
                  onChange={(e) => handleRosterSyChange(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:bg-slate-50 disabled:text-slate-400 focus:border-blue-600 focus:outline-none"
                >
                  <option value="">
                    {!rosterSchoolCode
                      ? 'Select a school first...'
                      : schoolYearsForRoster.length === 0
                        ? 'No school years available'
                        : 'Select a school year...'}
                  </option>
                  {schoolYearsForRoster.map((sy) => (
                    <option key={sy.id} value={sy.syCode}>
                      {sy.schoolYear} — {sy.status} ({sy.syCode})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  3. Assigned Section
                </label>
                <select
                  value={selectedSySectionId || ''}
                  disabled={!rosterSyCode || assignedSectionsForRoster.length === 0}
                  onChange={(e) => handleRosterSectionChange(Number(e.target.value))}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:bg-slate-50 disabled:text-slate-400 focus:border-blue-600 focus:outline-none"
                >
                  <option value="">
                    {!rosterSyCode
                      ? 'Select a school year first...'
                      : assignedSectionsForRoster.length === 0
                        ? 'No assigned sections'
                        : 'Select an assigned section...'}
                  </option>
                  {assignedSectionsForRoster.map((sys) => {
                    const sec = sectionMap.get(sys.sectionCode);
                    return (
                      <option key={sys.id} value={sys.id}>
                        {sys.grade_level} - {sec?.section ?? sys.sectionCode} ({sys.sectionCode})
                      </option>
                    );
                  })}
                </select>
              </div>
            </div>

            {activeSySection && (
              <form
                onSubmit={handleEnroll}
                className="flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-end"
              >
                <div className="w-full sm:w-48">
                  <label className="block text-xs font-semibold text-slate-700">
                    Roster Details Code
                  </label>
                  <input
                    type="text"
                    value={customDetailsCode || activeDetailsCode}
                    onChange={(e) => setCustomDetailsCode(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div className="flex-1">
                  <label className="block text-xs font-semibold text-slate-700">
                    4. Enroll Student ({schoolMap.get(rosterSchoolCode)})
                  </label>
                  <select
                    value={studentToEnroll}
                    onChange={(e) => setStudentToEnroll(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                  >
                    <option value="">
                      {eligibleStudents.length === 0
                        ? 'All active students from this school are enrolled'
                        : 'Choose a student to enroll...'}
                    </option>
                    {eligibleStudents.map((st) => (
                      <option key={st.id} value={st.studentCode}>
                        {st.completeName} ({st.studentCode})
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={!studentToEnroll}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-40 disabled:pointer-events-none transition-colors whitespace-nowrap shrink-0"
                >
                  <UserPlus className="h-4 w-4" />
                  Enroll
                </button>
              </form>
            )}
          </div>

          {!activeSySection ? (
            <EmptyState
              icon={<Layers className="h-8 w-8" />}
              title="Select a school, school year, and assigned section"
              description="Follow the steps above to view the enrolled student roster and enroll active students belonging to that school."
            />
          ) : (
            <div className="space-y-3">
              <BulkActionBar
                selectedCount={rosterSelection.selectedCount}
                totalFilteredCount={activeRosterDetails.length}
                onSelectAllFiltered={() => rosterSelection.selectIds(activeRosterDetails.map((d) => d.id))}
                onClear={rosterSelection.clearSelection}
                onDelete={() => setConfirmBulkUnenroll(true)}
                deleteLabel="Remove Selected"
              />
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
                  <p className="text-sm font-semibold text-slate-900">
                    Enrolled Students ({activeRosterDetails.length})
                  </p>
                  <p className="font-mono text-xs text-slate-500">
                    {activeDetailsCode}
                  </p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                        <th className="w-10 px-4 py-3">
                          <SelectAllCheckbox
                            checked={rosterSelection.isAllSelected}
                            indeterminate={rosterSelection.isSomeSelected}
                            onChange={rosterSelection.toggleAll}
                            ariaLabel="Select all enrolled students on this page"
                          />
                        </th>
                        <th className="px-5 py-3">Student Code</th>
                        <th className="px-5 py-3">Complete Name</th>
                        <th className="px-5 py-3">Sex</th>
                        <th className="px-5 py-3">Parent / Guardian</th>
                        <th className="px-5 py-3">Details Code</th>
                        <th className="px-5 py-3 text-right">Remove</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {activeRosterDetails.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-5 py-10 text-center text-sm text-slate-400">
                            No students enrolled in this section yet. Use the selector above to enroll students.
                          </td>
                        </tr>
                      ) : (
                        rosterPagination.paginatedItems.map((detail) => {
                          const student = studentMap.get(detail.studentCode);
                          return (
                            <tr
                              key={detail.id}
                              className={`hover:bg-slate-50/70 ${rosterSelection.isSelected(detail.id) ? 'bg-blue-50/40' : ''}`}
                            >
                              <td className="w-10 px-4 py-3">
                                <input
                                  type="checkbox"
                                  checked={rosterSelection.isSelected(detail.id)}
                                  onChange={() => rosterSelection.toggleOne(detail.id)}
                                  aria-label={`Select ${student?.completeName ?? detail.studentCode}`}
                                  className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600/30 cursor-pointer"
                                />
                              </td>
                              <td className="px-5 py-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                                {detail.studentCode}
                              </td>
                              <td className="px-5 py-3 font-medium text-slate-900">
                                {student?.completeName ?? 'Unknown student'}
                              </td>
                              <td className="px-5 py-3 text-xs text-slate-600">
                                {student?.sex ?? '—'}
                              </td>
                              <td className="px-5 py-3 text-xs text-slate-600">
                                {student?.parentName ?? '—'} · {student?.parentPhone ?? '—'}
                              </td>
                              <td className="px-5 py-3 font-mono text-xs text-slate-500">
                                {detail.sySectionDetailsCode}
                              </td>
                              <td className="px-5 py-3 text-right">
                                <button
                                  type="button"
                                  onClick={() => unenrollStudentFromSection(detail.id)}
                                  className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50 transition-colors"
                                >
                                  <UserMinus className="h-3.5 w-3.5" />
                                  Remove
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
                <Pagination
                  currentPage={rosterPagination.page}
                  totalItems={rosterPagination.totalItems}
                  pageSize={rosterPagination.pageSize}
                  onPageChange={rosterPagination.setPage}
                  onPageSizeChange={rosterPagination.setPageSize}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Section Modal */}
      <Modal
        open={secModalOpen}
        onClose={() => setSecModalOpen(false)}
        title={editingSec ? 'Edit Section' : 'Add Section'}
        description="Manage sections table records."
      >
        <form onSubmit={handleSectionSubmit} className="space-y-4">
          {secError && (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {secError}
            </p>
          )}
          <div>
            <label className="block text-xs font-semibold text-slate-700">School</label>
            <select
              value={secSchoolCode}
              onChange={(e) => setSecSchoolCode(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              required
            >
              {db.schools.map((s) => (
                <option key={s.id} value={s.schoolCode}>
                  {s.schoolName} ({s.schoolCode})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Section Code</label>
              <input
                type="text"
                value={sectionCode}
                onChange={(e) => setSectionCode(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-blue-600 focus:outline-none"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Status</label>
              <select
                value={secStatus}
                onChange={(e) => setSecStatus(e.target.value as RecordStatus)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              >
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Section Name</label>
            <input
              type="text"
              value={sectionName}
              onChange={(e) => setSectionName(e.target.value)}
              placeholder="e.g. Rizal"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              required
            />
          </div>
          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setSecModalOpen(false)}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
            >
              {editingSec ? 'Save Changes' : 'Create Section'}
            </button>
          </div>
        </form>
      </Modal>

      {/* School Year Section Assignment Modal (Cascading: School -> Active School Year + School Sections) */}
      <Modal
        open={assignModalOpen}
        onClose={() => setAssignModalOpen(false)}
        title={editingAssign ? 'Edit Assignment' : 'Assign Section to School Year'}
        description="Select a school first to load its active school years and sections."
      >
        <form onSubmit={handleAssignSubmit} className="space-y-4">
          {assignError && (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {assignError}
            </p>
          )}
          <div>
            <label className="block text-xs font-semibold text-slate-700">1. School</label>
            <select
              value={assignSchoolCode}
              onChange={(e) => handleAssignSchoolChange(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              required
            >
              <option value="">Select a school...</option>
              {db.schools.map((s) => (
                <option key={s.id} value={s.schoolCode}>
                  {s.schoolName} ({s.schoolCode})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              2. Active School Year
            </label>
            <select
              value={assignSyCode}
              disabled={!assignSchoolCode || activeSchoolYearsForAssign.length === 0}
              onChange={(e) => setAssignSyCode(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-50 disabled:text-slate-400 focus:border-blue-600 focus:outline-none"
              required
            >
              <option value="">
                {!assignSchoolCode
                  ? 'Select a school first...'
                  : activeSchoolYearsForAssign.length === 0
                    ? 'No active school year for this school'
                    : 'Select an active school year...'}
              </option>
              {activeSchoolYearsForAssign.map((sy) => (
                <option key={sy.id} value={sy.syCode}>
                  {sy.schoolYear} ({sy.syCode})
                </option>
              ))}
            </select>
            {assignSchoolCode && activeSchoolYearsForAssign.length === 0 && (
              <p className="mt-1 text-xs text-amber-700">
                Activate a school year for this school on the School Year page first.
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              3. Section
            </label>
            <select
              value={assignSectionCode}
              disabled={!assignSchoolCode || sectionsForAssign.length === 0}
              onChange={(e) => setAssignSectionCode(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-50 disabled:text-slate-400 focus:border-blue-600 focus:outline-none"
              required
            >
              <option value="">
                {!assignSchoolCode
                  ? 'Select a school first...'
                  : sectionsForAssign.length === 0
                    ? 'No active sections for this school'
                    : 'Select a section...'}
              </option>
              {sectionsForAssign.map((sec) => (
                <option key={sec.id} value={sec.sectionCode}>
                  {sec.section} ({sec.sectionCode})
                </option>
              ))}
            </select>
            {assignSchoolCode && sectionsForAssign.length === 0 && (
              <p className="mt-1 text-xs text-amber-700">
                Create an active section for this school before assigning it.
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">Grade Level</label>
            <select
              value={assignGradeLevel}
              onChange={(e) => setAssignGradeLevel(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              required
            >
              {GRADE_LEVELS.map((gl) => (
                <option key={gl} value={gl}>
                  {gl}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setAssignModalOpen(false)}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!assignSchoolCode || !assignSyCode || !assignSectionCode}
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-40 disabled:pointer-events-none"
            >
              {editingAssign ? 'Save Changes' : 'Assign Section'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(pendingDeleteSec)}
        title="Delete Section"
        message={`Delete section "${pendingDeleteSec?.section}" (${pendingDeleteSec?.sectionCode})?`}
        confirmLabel="Delete"
        onCancel={() => setPendingDeleteSec(null)}
        onConfirm={() => {
          if (pendingDeleteSec) {
            const res = deleteSection(pendingDeleteSec.id);
            if (!res.ok) notify('error', 'Cannot delete section', res.error);
          }
          setPendingDeleteSec(null);
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingDeleteAssign)}
        title="Remove Assignment"
        message="Remove this section assignment from the selected school year? Any unenrolled roster entries without linked classes will also be removed."
        confirmLabel="Remove"
        onCancel={() => setPendingDeleteAssign(null)}
        onConfirm={() => {
          if (pendingDeleteAssign) {
            const res = deleteSchoolYearSection(pendingDeleteAssign.id);
            if (!res.ok) notify('error', 'Cannot remove assignment', res.error);
          }
          setPendingDeleteAssign(null);
        }}
      />

      <ConfirmDialog
        open={confirmBulkDeleteSec}
        title="Delete Selected Sections"
        message={`Delete ${secSelection.selectedCount} selected section(s)? Sections assigned to a school year will be skipped safely.`}
        confirmLabel={`Delete (${secSelection.selectedCount})`}
        onCancel={() => setConfirmBulkDeleteSec(false)}
        onConfirm={() => {
          bulkDeleteSections(secSelection.getSelectedArray());
          secSelection.clearSelection();
          setConfirmBulkDeleteSec(false);
        }}
      />

      <ConfirmDialog
        open={confirmBulkDeleteAssign}
        title="Remove Selected Assignments"
        message={`Remove ${assignSelection.selectedCount} selected school year section assignment(s)? Assignments with enrolled students or classes will be skipped safely.`}
        confirmLabel={`Remove (${assignSelection.selectedCount})`}
        onCancel={() => setConfirmBulkDeleteAssign(false)}
        onConfirm={() => {
          bulkDeleteSchoolYearSections(assignSelection.getSelectedArray());
          assignSelection.clearSelection();
          setConfirmBulkDeleteAssign(false);
        }}
      />

      <ConfirmDialog
        open={confirmBulkUnenroll}
        title="Remove Enrolled Students"
        message={`Remove ${rosterSelection.selectedCount} selected student(s) from this section roster?`}
        confirmLabel={`Remove (${rosterSelection.selectedCount})`}
        onCancel={() => setConfirmBulkUnenroll(false)}
        onConfirm={() => {
          bulkUnenrollStudents(rosterSelection.getSelectedArray());
          rosterSelection.clearSelection();
          setConfirmBulkUnenroll(false);
        }}
      />
    </div>
  );
}
