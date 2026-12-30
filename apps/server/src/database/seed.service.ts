import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { randomUUID } from 'crypto';
import { DEFAULT_POLICY, type ScopeType } from '@archipelago/shared';
import { InstanceEntity, InstanceGroupEntity } from './entities';
import { UsersService } from '../modules/users/users.service';
import { ProfilesService } from '../modules/profiles/profiles.service';
import { DistributionService } from '../modules/distribution/distribution.service';
import { AppConfigService } from '../config/app-config.service';
import { VersionsService } from '../modules/versions/versions.service';

@Injectable()
export class SeedService implements OnModuleInit {
  private readonly logger = new Logger(SeedService.name);

  constructor(
    @InjectRepository(InstanceEntity) private readonly instances: Repository<InstanceEntity>,
    @InjectRepository(InstanceGroupEntity) private readonly groups: Repository<InstanceGroupEntity>,
    private readonly users: UsersService,
    private readonly profiles: ProfilesService,
    private readonly distribution: DistributionService,
    private readonly versions: VersionsService,
    private readonly config: AppConfigService,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.ensureAdmin();
    if (this.config.seedDemo) await this.seedDemo();
  }

  private async ensureAdmin(): Promise<void> {
    const count = await this.users.count();
    if (count > 0) return;
    const admin = await this.users.create({
      username: this.config.adminUsername,
      displayName: '系统管理员',
      password: this.config.adminPassword,
      role: 'admin',
    });
    this.logger.log(`已创建初始管理员账号：${admin.username}`);
  }

  private async seedDemo(): Promise<void> {
    const existing = await this.instances.count();
    if (existing > 0) {
      this.logger.log('已存在实例数据，跳过演示数据初始化');
      return;
    }
    this.logger.log('正在写入演示数据（SEED_DEMO=true）…');

    await this.users.create({ username: 'teacher', displayName: '演示教师', password: 'teacher12345', role: 'teacher' }).catch(() => undefined);
    await this.users.create({ username: 'viewer', displayName: '演示访客', password: 'viewer12345', role: 'viewer' }).catch(() => undefined);

    const groupDefs = [
      { name: '高一（1）班', description: '教学楼一层', color: '#3D5AFE', sortOrder: 1 },
      { name: '高一（2）班', description: '教学楼二层', color: '#00897B', sortOrder: 2 },
      { name: '教师办公室', description: '行政楼', color: '#F4511E', sortOrder: 3 },
    ];
    const groups = await this.groups.save(groupDefs.map((g) => this.groups.create(g)));

    const subjectDefs = [
      { name: '语文', initial: '语', teacherName: '王老师' },
      { name: '数学', initial: '数', teacherName: '李老师' },
      { name: '英语', initial: '英', teacherName: '张老师' },
      { name: '物理', initial: '物', teacherName: '赵老师' },
      { name: '化学', initial: '化', teacherName: '钱老师' },
      { name: '生物', initial: '生', teacherName: '孙老师' },
      { name: '政治', initial: '政', teacherName: '周老师' },
      { name: '历史', initial: '史', teacherName: '吴老师' },
      { name: '体育', initial: '体', teacherName: '郑老师', isOutDoor: true },
      { name: '美术', initial: '美', teacherName: '冯老师' },
    ];
    const subjects: Array<{ id: string; name: string }> = [];
    for (const def of subjectDefs) {
      subjects.push(await this.profiles.createSubject({ ...def, scopeType: 'global' }));
    }
    const subjectId = (name: string) => subjects.find((s) => s.name === name)?.id ?? '';

    const layout = await this.profiles.createTimeLayout({
      name: '标准作息',
      scopeType: 'global',
      items: [
        { startTime: '08:00:00', endTime: '08:45:00', timeType: 0, isHideDefault: false, defaultClassId: '', breakName: '' },
        { startTime: '08:45:00', endTime: '08:55:00', timeType: 1, isHideDefault: false, defaultClassId: '', breakName: '课间休息' },
        { startTime: '08:55:00', endTime: '09:40:00', timeType: 0, isHideDefault: false, defaultClassId: '', breakName: '' },
        { startTime: '09:40:00', endTime: '10:10:00', timeType: 1, isHideDefault: false, defaultClassId: '', breakName: '大课间' },
        { startTime: '10:10:00', endTime: '10:55:00', timeType: 0, isHideDefault: false, defaultClassId: '', breakName: '' },
        { startTime: '10:55:00', endTime: '11:05:00', timeType: 1, isHideDefault: false, defaultClassId: '', breakName: '课间休息' },
        { startTime: '11:05:00', endTime: '11:50:00', timeType: 0, isHideDefault: false, defaultClassId: '', breakName: '' },
        { startTime: '11:50:00', endTime: '14:00:00', timeType: 2, isHideDefault: false, defaultClassId: '', breakName: '' },
        { startTime: '14:00:00', endTime: '14:45:00', timeType: 0, isHideDefault: false, defaultClassId: '', breakName: '' },
        { startTime: '14:45:00', endTime: '14:55:00', timeType: 1, isHideDefault: false, defaultClassId: '', breakName: '课间休息' },
        { startTime: '14:55:00', endTime: '15:40:00', timeType: 0, isHideDefault: false, defaultClassId: '', breakName: '' },
      ],
    });

    const monday = ['语文', '数学', '英语', '物理', '化学', '生物'];
    const tuesday = ['数学', '语文', '物理', '英语', '政治', '历史'];
    await this.profiles.createClassPlan({
      name: '周一课表',
      scopeType: 'global',
      timeLayoutId: layout.id,
      timeRule: { weekDay: 1, weekCountDiv: 0, weekCountDivTotal: 2 },
      classes: monday.map((name) => ({ subjectId: subjectId(name), isChangedClass: false, isEnabled: true })),
    });
    await this.profiles.createClassPlan({
      name: '周二课表',
      scopeType: 'global',
      timeLayoutId: layout.id,
      timeRule: { weekDay: 2, weekCountDiv: 0, weekCountDivTotal: 2 },
      classes: tuesday.map((name) => ({ subjectId: subjectId(name), isChangedClass: false, isEnabled: true })),
    });

    await this.distribution.create('policy', {
      name: '默认限制策略',
      description: '禁止学生修改课表与设置',
      scopeType: 'global',
      data: { ...DEFAULT_POLICY, DisableProfileEditing: true, DisableSettingsEditing: true, AllowExitManagement: false },
    });
    await this.distribution.create('credentials', {
      name: '默认凭据',
      description: '退出集控需要管理员口令',
      scopeType: 'global',
      data: {
        UserCredential: '',
        AdminCredential: '',
        EditAuthorizeSettingsAuthorizeLevel: 2,
        ExitManagementAuthorizeLevel: 2,
        EditProfileAuthorizeLevel: 2,
        EditSettingsAuthorizeLevel: 2,
        ExitApplicationAuthorizeLevel: 2,
        ChangeLessonsAuthorizeLevel: 1,
        EditPolicyAuthorizeLevel: 2,
      },
    });
    await this.distribution.create('defaultSettings', {
      name: '默认应用设置',
      description: '统一的主题与提醒设置',
      scopeType: 'global',
      data: {
        MainWindowFontSize: 24,
        IsClassOnNotificationEnabled: true,
        IsClassOffNotificationEnabled: true,
        ThemeColor: '#3D5AFE',
      },
    });
    await this.distribution.create('components', {
      name: '默认组件配置',
      scopeType: 'global',
      data: { Components: [] },
    });

    const instanceDefs = [
      { name: '1-101 教室屏', clientId: '1-101', group: 0, mac: 'A4B1C2D3E4F5' },
      { name: '1-102 教室屏', clientId: '1-102', group: 0, mac: 'A4B1C2D3E4F6' },
      { name: '2-201 教室屏', clientId: '2-201', group: 1, mac: 'A4B1C2D3E4F7' },
      { name: '2-202 教室屏', clientId: '2-202', group: 1, mac: 'A4B1C2D3E4F8' },
      { name: '办公室大屏', clientId: 'office-1', group: 2, mac: 'A4B1C2D3E4F9' },
      { name: '备用终端', clientId: 'spare', group: null, mac: 'A4B1C2D3E4FA' },
    ];
    const createdInstances: InstanceEntity[] = [];
    for (const def of instanceDefs) {
      createdInstances.push(
        await this.instances.save(
          this.instances.create({
            cuid: randomUUID(),
            clientId: def.clientId,
            name: def.name,
            mac: def.mac,
            note: '',
            groupId: def.group ? groups[def.group].id : null,
            lastSeenAt: new Date(Date.now() - Math.floor(Math.random() * 3600_000)),
            remoteAddress: '192.168.1.' + (20 + Math.floor(Math.random() * 200)),
          }),
        ),
      );
    }
    await this.versions.ensureInitialized(createdInstances.map((item) => item.id));

    this.logger.log('演示数据写入完成');
  }
}
