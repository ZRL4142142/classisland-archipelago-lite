/**
 * Excel 导入冒烟测试（服务级，不依赖数据库）：
 * 用内存版的 ProfilesService 验证模板生成、工作表解析、校验报错、预览与真实写入、二次导入的更新语义。
 *
 * 用法：cd apps/server && npx tsx tools/excel-smoke.ts
 */
import ExcelJS from 'exceljs';
import { ProfilesExcelService } from '../src/modules/profiles/profiles-excel.service';

let failures = 0;
function check(name: string, condition: boolean, detail = ''): void {
  if (condition) console.log(`  ✓ ${name}`);
  else {
    failures += 1;
    console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`);
  }
}

class FakeProfiles {
  subjects: any[] = [];
  layouts: any[] = [];
  plans: any[] = [];
  seq = 1;
  get writes(): number {
    return this.subjects.length + this.layouts.length + this.plans.length;
  }
  private nextId(prefix: string): string {
    return `${prefix}-${this.seq++}`;
  }
  async listSubjects(): Promise<any[]> {
    return this.subjects;
  }
  async createSubject(input: any): Promise<any> {
    const dto = {
      id: this.nextId('sub'),
      name: input.name,
      initial: input.initial ?? input.name.slice(0, 1),
      teacherName: input.teacherName ?? '',
      isOutDoor: Boolean(input.isOutDoor),
      scopeType: input.scopeType ?? 'global',
      scopeId: input.scopeId ?? null,
      attachedObjects: {},
      updatedAt: new Date().toISOString(),
    };
    this.subjects.push(dto);
    return dto;
  }
  async updateSubject(id: string, patch: any): Promise<any> {
    const row = this.subjects.find((item) => item.id === id);
    Object.assign(row, patch);
    return row;
  }
  async listTimeLayouts(): Promise<any[]> {
    return this.layouts;
  }
  async createTimeLayout(input: any): Promise<any> {
    const dto = {
      id: this.nextId('lay'),
      name: input.name,
      scopeType: input.scopeType ?? 'global',
      scopeId: input.scopeId ?? null,
      items: input.items ?? [],
      attachedObjects: {},
      updatedAt: new Date().toISOString(),
    };
    this.layouts.push(dto);
    return dto;
  }
  async updateTimeLayout(id: string, patch: any): Promise<any> {
    const row = this.layouts.find((item) => item.id === id);
    if (patch.items !== undefined) row.items = patch.items;
    if (patch.name !== undefined) row.name = patch.name;
    return row;
  }
  async listClassPlans(): Promise<any[]> {
    return this.plans;
  }
  private mapClasses(classes: any[] = []): any[] {
    return classes.map((cls) => ({ subjectId: cls.subjectId ?? '', isChangedClass: Boolean(cls.isChangedClass), isEnabled: cls.isEnabled !== false }));
  }
  async createClassPlan(input: any): Promise<any> {
    const dto = {
      id: this.nextId('plan'),
      name: input.name,
      scopeType: input.scopeType ?? 'global',
      scopeId: input.scopeId ?? null,
      timeLayoutId: input.timeLayoutId ?? '',
      timeRule: {
        WeekDay: input.timeRule?.weekDay ?? 0,
        WeekCountDiv: input.timeRule?.weekCountDiv ?? 0,
        WeekCountDivTotal: input.timeRule?.weekCountDivTotal ?? 0,
      },
      classes: this.mapClasses(input.classes),
      isEnabled: input.isEnabled !== false,
      attachedObjects: {},
      updatedAt: new Date().toISOString(),
    };
    this.plans.push(dto);
    return dto;
  }
  async updateClassPlan(id: string, patch: any): Promise<any> {
    const row = this.plans.find((item) => item.id === id);
    if (patch.timeLayoutId !== undefined) row.timeLayoutId = patch.timeLayoutId;
    if (patch.classes !== undefined) row.classes = this.mapClasses(patch.classes);
    if (patch.timeRule) {
      row.timeRule = {
        WeekDay: patch.timeRule.weekDay ?? row.timeRule.WeekDay,
        WeekCountDiv: patch.timeRule.weekCountDiv ?? row.timeRule.WeekCountDiv,
        WeekCountDivTotal: patch.timeRule.weekCountDivTotal ?? row.timeRule.WeekCountDivTotal,
      };
    }
    return row;
  }
}

function toBase64(buffer: ArrayBuffer | Buffer): string {
  return Buffer.from(buffer as ArrayBuffer).toString('base64');
}

async function buildTestWorkbook(): Promise<ExcelJS.Workbook> {
  const wb = new ExcelJS.Workbook();
  const subjects = wb.addWorksheet('科目');
  subjects.addRow(['科目名称', '简称', '教师', '是否室外']);
  subjects.addRow(['测试物理', '物', '赵老师', '是']);
  subjects.addRow(['测试化学', '化', '钱老师', '否']);
  subjects.addRow(['测试物理', '重', '重复行', '否']); // 重复名称 → 行级错误

  const layouts = wb.addWorksheet('时间表');
  layouts.addRow(['时间表名称', '类型', '开始时间', '结束时间', '名称', '默认科目', '隐藏默认科目']);
  layouts.addRow(['冒烟作息', '上课', '08:00', '08:45', '', '测试物理', '否']);
  layouts.addRow(['冒烟作息', '课间', '08:45', '08:55', '课间休息', '', '否']);
  layouts.addRow(['冒烟作息', '上课', '08:55', '09:40', '', '', '是']);
  layouts.addRow(['冒烟作息', '午休', '12:00', '14:00', '', '', '否']); // 非法类型 → 行级错误
  layouts.addRow(['冒烟作息', '上课', '14:00', '14:45', '', '不存在的科目', '否']); // 未知默认科目 → 行级错误

  const plans = wb.addWorksheet('课表');
  plans.addRow(['课表名称', '时间表', '生效星期', '轮换周', '总周数', '节次', '科目', '是否生效', '换课']);
  plans.addRow(['冒烟课表', '冒烟作息', '周三', '单周', 2, 1, '测试物理', '是', '否']);
  plans.addRow(['冒烟课表', '冒烟作息', '周三', '单周', 2, 2, '测试化学', '是', '是']);
  plans.addRow(['冒烟课表', '冒烟作息', '周三', '单周', 2, 2, '测试化学', '是', '否']); // 重复节次 → 行级错误
  plans.addRow(['冒烟课表', '冒烟作息', '周三', '单周', 2, 3, '未知科目XYZ', '是', '否']); // 未知科目 → 警告并按未指定导入
  plans.addRow(['坏课表', '不存在的时间表', '周一', '不轮换', 0, 1, '测试物理', '是', '否']); // 未知时间表 → 整张课表跳过
  return wb;
}

async function main(): Promise<void> {
  const fake = new FakeProfiles();
  const excel = new ProfilesExcelService(fake as any);

  console.log('1) 模板生成');
  const template = await excel.buildTemplate();
  check('模板是 xlsx（ZIP 头 PK）', template[0] === 0x50 && template[1] === 0x4b, `bytes=${template.length}`);
  const templateWb = new ExcelJS.Workbook();
  await templateWb.xlsx.load(template as unknown as ArrayBuffer);
  const sheetNames = templateWb.worksheets.map((ws) => ws.name);
  check('模板包含 科目 / 时间表 / 课表 / 填写说明', ['科目', '时间表', '课表', '填写说明'].every((name) => sheetNames.includes(name)), sheetNames.join(','));
  const templatePreview = await excel.importWorkbook({ workbook: template.toString('base64'), scopeType: 'global', dryRun: true });
  check('模板本身可被解析并预览（无错误）', templatePreview.errors.length === 0, JSON.stringify(templatePreview.errors).slice(0, 200));
  check('模板示例：科目 4 / 时间表 1 / 课表 1', templatePreview.subjects.created === 4 && templatePreview.timelayouts.created === 1 && templatePreview.classplans.created === 1, JSON.stringify(templatePreview).slice(0, 200));
  check('预览不写入数据', fake.writes === 0);

  console.log('2) 自定义工作簿：解析与校验');
  const wb = await buildTestWorkbook();
  const buffer = await wb.xlsx.writeBuffer();
  const base64 = toBase64(buffer);
  const dry = await excel.importWorkbook({ workbook: base64, scopeType: 'global', dryRun: true });
  check('dryRun 标记为 true', dry.dryRun === true);
  check('三张表均识别', dry.sheets.subjects && dry.sheets.timelayouts && dry.sheets.classplans);
  check('科目：预计新建 2（重名行跳过）', dry.subjects.created === 2 && dry.subjects.skipped === 1, JSON.stringify(dry.subjects));
  check('时间表：预计新建 1（2 行非法跳过，保留 3 个时间点）', dry.timelayouts.created === 1 && dry.timelayouts.skipped === 2, JSON.stringify(dry.timelayouts));
  check('课表：预计新建 1（重复节次跳过 1 行，坏课表整张跳过 1 行）', dry.classplans.created === 1 && dry.classplans.skipped === 2, JSON.stringify(dry.classplans));
  const errs = dry.errors.map((e) => `${e.sheet}#${e.row}:${e.message}`);
  check('报错包含重名科目', errs.some((e) => e.startsWith('科目#4:') && e.includes('重复')), errs.join(' | ').slice(0, 300));
  check('报错包含非法时间类型', errs.some((e) => e.startsWith('时间表#5:') && e.includes('类型')), errs.join(' | ').slice(0, 300));
  check('报错包含未知默认科目', errs.some((e) => e.startsWith('时间表#6:') && e.includes('不存在的科目')), errs.join(' | ').slice(0, 300));
  check('报错包含重复节次', errs.some((e) => e.startsWith('课表#4:') && e.includes('节次 2')), errs.join(' | ').slice(0, 300));
  check('报错包含未知时间表', errs.some((e) => e.startsWith('课表#6:') && e.includes('不存在的时间表')), errs.join(' | ').slice(0, 300));
  check('警告包含未知科目', dry.warnings.some((w) => w.sheet === '课表' && w.row === 5 && w.message.includes('未知科目XYZ')), JSON.stringify(dry.warnings));
  check('dryRun 后数据库仍为空', fake.writes === 0);

  console.log('3) 正式导入与引用解析');
  const first = await excel.importWorkbook({ workbook: base64, scopeType: 'global', dryRun: false });
  check('写入计数与预览一致', first.subjects.created === 2 && first.timelayouts.created === 1 && first.classplans.created === 1, JSON.stringify({ s: first.subjects, l: first.timelayouts, p: first.classplans }));
  check('实际写入 2 科目 / 1 时间表 / 1 课表', fake.subjects.length === 2 && fake.layouts.length === 1 && fake.plans.length === 1, JSON.stringify({ s: fake.subjects.length, l: fake.layouts.length, p: fake.plans.length }));
  const physics = fake.subjects.find((s) => s.name === '测试物理');
  const chemistry = fake.subjects.find((s) => s.name === '测试化学');
  const layout = fake.layouts[0];
  check('时间表保留 3 个有效时间点', layout.items.length === 3, JSON.stringify(layout.items));
  check('时间表默认科目解析为 测试物理 的 ID', layout.items[0].defaultClassId === physics.id, `got=${layout.items[0].defaultClassId}`);
  check('隐藏默认科目与类型正确解析', layout.items[2].isHideDefault === true && layout.items[1].timeType === 1 && layout.items[1].breakName === '课间休息');
  const plan = fake.plans[0];
  check('课表引用正确的时间表', plan.timeLayoutId === layout.id, `got=${plan.timeLayoutId}`);
  check('课表生效规则解析正确', plan.timeRule.WeekDay === 3 && plan.timeRule.WeekCountDiv === 1 && plan.timeRule.WeekCountDivTotal === 2, JSON.stringify(plan.timeRule));
  check('课表 3 节：物理 / 化学 / 未指定（重复节次被跳过）', plan.classes.length === 3 && plan.classes[0].subjectId === physics.id && plan.classes[1].subjectId === chemistry.id && plan.classes[2].subjectId === '', JSON.stringify(plan.classes));
  check('换课标记保留', plan.classes[1].isChangedClass === true && plan.classes[0].isChangedClass === false);

  console.log('4) 二次导入：同名对象更新而不是重复新建');
  const second = await excel.importWorkbook({ workbook: base64, scopeType: 'global', dryRun: false });
  check('第二次导入全部为更新', second.subjects.created === 0 && second.subjects.updated === 2 && second.timelayouts.updated === 1 && second.classplans.updated === 1, JSON.stringify({ s: second.subjects, l: second.timelayouts, p: second.classplans }));
  check('对象总数没有增加', fake.subjects.length === 2 && fake.layouts.length === 1 && fake.plans.length === 1);

  console.log('5) 其它范围与异常输入');
  const scoped = await excel.importWorkbook({ workbook: base64, scopeType: 'instance', scopeId: 'cuid-test-123', dryRun: true });
  check('指定实例范围：已有全局同名对象时仍按实例范围统计为新建', scoped.subjects.created === 2, JSON.stringify(scoped.subjects));
  let message = '';
  try {
    await excel.importWorkbook({ workbook: 'not-a-xlsx', scopeType: 'global', dryRun: true });
  } catch (error) {
    message = error instanceof Error ? error.message : String(error);
  }
  check('非法 base64 文件返回中文错误', message.includes('不是 .xlsx 工作簿'), message);
  message = '';
  try {
    await excel.importWorkbook({ workbook: base64, scopeType: 'group', dryRun: true });
  } catch (error) {
    message = error instanceof Error ? error.message : String(error);
  }
  check('分组范围缺少 scopeId 时报错', message.includes('必须提供 scopeId'), message);

  const badWb = new ExcelJS.Workbook();
  const badSheet = badWb.addWorksheet('科目');
  badSheet.addRow(['简称', '教师']);
  badSheet.addRow(['错', '缺列']);
  const badBase64 = toBase64(await badWb.xlsx.writeBuffer());
  message = '';
  try {
    await excel.importWorkbook({ workbook: badBase64, scopeType: 'global', dryRun: true });
  } catch (error) {
    message = error instanceof Error ? error.message : String(error);
  }
  check('缺少必填列时报错并列出列名', message.includes('缺少必填列') && message.includes('科目名称'), message);

  console.log(failures === 0 ? '\nEXCEL_SMOKE_OK' : `\nEXCEL_SMOKE_FAILED (${failures})`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error('Excel 冒烟测试异常：', error);
  process.exit(1);
});
