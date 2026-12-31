import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  CalendarDays,
  Clock,
  Download,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  TIME_TYPE_LABELS,
  WEEK_DAY_LABELS,
  type ClassPlanDto,
  type CiProfile,
  type ExcelImportResultDto,
  type ScopeType,
  type SubjectDto,
  type TimeLayoutDto,
  type TimeLayoutItemDto,
} from '@archipelago/shared';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { downloadJson, formatRelative } from '../lib/format';
import { PageHeader } from '../components/layout/PageHeader';
import { ScopePicker, scopeLabel, type ScopeValue } from '../components/ScopePicker';
import {
  Badge,
  Button,
  DataTable,
  Dialog,
  EmptyState,
  IconButton,
  LoadingBlock,
  SegmentedButton,
  Select,
  Switch,
  Tabs,
  TextArea,
  TextField,
  useSnackbar,
  type Column,
} from '../components/ui';

type Kind = 'subjects' | 'timelayouts' | 'classplans';

const KIND_LABEL: Record<Kind, string> = { subjects: '科目', timelayouts: '时间表', classplans: '课表' };
const KINDS: Kind[] = ['subjects', 'timelayouts', 'classplans'];

const EMPTY_ITEM: TimeLayoutItemDto = {
  startTime: '08:00:00',
  endTime: '08:45:00',
  timeType: 0,
  isHideDefault: false,
  defaultClassId: '',
  breakName: '',
};

const TIME_INPUT = 'h-10 w-full rounded-md border border-outline bg-surface px-2.5 text-body-medium text-on-surface focus:border-primary focus:border-2 focus:outline-none';

/** 把文件内容转成 base64（分块避免超大参数栈溢出） */
function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function ProfilesPage() {
  const { can } = useAuth();
  const { show } = useSnackbar();
  const queryClient = useQueryClient();
  const canWrite = can(['admin', 'teacher']);

  const [kind, setKind] = useState<Kind>('subjects');
  const [search, setSearch] = useState('');
  const [scopeFilter, setScopeFilter] = useState<{ type: '' | ScopeType; scopeId: string }>({ type: '', scopeId: '' });

  const [subjectDraft, setSubjectDraft] = useState<(Partial<SubjectDto> & { scope: ScopeValue }) | null>(null);
  const [layoutDraft, setLayoutDraft] = useState<{ id?: string; name: string; scope: ScopeValue; items: TimeLayoutItemDto[] } | null>(null);
  const [planDraft, setPlanDraft] = useState<{
    id?: string;
    name: string;
    scope: ScopeValue;
    timeLayoutId: string;
    weekDay: number;
    weekCountDiv: number;
    weekCountDivTotal: number;
    isEnabled: boolean;
    classes: Array<{ subjectId: string; isChangedClass: boolean; isEnabled: boolean }>;
  } | null>(null);
  const [importDraft, setImportDraft] = useState<{ kind: Kind; scope: ScopeValue; replace: boolean; text: string } | null>(null);
  const [excelDraft, setExcelDraft] = useState<{
    scope: ScopeValue;
    fileName: string;
    workbook: string;
    preview: ExcelImportResultDto | null;
    busy: boolean;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ kind: Kind; id: string; name: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const groups = useQuery({ queryKey: ['groups'], queryFn: api.groups.list });
  const instances = useQuery({ queryKey: ['instances', 'all'], queryFn: () => api.instances.list({ page: 1, pageSize: 200 }) });
  const allLayouts = useQuery({ queryKey: ['timelayouts', 'all'], queryFn: () => api.profiles.timelayouts.list({}) });
  const allSubjects = useQuery({ queryKey: ['subjects', 'all'], queryFn: () => api.profiles.subjects.list({}) });

  const filter = {
    scopeType: scopeFilter.type || undefined,
    scopeId: scopeFilter.type && scopeFilter.type !== 'global' ? scopeFilter.scopeId || undefined : undefined,
    search: search || undefined,
  };

  const subjects = useQuery({ queryKey: ['subjects', filter], queryFn: () => api.profiles.subjects.list(filter), enabled: kind === 'subjects' });
  const timelayouts = useQuery({ queryKey: ['timelayouts', filter], queryFn: () => api.profiles.timelayouts.list(filter), enabled: kind === 'timelayouts' });
  const classplans = useQuery({ queryKey: ['classplans', filter], queryFn: () => api.profiles.classplans.list(filter), enabled: kind === 'classplans' });

  const groupList = groups.data ?? [];
  const instanceList = instances.data?.items ?? [];

  const invalidateAll = () => {
    for (const key of ['subjects', 'timelayouts', 'classplans']) {
      void queryClient.invalidateQueries({ queryKey: [key] });
    }
    void queryClient.invalidateQueries({ queryKey: ['instances'] });
    void queryClient.invalidateQueries({ queryKey: ['mgmt-files'] });
  };

  /* ---------- 科目 ---------- */

  const openSubject = (subject?: SubjectDto) => {
    setSubjectDraft(
      subject
        ? {
            ...subject,
            scope: { scopeType: subject.scopeType, scopeId: subject.scopeId },
          }
        : { name: '', initial: '', teacherName: '', isOutDoor: false, scope: { scopeType: 'global', scopeId: null } },
    );
  };

  const saveSubject = async () => {
    if (!subjectDraft || !subjectDraft.name?.trim()) return;
    if (subjectDraft.scope.scopeType !== 'global' && !subjectDraft.scope.scopeId) {
      show('请选择分组或实例', 'error');
      return;
    }
    setSaving(true);
    try {
      const body = {
        name: subjectDraft.name.trim(),
        initial: subjectDraft.initial ?? '',
        teacherName: subjectDraft.teacherName ?? '',
        isOutDoor: Boolean(subjectDraft.isOutDoor),
        scopeType: subjectDraft.scope.scopeType,
        scopeId: subjectDraft.scope.scopeType === 'global' ? null : subjectDraft.scope.scopeId,
      };
      if (subjectDraft.id) await api.profiles.subjects.update(subjectDraft.id, body);
      else await api.profiles.subjects.create(body);
      show(subjectDraft.id ? '科目已更新' : '科目已创建', 'success');
      setSubjectDraft(null);
      invalidateAll();
    } catch (error) {
      show(error instanceof Error ? error.message : '保存失败', 'error');
    } finally {
      setSaving(false);
    }
  };

  /* ---------- 时间表 ---------- */

  const openLayout = (layout?: TimeLayoutDto) => {
    setLayoutDraft(
      layout
        ? { id: layout.id, name: layout.name, scope: { scopeType: layout.scopeType, scopeId: layout.scopeId }, items: layout.items.map((i) => ({ ...i })) }
        : { name: '', scope: { scopeType: 'global', scopeId: null }, items: [{ ...EMPTY_ITEM }] },
    );
  };

  const patchItem = (index: number, patch: Partial<TimeLayoutItemDto>) => {
    if (!layoutDraft) return;
    setLayoutDraft({ ...layoutDraft, items: layoutDraft.items.map((item, i) => (i === index ? { ...item, ...patch } : item)) });
  };

  const moveItem = (index: number, delta: number) => {
    if (!layoutDraft) return;
    const target = index + delta;
    if (target < 0 || target >= layoutDraft.items.length) return;
    const items = [...layoutDraft.items];
    [items[index], items[target]] = [items[target], items[index]];
    setLayoutDraft({ ...layoutDraft, items });
  };

  const saveLayout = async () => {
    if (!layoutDraft || !layoutDraft.name.trim()) return;
    if (layoutDraft.items.length === 0) {
      show('至少需要一个时间点', 'error');
      return;
    }
    if (layoutDraft.scope.scopeType !== 'global' && !layoutDraft.scope.scopeId) {
      show('请选择分组或实例', 'error');
      return;
    }
    setSaving(true);
    try {
      const body = {
        name: layoutDraft.name.trim(),
        scopeType: layoutDraft.scope.scopeType,
        scopeId: layoutDraft.scope.scopeType === 'global' ? null : layoutDraft.scope.scopeId,
        items: layoutDraft.items,
      };
      if (layoutDraft.id) await api.profiles.timelayouts.update(layoutDraft.id, body);
      else await api.profiles.timelayouts.create(body);
      show(layoutDraft.id ? '时间表已更新' : '时间表已创建', 'success');
      setLayoutDraft(null);
      invalidateAll();
    } catch (error) {
      show(error instanceof Error ? error.message : '保存失败', 'error');
    } finally {
      setSaving(false);
    }
  };

  /* ---------- 课表 ---------- */

  const openPlan = (plan?: ClassPlanDto) => {
    if (plan) {
      setPlanDraft({
        id: plan.id,
        name: plan.name,
        scope: { scopeType: plan.scopeType, scopeId: plan.scopeId },
        timeLayoutId: plan.timeLayoutId,
        weekDay: plan.timeRule?.WeekDay ?? 0,
        weekCountDiv: plan.timeRule?.WeekCountDiv ?? 0,
        weekCountDivTotal: plan.timeRule?.WeekCountDivTotal ?? 0,
        isEnabled: plan.isEnabled,
        classes: plan.classes.map((c) => ({ ...c })),
      });
    } else {
      setPlanDraft({
        name: '',
        scope: { scopeType: 'global', scopeId: null },
        timeLayoutId: allLayouts.data?.[0]?.id ?? '',
        weekDay: 0,
        weekCountDiv: 0,
        weekCountDivTotal: 0,
        isEnabled: true,
        classes: [],
      });
    }
  };

  const fillClassesFromLayout = () => {
    if (!planDraft) return;
    const layout = allLayouts.data?.find((l) => l.id === planDraft.timeLayoutId);
    if (!layout) {
      show('请先选择时间表', 'error');
      return;
    }
    const lessonCount = layout.items.filter((item) => item.timeType === 0).length;
    const next = Array.from({ length: lessonCount }, (_, index) => {
      const existing = planDraft.classes[index];
      const layoutItem = layout.items.filter((item) => item.timeType === 0)[index];
      return {
        subjectId: layoutItem?.defaultClassId || existing?.subjectId || '',
        isChangedClass: existing?.isChangedClass ?? false,
        isEnabled: existing?.isEnabled ?? true,
      };
    });
    setPlanDraft({ ...planDraft, classes: next });
  };

  const savePlan = async () => {
    if (!planDraft || !planDraft.name.trim()) return;
    if (!planDraft.timeLayoutId) {
      show('请选择时间表', 'error');
      return;
    }
    if (planDraft.scope.scopeType !== 'global' && !planDraft.scope.scopeId) {
      show('请选择分组或实例', 'error');
      return;
    }
    setSaving(true);
    try {
      const body = {
        name: planDraft.name.trim(),
        scopeType: planDraft.scope.scopeType,
        scopeId: planDraft.scope.scopeType === 'global' ? null : planDraft.scope.scopeId,
        timeLayoutId: planDraft.timeLayoutId,
        timeRule: { weekDay: planDraft.weekDay, weekCountDiv: planDraft.weekCountDiv, weekCountDivTotal: planDraft.weekCountDivTotal },
        classes: planDraft.classes,
        isEnabled: planDraft.isEnabled,
      };
      if (planDraft.id) await api.profiles.classplans.update(planDraft.id, body);
      else await api.profiles.classplans.create(body);
      show(planDraft.id ? '课表已更新' : '课表已创建', 'success');
      setPlanDraft(null);
      invalidateAll();
    } catch (error) {
      show(error instanceof Error ? error.message : '保存失败', 'error');
    } finally {
      setSaving(false);
    }
  };

  /* ---------- 导入 / 导出 ---------- */

  const submitImport = async () => {
    if (!importDraft) return;
    if (importDraft.scope.scopeType !== 'global' && !importDraft.scope.scopeId) {
      show('请选择分组或实例', 'error');
      return;
    }
    let profile: CiProfile;
    try {
      profile = JSON.parse(importDraft.text) as CiProfile;
    } catch (error) {
      show(`内容不是合法 JSON：${(error as Error).message}`, 'error');
      return;
    }
    setSaving(true);
    try {
      const result = await api.profiles.import({
        kind: importDraft.kind,
        profile,
        scopeType: importDraft.scope.scopeType,
        scopeId: importDraft.scope.scopeType === 'global' ? null : importDraft.scope.scopeId,
        replace: importDraft.replace,
      });
      show(`导入完成：新增 ${result.imported}，替换 ${result.replaced}`, 'success');
      setImportDraft(null);
      invalidateAll();
    } catch (error) {
      show(error instanceof Error ? error.message : '导入失败', 'error');
    } finally {
      setSaving(false);
    }
  };

  /* ---------- Excel 导入 ---------- */

  const switchToExcel = () => {
    const scope: ScopeValue = importDraft?.scope ?? excelDraft?.scope ?? { scopeType: 'global', scopeId: null };
    setImportDraft(null);
    setExcelDraft({ scope, fileName: '', workbook: '', preview: null, busy: false });
  };

  const switchToJson = () => {
    const scope: ScopeValue = excelDraft?.scope ?? importDraft?.scope ?? { scopeType: 'global', scopeId: null };
    setExcelDraft(null);
    setImportDraft({ kind, scope, replace: false, text: '' });
  };

  const downloadTemplate = async () => {
    try {
      const blob = await api.profiles.excelTemplate();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'archipelago-import-template.xlsx';
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      show(error instanceof Error ? error.message : '下载模板失败', 'error');
    }
  };

  const readExcelFile = async (file: File) => {
    if (file.size > 8 * 1024 * 1024) {
      show('文件超过 8 MB 上限', 'error');
      return;
    }
    try {
      const buffer = await file.arrayBuffer();
      setExcelDraft((prev) => (prev ? { ...prev, fileName: file.name, workbook: arrayBufferToBase64(buffer), preview: null } : prev));
    } catch {
      show('读取文件失败', 'error');
    }
  };

  const runExcelImport = async (dryRun: boolean) => {
    if (!excelDraft) return;
    if (!excelDraft.workbook) {
      show('请先选择 .xlsx 文件', 'error');
      return;
    }
    if (excelDraft.scope.scopeType !== 'global' && !excelDraft.scope.scopeId) {
      show('请选择分组或实例', 'error');
      return;
    }
    setExcelDraft({ ...excelDraft, busy: true });
    try {
      const result = await api.profiles.importExcel({
        workbook: excelDraft.workbook,
        scopeType: excelDraft.scope.scopeType,
        scopeId: excelDraft.scope.scopeType === 'global' ? null : excelDraft.scope.scopeId,
        dryRun,
      });
      if (dryRun) {
        setExcelDraft({ ...excelDraft, preview: result, busy: false });
        show(`预览完成：科目/时间表/课表 预计新增 ${result.subjects.created + result.timelayouts.created + result.classplans.created}，更新 ${result.subjects.updated + result.timelayouts.updated + result.classplans.updated}`, result.errors.length > 0 ? 'info' : 'success');
        return;
      }
      show(
        `导入完成：科目 新增 ${result.subjects.created} / 更新 ${result.subjects.updated}，时间表 ${result.timelayouts.created} / ${result.timelayouts.updated}，课表 ${result.classplans.created} / ${result.classplans.updated}`,
        'success',
      );
      setExcelDraft(null);
      invalidateAll();
    } catch (error) {
      show(error instanceof Error ? error.message : (dryRun ? '解析失败' : '导入失败'), 'error');
      setExcelDraft((prev) => (prev ? { ...prev, busy: false } : prev));
    }
  };

  const excelPreviewTotal = excelDraft?.preview
    ? excelDraft.preview.subjects.created +
      excelDraft.preview.subjects.updated +
      excelDraft.preview.timelayouts.created +
      excelDraft.preview.timelayouts.updated +
      excelDraft.preview.classplans.created +
      excelDraft.preview.classplans.updated
    : 0;

  const exportCurrent = async () => {
    try {
      const profile = await api.profiles.export(kind);
      downloadJson(`${kind}-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(profile, null, 2));
      show('已导出档案对象（服务端按当前筛选范围导出全部对象）', 'success');
    } catch (error) {
      show(error instanceof Error ? error.message : '导出失败', 'error');
    }
  };

  const removeObject = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      if (deleteTarget.kind === 'subjects') await api.profiles.subjects.remove(deleteTarget.id);
      else if (deleteTarget.kind === 'timelayouts') await api.profiles.timelayouts.remove(deleteTarget.id);
      else await api.profiles.classplans.remove(deleteTarget.id);
      show('已删除', 'success');
      setDeleteTarget(null);
      invalidateAll();
    } catch (error) {
      show(error instanceof Error ? error.message : '删除失败', 'error');
    } finally {
      setSaving(false);
    }
  };

  /* ---------- 表格列 ---------- */

  const scopeCol = <T extends { scopeType: ScopeType; scopeId: string | null }>(): Column<T> => ({
    key: 'scope',
    header: '分发范围',
    render: (row) => <Badge tone={row.scopeType === 'global' ? 'neutral' : 'primary'}>{scopeLabel({ scopeType: row.scopeType, scopeId: row.scopeId }, groupList, instanceList)}</Badge>,
  });

  const actionCol = <T extends { id: string; name: string }>(): Column<T> => ({
    key: 'actions',
    header: '',
    align: 'right',
    render: (row) =>
      canWrite ? (
        <span className="inline-flex items-center gap-1">
          <IconButton
            label="编辑"
            size="sm"
            onClick={() => {
              if (kind === 'subjects') openSubject(subjects.data?.find((s) => s.id === row.id));
              else if (kind === 'timelayouts') openLayout(timelayouts.data?.find((s) => s.id === row.id));
              else openPlan(classplans.data?.find((s) => s.id === row.id));
            }}
          >
            <Pencil className="size-4" />
          </IconButton>
          <IconButton label="删除" size="sm" onClick={() => setDeleteTarget({ kind, id: row.id, name: row.name })}>
            <Trash2 className="size-4" />
          </IconButton>
        </span>
      ) : null,
  });

  const subjectColumns = useMemo<Array<Column<SubjectDto>>>(
    () => [
      {
        key: 'name',
        header: '科目',
        render: (row) => (
          <span className="flex items-center gap-2.5">
            <span className="flex size-8 items-center justify-center rounded-[10px] bg-primary-container text-label-large text-on-primary-container">
              {(row.initial || row.name).slice(0, 1)}
            </span>
            <span>
              <span className="block text-body-large text-on-surface">{row.name}</span>
              <span className="block text-label-small text-on-surface-variant">简称 {row.initial || '—'}</span>
            </span>
          </span>
        ),
      },
      { key: 'teacher', header: '教师', render: (row) => row.teacherName || '—' },
      { key: 'outdoor', header: '室外', render: (row) => (row.isOutDoor ? <Badge tone="tertiary">室外</Badge> : '—') },
      scopeCol<SubjectDto>(),
      actionCol<SubjectDto>(),
    ],
    [groupList, instanceList, canWrite, subjects.data, timelayouts.data, classplans.data, kind],
  );

  const layoutColumns = useMemo<Array<Column<TimeLayoutDto>>>(
    () => [
      {
        key: 'name',
        header: '时间表',
        render: (row) => (
          <span>
            <span className="block text-body-large text-on-surface">{row.name}</span>
            <span className="block font-mono text-label-small text-on-surface-variant">{row.id.slice(0, 8)}</span>
          </span>
        ),
      },
      {
        key: 'items',
        header: '时间点',
        render: (row) => (
          <span className="flex flex-wrap items-center gap-1">
            <Badge tone="primary">{row.items.length} 个</Badge>
            <span className="text-label-small text-on-surface-variant">
              {row.items[0] ? `${row.items[0].startTime.slice(0, 5)} 起` : ''}
            </span>
          </span>
        ),
      },
      { key: 'updated', header: '更新时间', render: (row) => formatRelative(row.updatedAt) },
      scopeCol<TimeLayoutDto>(),
      actionCol<TimeLayoutDto>(),
    ],
    [groupList, instanceList, canWrite, subjects.data, timelayouts.data, classplans.data, kind],
  );

  const planColumns = useMemo<Array<Column<ClassPlanDto>>>(
    () => [
      {
        key: 'name',
        header: '课表',
        render: (row) => (
          <span>
            <span className="flex items-center gap-1.5 text-body-large text-on-surface">
              {row.name}
              {row.isEnabled ? null : <Badge tone="neutral">未启用</Badge>}
            </span>
            <span className="block font-mono text-label-small text-on-surface-variant">{row.id.slice(0, 8)}</span>
          </span>
        ),
      },
      {
        key: 'layout',
        header: '时间表',
        render: (row) => allLayouts.data?.find((l) => l.id === row.timeLayoutId)?.name ?? <span className="text-on-surface-variant">未知时间表</span>,
      },
      {
        key: 'rule',
        header: '生效规则',
        render: (row) => (
          <span className="flex flex-wrap gap-1">
            <Badge>{WEEK_DAY_LABELS[row.timeRule?.WeekDay ?? 0] ?? `周 ${row.timeRule?.WeekDay}`}</Badge>
            <Badge tone="primary">{row.timeRule?.WeekCountDiv ? `第 ${row.timeRule.WeekCountDiv} 周` : '不轮换'}</Badge>
          </span>
        ),
      },
      { key: 'classes', header: '课程', render: (row) => `${row.classes.filter((c) => c.isEnabled).length} / ${row.classes.length}` },
      scopeCol<ClassPlanDto>(),
      actionCol<ClassPlanDto>(),
    ],
    [groupList, instanceList, canWrite, allLayouts.data, classplans.data, kind],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        icon={<CalendarDays className="size-6" />}
        title="档案对象"
        description="管理科目、时间表与课表。每个对象都带有分发范围，客户端按实例 → 分组 → 全局的优先级合并生效。"
        actions={
          canWrite ? (
            <>
              <Button variant="outlined" icon={<Download className="size-4" />} onClick={exportCurrent}>
                导出
              </Button>
              <Button
                variant="tonal"
                icon={<Upload className="size-4" />}
                onClick={() => setImportDraft({ kind, scope: { scopeType: 'global', scopeId: null }, replace: false, text: '' })}
              >
                导入
              </Button>
              <Button
                icon={<Plus className="size-4" />}
                onClick={() => {
                  if (kind === 'subjects') openSubject();
                  else if (kind === 'timelayouts') openLayout();
                  else openPlan();
                }}
              >
                新建{KIND_LABEL[kind]}
              </Button>
            </>
          ) : null
        }
      />

      <Tabs<Kind>
        value={kind}
        onChange={setKind}
        items={[
          { value: 'subjects', label: '科目', icon: <BookOpen className="size-4" /> },
          { value: 'timelayouts', label: '时间表', icon: <Clock className="size-4" /> },
          { value: 'classplans', label: '课表', icon: <CalendarDays className="size-4" /> },
        ]}
      />

      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-[220px] flex-1">
          <TextField label="搜索名称" value={search} onChange={(event) => setSearch(event.target.value)} leadingIcon={<Search className="size-5" />} />
        </div>
        <div className="w-44">
          <Select
            label="范围筛选"
            value={scopeFilter.type}
            onChange={(event) => setScopeFilter({ type: event.target.value as '' | ScopeType, scopeId: '' })}
            options={[
              { value: '', label: '全部范围' },
              { value: 'global', label: '全局（全部实例）' },
              { value: 'group', label: '指定分组' },
              { value: 'instance', label: '指定实例' },
            ]}
          />
        </div>
        {scopeFilter.type === 'group' ? (
          <div className="w-48">
            <Select
              label="分组"
              value={scopeFilter.scopeId}
              onChange={(event) => setScopeFilter({ ...scopeFilter, scopeId: event.target.value })}
              options={[{ value: '', label: '请选择' }, ...groupList.map((g) => ({ value: String(g.id), label: g.name }))]}
            />
          </div>
        ) : null}
        {scopeFilter.type === 'instance' ? (
          <div className="w-56">
            <Select
              label="实例"
              value={scopeFilter.scopeId}
              onChange={(event) => setScopeFilter({ ...scopeFilter, scopeId: event.target.value })}
              options={[{ value: '', label: '请选择' }, ...instanceList.map((i) => ({ value: i.cuid, label: i.name }))]}
            />
          </div>
        ) : null}
      </div>

      {kind === 'subjects' ? (
        <DataTable
          columns={subjectColumns}
          rows={subjects.data ?? []}
          rowKey={(row) => row.id}
          loading={subjects.isLoading}
          empty={<EmptyState icon={<BookOpen className="size-8" />} title="还没有科目" description="新建科目或从 ClassIsland 档案 JSON 导入，客户端会按范围合并这些科目。" />}
        />
      ) : null}
      {kind === 'timelayouts' ? (
        <DataTable
          columns={layoutColumns}
          rows={timelayouts.data ?? []}
          rowKey={(row) => row.id}
          loading={timelayouts.isLoading}
          empty={<EmptyState icon={<Clock className="size-8" />} title="还没有时间表" description="时间表定义一天中的上课、课间与分割线，课表会引用它。" />}
        />
      ) : null}
      {kind === 'classplans' ? (
        <DataTable
          columns={planColumns}
          rows={classplans.data ?? []}
          rowKey={(row) => row.id}
          loading={classplans.isLoading}
          empty={<EmptyState icon={<CalendarDays className="size-8" />} title="还没有课表" description="课表把时间表与科目组合成一周的课程安排。" />}
        />
      ) : null}

      {/* ---------- 科目编辑 ---------- */}
      <Dialog
        open={subjectDraft !== null}
        onClose={() => setSubjectDraft(null)}
        title={subjectDraft?.id ? '编辑科目' : '新建科目'}
        footer={
          <>
            <Button variant="text" onClick={() => setSubjectDraft(null)}>
              取消
            </Button>
            <Button loading={saving} onClick={saveSubject}>
              保存
            </Button>
          </>
        }
      >
        {subjectDraft ? (
          <div className="space-y-4">
            <TextField label="科目名称" value={subjectDraft.name ?? ''} onChange={(e) => setSubjectDraft({ ...subjectDraft, name: e.target.value })} />
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField label="简称" value={subjectDraft.initial ?? ''} onChange={(e) => setSubjectDraft({ ...subjectDraft, initial: e.target.value })} hint="显示在课表上的短名称" />
              <TextField label="教师" value={subjectDraft.teacherName ?? ''} onChange={(e) => setSubjectDraft({ ...subjectDraft, teacherName: e.target.value })} />
            </div>
            <div className="rounded-lg bg-surface-container-high p-4">
              <Switch checked={Boolean(subjectDraft.isOutDoor)} onChange={(v) => setSubjectDraft({ ...subjectDraft, isOutDoor: v })} label="室外课程" description="标记为室外时客户端会显示在室外提示" />
            </div>
            <ScopePicker value={subjectDraft.scope} onChange={(scope) => setSubjectDraft({ ...subjectDraft, scope })} groups={groupList} instances={instanceList} />
            {subjectDraft.id ? (
              <p className="text-label-small text-on-surface-variant">ID：<span className="font-mono">{subjectDraft.id}</span></p>
            ) : null}
          </div>
        ) : null}
      </Dialog>

      {/* ---------- 时间表编辑 ---------- */}
      <Dialog
        open={layoutDraft !== null}
        onClose={() => setLayoutDraft(null)}
        size="xl"
        title={layoutDraft?.id ? '编辑时间表' : '新建时间表'}
        description="每个时间点包含起止时间、类型（上课/课间/分割线/行动）与默认科目。"
        footer={
          <>
            <Button variant="text" onClick={() => setLayoutDraft(null)}>
              取消
            </Button>
            <Button loading={saving} onClick={saveLayout}>
              保存
            </Button>
          </>
        }
      >
        {layoutDraft ? (
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField label="时间表名称" value={layoutDraft.name} onChange={(e) => setLayoutDraft({ ...layoutDraft, name: e.target.value })} />
              <ScopePicker value={layoutDraft.scope} onChange={(scope) => setLayoutDraft({ ...layoutDraft, scope })} groups={groupList} instances={instanceList} />
            </div>
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-title-small text-on-surface">时间点（{layoutDraft.items.length}）</span>
                <Button
                  size="sm"
                  variant="tonal"
                  icon={<Plus className="size-4" />}
                  onClick={() => {
                    const last = layoutDraft.items[layoutDraft.items.length - 1];
                    const nextStart = last ? last.endTime : '08:00:00';
                    const [hh, mm] = nextStart.split(':').map(Number);
                    const endMinutes = hh * 60 + mm + 45;
                    const endTime = `${String(Math.floor(endMinutes / 60) % 24).padStart(2, '0')}:${String(endMinutes % 60).padStart(2, '0')}:00`;
                    setLayoutDraft({ ...layoutDraft, items: [...layoutDraft.items, { ...EMPTY_ITEM, startTime: nextStart, endTime }] });
                  }}
                >
                  添加时间点
                </Button>
              </div>
              <div className="space-y-2">
                {layoutDraft.items.map((item, index) => (
                  <div key={index} className="rounded-lg border border-outline-variant bg-surface-container-low p-3">
                    <div className="grid gap-3 md:grid-cols-[1fr_1fr_1fr_1.4fr_1.4fr_auto]">
                      <label className="block">
                        <span className="mb-1 block text-label-small text-on-surface-variant">开始</span>
                        <input type="time" step={1} value={item.startTime} onChange={(e) => patchItem(index, { startTime: e.target.value })} className={TIME_INPUT} />
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-label-small text-on-surface-variant">结束</span>
                        <input type="time" step={1} value={item.endTime} onChange={(e) => patchItem(index, { endTime: e.target.value })} className={TIME_INPUT} />
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-label-small text-on-surface-variant">类型</span>
                        <select value={item.timeType} onChange={(e) => patchItem(index, { timeType: Number(e.target.value) })} className={TIME_INPUT}>
                          {Object.entries(TIME_TYPE_LABELS).map(([value, label]) => (
                            <option key={value} value={value}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-label-small text-on-surface-variant">名称 / 课间名</span>
                        <input value={item.breakName} onChange={(e) => patchItem(index, { breakName: e.target.value })} placeholder="如：大课间" className={TIME_INPUT} />
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-label-small text-on-surface-variant">默认科目</span>
                        <select value={item.defaultClassId} onChange={(e) => patchItem(index, { defaultClassId: e.target.value })} className={TIME_INPUT}>
                          <option value="">无</option>
                          {(allSubjects.data ?? []).map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <div className="flex items-end gap-0.5 pb-0.5">
                        <IconButton label="上移" size="sm" disabled={index === 0} onClick={() => moveItem(index, -1)}>
                          <ArrowUp className="size-4" />
                        </IconButton>
                        <IconButton label="下移" size="sm" disabled={index === layoutDraft.items.length - 1} onClick={() => moveItem(index, 1)}>
                          <ArrowDown className="size-4" />
                        </IconButton>
                        <IconButton label="删除" size="sm" onClick={() => setLayoutDraft({ ...layoutDraft, items: layoutDraft.items.filter((_, i) => i !== index) })}>
                          <Trash2 className="size-4" />
                        </IconButton>
                      </div>
                    </div>
                    <div className="mt-2">
                      <Switch checked={item.isHideDefault} onChange={(v) => patchItem(index, { isHideDefault: v })} label="隐藏默认科目" description="勾选后课表默认显示为自习" />
                    </div>
                  </div>
                ))}
                {layoutDraft.items.length === 0 ? <p className="py-6 text-center text-body-small text-on-surface-variant">暂无时间点，点击右上角添加。</p> : null}
              </div>
            </div>
          </div>
        ) : null}
      </Dialog>

      {/* ---------- 课表编辑 ---------- */}
      <Dialog
        open={planDraft !== null}
        onClose={() => setPlanDraft(null)}
        size="xl"
        title={planDraft?.id ? '编辑课表' : '新建课表'}
        description="课表按时间表的每个上课节次排列科目，并可通过生效规则指定星期与轮换周。"
        footer={
          <>
            <Button variant="text" onClick={() => setPlanDraft(null)}>
              取消
            </Button>
            <Button loading={saving} onClick={savePlan}>
              保存
            </Button>
          </>
        }
      >
        {planDraft ? (
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField label="课表名称" value={planDraft.name} onChange={(e) => setPlanDraft({ ...planDraft, name: e.target.value })} />
              <Select
                label="引用的时间表"
                value={planDraft.timeLayoutId}
                onChange={(e) => setPlanDraft({ ...planDraft, timeLayoutId: e.target.value })}
                options={[{ value: '', label: '请选择时间表' }, ...(allLayouts.data ?? []).map((l) => ({ value: l.id, label: l.name }))]}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Select
                label="生效星期"
                value={planDraft.weekDay}
                onChange={(e) => setPlanDraft({ ...planDraft, weekDay: Number(e.target.value) })}
                options={Object.entries(WEEK_DAY_LABELS).map(([value, label]) => ({ value: Number(value), label }))}
              />
              <Select
                label="轮换周"
                value={planDraft.weekCountDiv}
                onChange={(e) => setPlanDraft({ ...planDraft, weekCountDiv: Number(e.target.value) })}
                options={[
                  { value: 0, label: '不轮换（每周生效）' },
                  { value: 1, label: '单周' },
                  { value: 2, label: '双周' },
                ]}
              />
              <TextField label="轮换周期总周数" type="number" min={0} value={planDraft.weekCountDivTotal} onChange={(e) => setPlanDraft({ ...planDraft, weekCountDivTotal: Number(e.target.value) })} hint="不轮换时填 0" />
            </div>
            <div className="rounded-lg bg-surface-container-high p-4">
              <Switch checked={planDraft.isEnabled} onChange={(v) => setPlanDraft({ ...planDraft, isEnabled: v })} label="启用该课表" />
            </div>
            <ScopePicker value={planDraft.scope} onChange={(scope) => setPlanDraft({ ...planDraft, scope })} groups={groupList} instances={instanceList} />

            <div>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span className="text-title-small text-on-surface">课程安排（{planDraft.classes.length} 节）</span>
                <div className="flex gap-2">
                  <Button size="sm" variant="outlined" onClick={fillClassesFromLayout}>
                    按时间表补齐
                  </Button>
                  <Button
                    size="sm"
                    variant="tonal"
                    icon={<Plus className="size-4" />}
                    onClick={() => setPlanDraft({ ...planDraft, classes: [...planDraft.classes, { subjectId: '', isChangedClass: false, isEnabled: true }] })}
                  >
                    添加一节
                  </Button>
                </div>
              </div>
              <div className="space-y-2">
                {planDraft.classes.map((cls, index) => (
                  <div key={index} className="flex flex-wrap items-end gap-3 rounded-lg border border-outline-variant bg-surface-container-low p-3">
                    <span className="flex size-9 items-center justify-center rounded-full bg-secondary-container text-label-large text-on-secondary-container">{index + 1}</span>
                    <label className="block min-w-[200px] flex-1">
                      <span className="mb-1 block text-label-small text-on-surface-variant">科目</span>
                      <select value={cls.subjectId} onChange={(e) => setPlanDraft({ ...planDraft, classes: planDraft.classes.map((c, i) => (i === index ? { ...c, subjectId: e.target.value } : c)) })} className={TIME_INPUT}>
                        <option value="">未指定</option>
                        {(allSubjects.data ?? []).map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="flex items-center gap-4 pb-1">
                      <Switch checked={cls.isEnabled} onChange={(v) => setPlanDraft({ ...planDraft, classes: planDraft.classes.map((c, i) => (i === index ? { ...c, isEnabled: v } : c)) })} label="生效" />
                      <Switch checked={cls.isChangedClass} onChange={(v) => setPlanDraft({ ...planDraft, classes: planDraft.classes.map((c, i) => (i === index ? { ...c, isChangedClass: v } : c)) })} label="换课" />
                    </div>
                    <IconButton label="删除该节" size="sm" onClick={() => setPlanDraft({ ...planDraft, classes: planDraft.classes.filter((_, i) => i !== index) })}>
                      <Trash2 className="size-4" />
                    </IconButton>
                  </div>
                ))}
                {planDraft.classes.length === 0 ? (
                  <p className="py-6 text-center text-body-small text-on-surface-variant">还没有课程安排，可点击「按时间表补齐」自动生成节次。</p>
                ) : null}
              </div>
            </div>
          </div>
        ) : null}
      </Dialog>

      {/* ---------- 导入（Excel 表格 / JSON 档案） ---------- */}
      <Dialog
        open={importDraft !== null || excelDraft !== null}
        onClose={() => {
          setImportDraft(null);
          setExcelDraft(null);
        }}
        size="lg"
        title={excelDraft ? '从 Excel 导入档案对象' : '导入 ClassIsland 档案 JSON'}
        description={
          excelDraft
            ? '按 docs/EXCEL.md 的工作簿规范，一次导入科目、时间表与课表；可先解析预览，再确认导入。'
            : '粘贴或选择导出的档案文件，按对象类型与范围导入。'
        }
        footer={
          excelDraft ? (
            <>
              <Button
                variant="text"
                onClick={() => {
                  setExcelDraft(null);
                }}
              >
                取消
              </Button>
              <Button variant="tonal" icon={<Download className="size-4" />} onClick={downloadTemplate}>
                下载模板
              </Button>
              <Button variant="outlined" loading={excelDraft.busy} disabled={!excelDraft.workbook} onClick={() => void runExcelImport(true)}>
                解析并预览
              </Button>
              <Button loading={excelDraft.busy} disabled={!excelDraft.preview || excelDraft.busy || excelPreviewTotal === 0} onClick={() => void runExcelImport(false)}>
                确认导入
              </Button>
            </>
          ) : (
            <>
              <Button variant="text" onClick={() => setImportDraft(null)}>
                取消
              </Button>
              <Button loading={saving} onClick={submitImport}>
                开始导入
              </Button>
            </>
          )
        }
      >
        <div className="space-y-4">
          <SegmentedButton
            value={excelDraft ? 'excel' : 'json'}
            onChange={(mode) => (mode === 'excel' ? switchToExcel() : switchToJson())}
            options={[
              { value: 'excel', label: 'Excel 表格' },
              { value: 'json', label: 'JSON 档案' },
            ]}
          />

          {excelDraft ? (
            <div className="space-y-4">
              <ScopePicker
                value={excelDraft.scope}
                onChange={(scope) => setExcelDraft({ ...excelDraft, scope, preview: null })}
                groups={groupList}
                instances={instanceList}
              />
              <div className="rounded-lg bg-secondary-container/60 px-4 py-3 text-body-small text-on-secondary-container">
                工作簿需包含「科目」「时间表」「课表」三张工作表（可只填其中几张），表头位于第 1 行；同范围内同名的对象会被更新，其余新建。完整列定义见{' '}
                <span className="font-mono">docs/EXCEL.md</span>，也可以先点底部「下载模板」。
              </div>
              <div>
                <label className="mb-1.5 block text-label-large text-on-surface-variant">选择 Excel 文件（.xlsx）</label>
                <input
                  type="file"
                  accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  className="block w-full text-body-small text-on-surface-variant file:mr-3 file:rounded-full file:border-0 file:bg-secondary-container file:px-4 file:py-2 file:text-label-large file:text-on-secondary-container"
                  onChange={async (event) => {
                    const file = event.target.files?.[0];
                    if (file) await readExcelFile(file);
                  }}
                />
                {excelDraft.fileName ? (
                  <div className="mt-2">
                    <Badge tone="primary">已选择：{excelDraft.fileName}</Badge>
                  </div>
                ) : null}
              </div>

              {excelDraft.preview ? (
                <div className="space-y-3">
                  <div className="grid gap-2 sm:grid-cols-3">
                    {([
                      ['科目', excelDraft.preview.subjects],
                      ['时间表', excelDraft.preview.timelayouts],
                      ['课表', excelDraft.preview.classplans],
                    ] as const).map(([label, stat]) => (
                      <div key={label} className="rounded-lg bg-surface-container-high px-4 py-3">
                        <div className="text-label-large text-on-surface-variant">{label}</div>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          <Badge tone="tertiary">新增 {stat.created}</Badge>
                          <Badge tone="primary">更新 {stat.updated}</Badge>
                          {stat.skipped > 0 ? <Badge tone="error">跳过 {stat.skipped}</Badge> : null}
                        </div>
                      </div>
                    ))}
                  </div>
                  {excelDraft.preview.errors.length > 0 ? (
                    <div className="rounded-lg bg-error-container p-4 text-on-error-container">
                      <div className="text-title-small">需修正的 {excelDraft.preview.errors.length} 处问题（出错行会被跳过，其余行照常导入）</div>
                      <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto text-body-small">
                        {excelDraft.preview.errors.map((err, index) => (
                          <li key={index}>
                            [{err.sheet} 第 {err.row} 行] {err.message}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  {excelDraft.preview.warnings.length > 0 ? (
                    <div className="rounded-lg bg-surface-container-high p-4">
                      <div className="text-title-small text-on-surface">提醒 {excelDraft.preview.warnings.length} 条</div>
                      <ul className="mt-2 max-h-32 space-y-1 overflow-y-auto text-body-small text-on-surface-variant">
                        {excelDraft.preview.warnings.map((item, index) => (
                          <li key={index}>
                            [{item.sheet} 第 {item.row} 行] {item.message}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </div>
              ) : (
                <p className="text-body-small text-on-surface-variant">选择 .xlsx 文件后点击「解析并预览」查看将要新增 / 更新 / 跳过的条目，确认无误后再「确认导入」。</p>
              )}
            </div>
          ) : importDraft ? (
            <div className="space-y-4">
              <Select
                label="导入对象类型"
                value={importDraft.kind}
                onChange={(e) => setImportDraft({ ...importDraft, kind: e.target.value as Kind })}
                options={KINDS.map((k) => ({ value: k, label: KIND_LABEL[k] }))}
              />
              <ScopePicker value={importDraft.scope} onChange={(scope) => setImportDraft({ ...importDraft, scope })} groups={groupList} instances={instanceList} />
              <div className="rounded-lg bg-surface-container-high p-4">
                <Switch checked={importDraft.replace} onChange={(v) => setImportDraft({ ...importDraft, replace: v })} label="覆盖导入（同 ID 对象覆盖，其他删除）" description="关闭时仅新增或覆盖同 ID 的对象，保留原有对象" />
              </div>
              <div>
                <label className="mb-1.5 block text-label-large text-on-surface-variant">选择档案文件（可选）</label>
                <input
                  type="file"
                  accept="application/json,.json"
                  className="block w-full text-body-small text-on-surface-variant file:mr-3 file:rounded-full file:border-0 file:bg-secondary-container file:px-4 file:py-2 file:text-label-large file:text-on-secondary-container"
                  onChange={async (event) => {
                    const file = event.target.files?.[0];
                    if (file) setImportDraft({ ...importDraft, text: await file.text() });
                  }}
                />
              </div>
              <TextArea
                label="档案 JSON"
                rows={10}
                value={importDraft.text}
                onChange={(e) => setImportDraft({ ...importDraft, text: e.target.value })}
                hint="格式：{ Name, Subjects: {GUID: CiSubject}, TimeLayouts: {GUID: CiTimeLayout}, ClassPlans: {GUID: CiClassPlan} }"
              />
            </div>
          ) : null}
        </div>
      </Dialog>

      {/* ---------- 删除确认 ---------- */}
      <Dialog
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        size="sm"
        title={`删除${deleteTarget ? KIND_LABEL[deleteTarget.kind] : ''}？`}
        description={deleteTarget ? `将删除「${deleteTarget.name}」，引用它的课表/时间表可能受影响。` : undefined}
        footer={
          <>
            <Button variant="text" onClick={() => setDeleteTarget(null)}>
              取消
            </Button>
            <Button variant="danger" loading={saving} onClick={removeObject}>
              确认删除
            </Button>
          </>
        }
      />
    </div>
  );
}
