import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import ExcelJS from 'exceljs';
import {
  TIME_TYPE_LABELS,
  WEEK_DAY_LABELS,
  type ExcelImportKindResult,
  type ExcelImportResultDto,
  type ExcelImportRowError,
  type ScopeType,
  type SubjectDto,
  type TimeLayoutItemDto,
} from '@archipelago/shared';
import { ProfilesService } from './profiles.service';

/* ------------------------------------------------------------------ *
 * 表格规范（与 docs/EXCEL.md 一一对应）
 *   工作表：科目 / 时间表 / 课表
 * ------------------------------------------------------------------ */

type ColumnSpec = Record<string, string[]>;

const SUBJECT_HEADERS: ColumnSpec = {
  name: ['科目名称', '科目', '名称'],
  initial: ['简称'],
  teacher: ['教师', '教师姓名'],
  outdoor: ['是否室外', '室外'],
};
const LAYOUT_HEADERS: ColumnSpec = {
  layoutName: ['时间表名称', '时间表'],
  timeType: ['类型', '时间类型'],
  start: ['开始时间', '开始'],
  end: ['结束时间', '结束'],
  itemName: ['名称', '课间名', '节次名'],
  defaultSubject: ['默认科目', '默认科目名称'],
  hideDefault: ['隐藏默认科目'],
};
const PLAN_HEADERS: ColumnSpec = {
  planName: ['课表名称', '课表'],
  layoutName: ['时间表', '时间表名称', '引用时间表'],
  weekDay: ['生效星期', '星期'],
  weekDiv: ['轮换周', '轮换'],
  weekTotal: ['总周数', '轮换周期总周数'],
  index: ['节次', '节次序号', '序号'],
  subject: ['科目', '科目名称'],
  enabled: ['是否生效', '生效'],
  changed: ['换课', '是否换课'],
};

const SHEET_SUBJECTS = '科目';
const SHEET_LAYOUTS = '时间表';
const SHEET_PLANS = '课表';

const TIME_TYPE_BY_TEXT: Record<string, number> = Object.fromEntries(
  Object.entries(TIME_TYPE_LABELS).map(([value, label]) => [label, Number(value)]),
);
const WEEKDAY_BY_TEXT: Record<string, number> = {
  每天: 0,
  周一: 1,
  周二: 2,
  周三: 3,
  周四: 4,
  周五: 5,
  周六: 6,
  周日: 7,
  星期日: 7,
  周天: 7,
};

const pad2 = (value: number) => String(value).padStart(2, '0');

function cellText(cell: ExcelJS.Cell): string {
  const value = cell.value;
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number') return String(value);
  if (typeof value === 'boolean') return value ? '是' : '否';
  if (value instanceof Date) return `${value.getUTCFullYear()}-${pad2(value.getUTCMonth() + 1)}-${pad2(value.getUTCDate())} ${pad2(value.getUTCHours())}:${pad2(value.getUTCMinutes())}`;
  if (typeof value === 'object') {
    if ('richText' in value && Array.isArray(value.richText)) return value.richText.map((part) => part.text).join('').trim();
    if ('result' in value && (value as { result?: unknown }).result !== undefined && (value as { result?: unknown }).result !== null) {
      return String((value as { result?: unknown }).result).trim();
    }
    if ('text' in value) return String((value as { text?: unknown }).text ?? '').trim();
  }
  return String(cell.text ?? '').trim();
}

function parseTimeCell(cell: ExcelJS.Cell, label: string): string {
  const value = cell.value;
  if (value === null || value === undefined || value === '') throw new Error(`${label}不能为空`);
  if (value instanceof Date) return `${pad2(value.getUTCHours())}:${pad2(value.getUTCMinutes())}:${pad2(value.getUTCSeconds())}`;
  if (typeof value === 'number') {
    const totalMinutes = Math.round(value * 24 * 60);
    if (totalMinutes < 0 || totalMinutes >= 24 * 60) throw new Error(`${label}超出一天范围`);
    return `${pad2(Math.floor(totalMinutes / 60))}:${pad2(totalMinutes % 60)}:00`;
  }
  const text = cellText(cell);
  const match = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(text);
  if (!match) throw new Error(`${label}格式应为 HH:mm 或 HH:mm:ss，当前为 "${text}"`);
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) throw new Error(`${label}不是有效时间："${text}"`);
  return `${pad2(hours)}:${pad2(minutes)}:${String(match[3] ?? '00')}`;
}

function parseBoolText(text: string, label: string, fallback: boolean): boolean {
  const raw = text.trim();
  if (!raw) return fallback;
  const lower = raw.toLowerCase();
  if (['是', 'y', 'yes', 'true', '1', '√', '✔', '✓'].includes(lower)) return true;
  if (['否', 'n', 'no', 'false', '0', '×', '✗', '✘'].includes(lower)) return false;
  throw new Error(`${label}只能填“是”或“否”，当前为 "${raw}"`);
}

function parseIntText(text: string, label: string): number {
  const raw = text.trim();
  if (!raw) throw new Error(`${label}不能为空`);
  if (!/^-?\d+$/.test(raw)) throw new Error(`${label}应为整数，当前为 "${raw}"`);
  return Number(raw);
}

function parseTimeType(text: string): number {
  const raw = text.trim();
  if (!raw) throw new Error('类型不能为空（上课 / 课间 / 分割线 / 行动）');
  if (/^\d+$/.test(raw) && [0, 1, 2, 3].includes(Number(raw))) return Number(raw);
  const mapped = TIME_TYPE_BY_TEXT[raw];
  if (mapped === undefined) throw new Error(`类型只能填 上课 / 课间 / 分割线 / 行动，当前为 "${raw}"`);
  return mapped;
}

function parseWeekDay(text: string): number {
  const raw = text.trim();
  if (!raw) throw new Error('生效星期不能为空（每天 / 周一 … 周日）');
  if (/^[0-7]$/.test(raw)) return Number(raw);
  const mapped = WEEKDAY_BY_TEXT[raw];
  if (mapped === undefined) throw new Error(`生效星期只能填 每天 / 周一 … 周日，当前为 "${raw}"`);
  return mapped;
}

function parseWeekDiv(text: string): number {
  const raw = text.trim();
  if (!raw) return 0;
  if (/^[0-2]$/.test(raw)) return Number(raw);
  if (raw === '不轮换' || raw === '无') return 0;
  if (raw === '单周') return 1;
  if (raw === '双周') return 2;
  throw new Error(`轮换周只能填 不轮换 / 单周 / 双周（或 0 / 1 / 2），当前为 "${raw}"`);
}

function resolveColumns(ws: ExcelJS.Worksheet, sheetLabel: string, spec: ColumnSpec, required: string[]): Record<string, number> {
  const headerRow = ws.getRow(1);
  const headers = new Map<string, number>();
  const lastCol = Math.max(ws.columnCount || 0, headerRow.cellCount || 0, 1);
  for (let col = 1; col <= lastCol; col += 1) {
    const text = cellText(headerRow.getCell(col));
    if (text && !headers.has(text)) headers.set(text, col);
  }
  const columns: Record<string, number> = {};
  for (const [field, aliases] of Object.entries(spec)) {
    for (const alias of aliases) {
      const col = headers.get(alias);
      if (col !== undefined) {
        columns[field] = col;
        break;
      }
    }
  }
  const missing = required.filter((field) => columns[field] === undefined).map((field) => spec[field][0]);
  if (missing.length > 0) {
    throw new BadRequestException(`工作表「${sheetLabel}」缺少必填列：${missing.join('、')}（表头须位于第 1 行，列名见 docs/EXCEL.md）`);
  }
  return columns;
}

function findSheet(wb: ExcelJS.Workbook, name: string): ExcelJS.Worksheet | undefined {
  return wb.worksheets.find((ws) => ws.name.trim() === name);
}

function decodeWorkbook(input: string): Buffer {
  const raw = String(input ?? '').trim();
  if (!raw) throw new BadRequestException('缺少 workbook（请上传 .xlsx 文件的 base64）');
  const base64 = raw.replace(/^data:[^;]+;base64,/, '');
  const buffer = Buffer.from(base64, 'base64');
  if (buffer.length === 0) throw new BadRequestException('workbook 不是有效的 base64');
  if (buffer.length > 8 * 1024 * 1024) throw new BadRequestException('工作簿过大（上限 8 MB）');
  if (buffer[0] !== 0x50 || buffer[1] !== 0x4b) throw new BadRequestException('文件不是 .xlsx 工作簿（xlsx 为 ZIP 容器）');
  return buffer;
}

const emptyKind = (): ExcelImportKindResult => ({ created: 0, updated: 0, skipped: 0 });

interface ParsedSubject {
  row: number;
  name: string;
  initial: string;
  teacherName: string;
  isOutDoor: boolean;
}
interface ParsedLayoutItem {
  row: number;
  timeType: number;
  startTime: string;
  endTime: string;
  itemName: string;
  defaultSubjectName: string;
  hideDefault: boolean;
}
interface ParsedLayout {
  name: string;
  row: number;
  items: ParsedLayoutItem[];
  invalid: boolean;
}
interface ParsedPlanClass {
  row: number;
  index: number;
  subjectName: string;
  isEnabled: boolean;
  isChangedClass: boolean;
}
interface ParsedPlan {
  name: string;
  row: number;
  rows: number;
  layoutName: string;
  weekDay: number;
  weekCountDiv: number;
  weekCountDivTotal: number;
  classes: ParsedPlanClass[];
  invalid: boolean;
}

@Injectable()
export class ProfilesExcelService {
  private readonly logger = new Logger(ProfilesExcelService.name);

  constructor(private readonly profiles: ProfilesService) {}

  /* ---------- 模板 ---------- */

  async buildTemplate(): Promise<Buffer> {
    const wb = new ExcelJS.Workbook();
    wb.creator = 'Archipelago 群岛集控';
    wb.created = new Date();

    const styleHeader = (ws: ExcelJS.Worksheet, widths: number[]) => {
      const row = ws.getRow(1);
      row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF3D5AFE' } };
      row.alignment = { vertical: 'middle' };
      row.height = 22;
      ws.views = [{ state: 'frozen', ySplit: 1 }];
      widths.forEach((width, index) => {
        ws.getColumn(index + 1).width = width;
      });
    };

    const subjects = wb.addWorksheet(SHEET_SUBJECTS);
    subjects.addRow(['科目名称', '简称', '教师', '是否室外']);
    subjects.addRow(['语文', '语', '王老师', '否']);
    subjects.addRow(['数学', '数', '李老师', '否']);
    subjects.addRow(['英语', '英', '张老师', '否']);
    subjects.addRow(['体育', '体', '郑老师', '是']);
    styleHeader(subjects, [18, 10, 16, 12]);

    const layouts = wb.addWorksheet(SHEET_LAYOUTS);
    layouts.addRow(['时间表名称', '类型', '开始时间', '结束时间', '名称', '默认科目', '隐藏默认科目']);
    layouts.addRow(['标准作息', '上课', '08:00', '08:45', '', '', '否']);
    layouts.addRow(['标准作息', '课间', '08:45', '08:55', '课间休息', '', '否']);
    layouts.addRow(['标准作息', '上课', '08:55', '09:40', '', '', '否']);
    layouts.addRow(['标准作息', '课间', '09:40', '10:10', '大课间', '', '否']);
    styleHeader(layouts, [16, 10, 12, 12, 16, 14, 14]);

    const plans = wb.addWorksheet(SHEET_PLANS);
    plans.addRow(['课表名称', '时间表', '生效星期', '轮换周', '总周数', '节次', '科目', '是否生效', '换课']);
    plans.addRow(['周一课表', '标准作息', '周一', '不轮换', 0, 1, '语文', '是', '否']);
    plans.addRow(['周一课表', '标准作息', '周一', '不轮换', 0, 2, '数学', '是', '否']);
    plans.addRow(['周一课表', '标准作息', '周一', '不轮换', 0, 3, '英语', '是', '否']);
    styleHeader(plans, [16, 14, 10, 10, 9, 8, 12, 10, 8]);

    const guide = wb.addWorksheet('填写说明');
    guide.getColumn(1).width = 110;
    const lines = [
      'Archipelago 群岛集控 · Excel 导入模板说明（完整规范见 docs/EXCEL.md）',
      '',
      '1. 本工作簿包含三张可导入的工作表：「科目」「时间表」「课表」，可只填其中一张或几张；不需要的表可留空或删除。',
      '2. 表头必须位于第 1 行；列名与顺序见各工作表第 1 行。带 * 的列为必填。',
      '3. 「科目」：科目名称必填；简称留空时取名称首字；是否室外填 是/否（留空视为否）。',
      '4. 「时间表」：按行顺序组成节次；类型填 上课/课间/分割线/行动（或 0/1/2/3）；时间填 HH:mm 或 HH:mm:ss（Excel 时间单元格同样支持）；多个同名时间表自动合并为一个。',
      '5. 「时间表」的默认科目、「课表」的科目需在本工作簿的「科目」表中定义，或系统中已存在同名科目；否则该行会被跳过并在导入结果中报错（课表中未知科目按“未指定”导入并给出警告）。',
      '6. 「课表」：同一课表名称需指定相同的时间表与生效规则；节次填写 1..N 的顺序号，决定该课表内各节课程的先后。',
      '7. 导入范围（全部实例 / 指定分组 / 指定实例）作用于本次导入的全部对象；同范围内同名的对象会被更新，其余新建。',
      '8. 出错的行会被跳过并在结果中列出行号与原因，其余行照常导入；建议先用“解析预览”确认无误后再导入。',
      '9. 示例行可直接修改使用，也可删除后填写自己的数据。',
    ];
    lines.forEach((line, index) => {
      const row = guide.getRow(index + 1);
      row.getCell(1).value = line;
      if (index === 0) row.font = { bold: true, size: 13 };
    });

    const buffer = await wb.xlsx.writeBuffer();
    return Buffer.from(buffer);
  }

  /* ---------- 导入 ---------- */

  async importWorkbook(input: { workbook: string; scopeType: ScopeType; scopeId?: string | null; dryRun?: boolean }): Promise<ExcelImportResultDto> {
    const scopeType = input.scopeType;
    if (!['global', 'group', 'instance'].includes(scopeType)) throw new BadRequestException('scopeType 只能是 global / group / instance');
    const scopeId = scopeType === 'global' ? null : (input.scopeId ? String(input.scopeId) : null);
    if (scopeType !== 'global' && !scopeId) throw new BadRequestException('指定分组或实例范围时必须提供 scopeId');
    const dryRun = Boolean(input.dryRun);

    const buffer = decodeWorkbook(input.workbook);
    const wb = new ExcelJS.Workbook();
    try {
      await wb.xlsx.load(buffer as unknown as ArrayBuffer);
    } catch {
      throw new BadRequestException('无法解析工作簿，请确认文件是有效的 .xlsx');
    }

    const sheetSubjects = findSheet(wb, SHEET_SUBJECTS);
    const sheetLayouts = findSheet(wb, SHEET_LAYOUTS);
    const sheetPlans = findSheet(wb, SHEET_PLANS);
    if (!sheetSubjects && !sheetLayouts && !sheetPlans) {
      throw new BadRequestException('工作簿中未找到「科目」「时间表」「课表」中的任何一个工作表，请参考 docs/EXCEL.md 或下载模板');
    }

    const errors: ExcelImportRowError[] = [];
    const warnings: ExcelImportRowError[] = [];
    const result: ExcelImportResultDto = {
      dryRun,
      scopeType,
      scopeId,
      sheets: { subjects: Boolean(sheetSubjects), timelayouts: Boolean(sheetLayouts), classplans: Boolean(sheetPlans) },
      subjects: emptyKind(),
      timelayouts: emptyKind(),
      classplans: emptyKind(),
      errors,
      warnings,
    };
    const fail = (sheet: string, row: number, message: string): void => {
      errors.push({ sheet, row, message });
    };

    /* 1. 解析「科目」 */
    const subjectRows: ParsedSubject[] = [];
    const subjectSeen = new Map<string, number>();
    if (sheetSubjects) {
      const columns = resolveColumns(sheetSubjects, SHEET_SUBJECTS, SUBJECT_HEADERS, ['name']);
      for (let r = 2; r <= sheetSubjects.rowCount; r += 1) {
        const row = sheetSubjects.getRow(r);
        const text = (field: string) => (columns[field] === undefined ? '' : cellText(row.getCell(columns[field])));
        const name = text('name');
        if (!name && !text('initial') && !text('teacher') && !text('outdoor')) continue;
        try {
          if (!name) throw new Error('科目名称不能为空');
          const duplicateRow = subjectSeen.get(name);
          if (duplicateRow !== undefined) throw new Error(`科目名称「${name}」与第 ${duplicateRow} 行重复`);
          const parsed: ParsedSubject = {
            row: r,
            name,
            initial: text('initial') || name.slice(0, 1),
            teacherName: text('teacher'),
            isOutDoor: parseBoolText(text('outdoor'), '是否室外', false),
          };
          subjectSeen.set(name, r);
          subjectRows.push(parsed);
        } catch (error) {
          result.subjects.skipped += 1;
          fail(SHEET_SUBJECTS, r, errorMessage(error));
        }
      }
    }

    /* 2. 解析「时间表」 */
    const layoutMap = new Map<string, ParsedLayout>();
    if (sheetLayouts) {
      const columns = resolveColumns(sheetLayouts, SHEET_LAYOUTS, LAYOUT_HEADERS, ['layoutName', 'timeType', 'start', 'end']);
      for (let r = 2; r <= sheetLayouts.rowCount; r += 1) {
        const row = sheetLayouts.getRow(r);
        const text = (field: string) => (columns[field] === undefined ? '' : cellText(row.getCell(columns[field])));
        const layoutName = text('layoutName');
        const anyValue = ['layoutName', 'timeType', 'start', 'end', 'itemName', 'defaultSubject', 'hideDefault'].some((field) => text(field) !== '');
        if (!anyValue) continue;
        try {
          if (!layoutName) throw new Error('时间表名称不能为空');
          const timeType = parseTimeType(text('timeType'));
          const startTime = parseTimeCell(row.getCell(columns.start), '开始时间');
          const endTime = parseTimeCell(row.getCell(columns.end), '结束时间');
          if (endTime <= startTime) throw new Error(`结束时间 ${endTime} 必须晚于开始时间 ${startTime}`);
          const item: ParsedLayoutItem = {
            row: r,
            timeType,
            startTime,
            endTime,
            itemName: text('itemName'),
            defaultSubjectName: text('defaultSubject'),
            hideDefault: parseBoolText(text('hideDefault'), '隐藏默认科目', false),
          };
          const existing = layoutMap.get(layoutName);
          if (existing) {
            existing.items.push(item);
          } else {
            layoutMap.set(layoutName, { name: layoutName, row: r, items: [item], invalid: false });
          }
        } catch (error) {
          result.timelayouts.skipped += 1;
          fail(SHEET_LAYOUTS, r, errorMessage(error));
        }
      }
    }

    /* 3. 解析「课表」 */
    const planMap = new Map<string, ParsedPlan>();
    if (sheetPlans) {
      const columns = resolveColumns(sheetPlans, SHEET_PLANS, PLAN_HEADERS, ['planName', 'layoutName', 'weekDay', 'index']);
      for (let r = 2; r <= sheetPlans.rowCount; r += 1) {
        const row = sheetPlans.getRow(r);
        const text = (field: string) => (columns[field] === undefined ? '' : cellText(row.getCell(columns[field])));
        const planName = text('planName');
        const anyValue = Object.keys(PLAN_HEADERS).some((field) => text(field) !== '');
        if (!anyValue) continue;
        try {
          if (!planName) throw new Error('课表名称不能为空');
          const layoutName = text('layoutName');
          if (!layoutName) throw new Error('时间表不能为空');
          const weekDay = parseWeekDay(text('weekDay'));
          const weekCountDiv = parseWeekDiv(text('weekDiv'));
          const totalText = text('weekTotal');
          const weekCountDivTotal = totalText === '' ? (weekCountDiv > 0 ? 2 : 0) : parseIntText(totalText, '总周数');
          const index = parseIntText(text('index'), '节次');
          if (index < 1 || index > 30) throw new Error(`节次应在 1..30 之间，当前为 ${index}`);
          const subjectName = text('subject');
          const isEnabled = parseBoolText(text('enabled'), '是否生效', true);
          const isChangedClass = parseBoolText(text('changed'), '换课', false);

          const existing = planMap.get(planName);
          if (existing) {
            if (existing.layoutName !== layoutName) throw new Error(`同一课表的「时间表」不一致（第 ${existing.row} 行为「${existing.layoutName}」）`);
            if (existing.weekDay !== weekDay) throw new Error(`同一课表的「生效星期」不一致（第 ${existing.row} 行）`);
            if (existing.weekCountDiv !== weekCountDiv || existing.weekCountDivTotal !== weekCountDivTotal) {
              throw new Error(`同一课表的轮换规则不一致（第 ${existing.row} 行）`);
            }
            if (existing.classes.some((item) => item.index === index)) throw new Error(`节次 ${index} 在同一课表中重复`);
            existing.classes.push({ row: r, index, subjectName, isEnabled, isChangedClass });
            existing.rows += 1;
          } else {
            planMap.set(planName, {
              name: planName,
              row: r,
              rows: 1,
              layoutName,
              weekDay,
              weekCountDiv,
              weekCountDivTotal,
              classes: [{ row: r, index, subjectName, isEnabled, isChangedClass }],
              invalid: false,
            });
          }
        } catch (error) {
          result.classplans.skipped += 1;
          fail(SHEET_PLANS, r, errorMessage(error));
        }
      }
    }

    /* 4. 读取现有对象并校验引用 */
    const [existingSubjects, existingLayouts, existingPlans] = await Promise.all([
      this.profiles.listSubjects({}),
      this.profiles.listTimeLayouts({}),
      this.profiles.listClassPlans({}),
    ]);
    const sameScope = (item: { scopeType: ScopeType; scopeId: string | null }): boolean => item.scopeType === scopeType && (item.scopeId ?? null) === scopeId;
    const findExistingSubject = (name: string): SubjectDto | undefined =>
      existingSubjects.find((s) => s.name === name && sameScope(s)) ??
      existingSubjects.find((s) => s.name === name && s.scopeType === 'global') ??
      existingSubjects.find((s) => s.name === name);

    const subjectNameAvailable = (name: string): boolean => subjectSeen.has(name) || existingSubjects.some((s) => s.name === name);

    // 校验时间表的默认科目，剔除出错的时间点
    for (const layout of layoutMap.values()) {
      const keptItems: ParsedLayoutItem[] = [];
      for (const item of layout.items) {
        if (item.defaultSubjectName && !subjectNameAvailable(item.defaultSubjectName)) {
          result.timelayouts.skipped += 1;
          fail(SHEET_LAYOUTS, item.row, `默认科目「${item.defaultSubjectName}」不存在：请先在「科目」表中定义，或填写系统中已有的科目名称`);
          continue;
        }
        keptItems.push(item);
      }
      layout.items = keptItems;
      if (layout.items.length === 0) layout.invalid = true;
    }

    const layoutNameAvailable = (name: string): boolean => layoutMap.has(name) && !layoutMap.get(name)?.invalid || existingLayouts.some((l) => l.name === name);
    const findExistingLayout = (name: string) =>
      existingLayouts.find((l) => l.name === name && sameScope(l)) ??
      existingLayouts.find((l) => l.name === name && l.scopeType === 'global') ??
      existingLayouts.find((l) => l.name === name);

    // 校验课表引用
    for (const plan of planMap.values()) {
      if (!layoutNameAvailable(plan.layoutName)) {
        plan.invalid = true;
        result.classplans.skipped += plan.rows;
        fail(SHEET_PLANS, plan.row, `课表「${plan.name}」引用的时间表「${plan.layoutName}」不存在：请先在「时间表」表中定义，或填写系统中已有的时间表名称`);
        continue;
      }
      for (const cls of plan.classes) {
        if (cls.subjectName && !subjectNameAvailable(cls.subjectName)) {
          warnings.push({ sheet: SHEET_PLANS, row: cls.row, message: `未找到科目「${cls.subjectName}」，该节将按“未指定”导入` });
          cls.subjectName = '';
        }
      }
      plan.classes.sort((a, b) => a.index - b.index);
    }

    /* 5. 统计 / 执行 */
    // 「更新」只匹配同一范围内的同名对象；跨范围同名对象仅用于解析引用（例如实例范围引用全局科目）
    const findSameScopeSubject = (name: string): SubjectDto | undefined => existingSubjects.find((s) => s.name === name && sameScope(s));
    const findSameScopeLayout = (name: string) => existingLayouts.find((l) => l.name === name && sameScope(l));
    const existingSubjectByName = new Map<string, SubjectDto>();
    for (const name of subjectSeen.keys()) {
      const found = findSameScopeSubject(name);
      if (found) existingSubjectByName.set(name, found);
    }
    const existingLayoutByName = new Map<string, ReturnType<typeof findSameScopeLayout>>();
    for (const name of layoutMap.keys()) {
      const found = findSameScopeLayout(name);
      if (found) existingLayoutByName.set(name, found);
    }
    const existingPlanByName = new Map<string, (typeof existingPlans)[number] | undefined>();
    for (const name of planMap.keys()) {
      const found = existingPlans.find((p) => p.name === name && sameScope(p));
      if (found) existingPlanByName.set(name, found);
    }

    for (const subject of subjectRows) {
      if (existingSubjectByName.has(subject.name)) result.subjects.updated += 1;
      else result.subjects.created += 1;
    }
    for (const layout of layoutMap.values()) {
      if (layout.invalid) continue;
      if (existingLayoutByName.has(layout.name)) result.timelayouts.updated += 1;
      else result.timelayouts.created += 1;
    }
    for (const plan of planMap.values()) {
      if (plan.invalid) continue;
      if (existingPlanByName.has(plan.name)) result.classplans.updated += 1;
      else result.classplans.created += 1;
    }

    if (dryRun) return result;

    /* 6. 写入：科目 → 时间表 → 课表 */
    const subjectIdByName = new Map<string, string>();
    for (const subject of subjectRows) {
      const existing = existingSubjectByName.get(subject.name);
      try {
        const saved = existing
          ? await this.profiles.updateSubject(existing.id, {
              initial: subject.initial,
              teacherName: subject.teacherName,
              isOutDoor: subject.isOutDoor,
            })
          : await this.profiles.createSubject({
              name: subject.name,
              initial: subject.initial,
              teacherName: subject.teacherName,
              isOutDoor: subject.isOutDoor,
              scopeType,
              scopeId,
            });
        subjectIdByName.set(subject.name, saved.id);
      } catch (error) {
        fail(SHEET_SUBJECTS, subject.row, `写入失败：${errorMessage(error)}`);
      }
    }

    const resolveSubjectId = (name: string): string => {
      if (!name) return '';
      const fromImport = subjectIdByName.get(name);
      if (fromImport) return fromImport;
      const existing = findExistingSubject(name);
      if (existing) {
        subjectIdByName.set(name, existing.id);
        return existing.id;
      }
      return '';
    };

    const layoutIdByName = new Map<string, string>();
    for (const layout of layoutMap.values()) {
      if (layout.invalid) continue;
      const items: TimeLayoutItemDto[] = layout.items.map((item) => ({
        startTime: item.startTime,
        endTime: item.endTime,
        timeType: item.timeType,
        isHideDefault: item.hideDefault,
        defaultClassId: resolveSubjectId(item.defaultSubjectName),
        breakName: item.itemName,
      }));
      try {
        const existing = existingLayoutByName.get(layout.name);
        const saved = existing
          ? await this.profiles.updateTimeLayout(existing.id, { items })
          : await this.profiles.createTimeLayout({ name: layout.name, scopeType, scopeId, items });
        layoutIdByName.set(layout.name, saved.id);
      } catch (error) {
        for (const item of layout.items) fail(SHEET_LAYOUTS, item.row, `写入失败：${errorMessage(error)}`);
      }
    }

    const resolveLayoutId = (name: string): string => {
      const fromImport = layoutIdByName.get(name);
      if (fromImport) return fromImport;
      const existing = findExistingLayout(name);
      if (existing) {
        layoutIdByName.set(name, existing.id);
        return existing.id;
      }
      return '';
    };

    for (const plan of planMap.values()) {
      if (plan.invalid) continue;
      const timeLayoutId = resolveLayoutId(plan.layoutName);
      const classes = plan.classes.map((cls) => ({
        subjectId: resolveSubjectId(cls.subjectName),
        isChangedClass: cls.isChangedClass,
        isEnabled: cls.isEnabled,
      }));
      try {
        const existing = existingPlanByName.get(plan.name);
        if (existing) {
          await this.profiles.updateClassPlan(existing.id, {
            timeLayoutId,
            timeRule: { weekDay: plan.weekDay, weekCountDiv: plan.weekCountDiv, weekCountDivTotal: plan.weekCountDivTotal },
            classes,
          });
        } else {
          await this.profiles.createClassPlan({
            name: plan.name,
            scopeType,
            scopeId,
            timeLayoutId,
            timeRule: { weekDay: plan.weekDay, weekCountDiv: plan.weekCountDiv, weekCountDivTotal: plan.weekCountDivTotal },
            classes,
            isEnabled: true,
          });
        }
      } catch (error) {
        for (const cls of plan.classes) fail(SHEET_PLANS, cls.row, `写入失败：${errorMessage(error)}`);
      }
    }

    this.logger.log(
      `Excel 导入完成（范围 ${scopeType}${scopeId ? `:${scopeId}` : ''}）：科目 +${result.subjects.created}/~${result.subjects.updated}，时间表 +${result.timelayouts.created}/~${result.timelayouts.updated}，课表 +${result.classplans.created}/~${result.classplans.updated}，错误 ${result.errors.length}`,
    );
    return result;
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
