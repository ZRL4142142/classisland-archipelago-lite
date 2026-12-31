import { describe, expect, it } from 'vitest';
import { normalizeLogLevel, parseLogSnapshot, summarizeLogEntries } from '@archipelago/shared';

describe('运行日志快照解析', () => {
  it('解析 JSON 数组（ClassIsland LogEntry 常见字段）', () => {
    const payload = JSON.stringify([
      { Time: '2026-12-31T08:00:00', Level: 'Info', Message: '应用启动' },
      { Time: '2026-12-31T08:01:00', Level: 'Error', Source: 'ClassChange', Message: '课表加载失败' },
    ]);
    const entries = parseLogSnapshot(payload);
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({ index: 1, time: '2026-12-31T08:00:00', level: 'info', message: '应用启动' });
    expect(entries[1]).toMatchObject({ index: 2, level: 'error', source: 'ClassChange', message: '课表加载失败' });
  });

  it('解析 { Logs: [...] } 包装对象与数字时间戳', () => {
    const payload = {
      Logs: [
        { timestamp: 1700000000, level: 'WARN', message: '离线缓存生效' },
        { time: 1700000000000, level: 'DBUG', msg: '收到 Ping' },
      ],
    };
    const entries = parseLogSnapshot(payload);
    expect(entries).toHaveLength(2);
    expect(entries[0].level).toBe('warn');
    expect(entries[0].time).toBe('2023-11-14T22:13:20.000Z');
    expect(entries[1]).toMatchObject({ level: 'debug', message: '收到 Ping' });
  });

  it('解析多行文本日志（[时间] [级别] 消息 / 时间 级别 消息）', () => {
    const text = [
      '[2026-12-31 08:00:00] [Info] 集控已连接',
      '2026-12-31 08:00:05 ERROR 配置同步失败',
      'INFO 主界面已加载',
      '',
    ].join('\n');
    const entries = parseLogSnapshot(text);
    expect(entries).toHaveLength(3);
    expect(entries[0]).toMatchObject({ time: '2026-12-31 08:00:00', level: 'info', message: '集控已连接' });
    expect(entries[1]).toMatchObject({ level: 'error', message: '配置同步失败' });
    expect(entries[2]).toMatchObject({ level: 'info', message: '主界面已加载' });
    expect(summarizeLogEntries(entries)).toEqual({ total: 3, byLevel: { info: 2, error: 1 } });
  });

  it('解析 JSON 行（NDJSON）与兜底原文', () => {
    const ndjson = [
      '{"Time":"2026-12-31T08:00:00","Level":"Info","Message":"第一条"}',
      '{"Time":"2026-12-31T08:00:01","Level":"Error","Message":"第二条"}',
    ].join('\n');
    expect(parseLogSnapshot(ndjson).map(e => e.message)).toEqual(['第一条', '第二条']);
    expect(parseLogSnapshot('')).toEqual([]);
    expect(parseLogSnapshot('随便一段无法识别的文本')).toEqual([
      { index: 1, time: null, level: null, source: null, message: '随便一段无法识别的文本', raw: '随便一段无法识别的文本' },
    ]);
  });

  it('级别归一化', () => {
    expect(normalizeLogLevel('Information')).toBe('info');
    expect(normalizeLogLevel('WARNING')).toBe('warn');
    expect(normalizeLogLevel('Critical')).toBe('fatal');
    expect(normalizeLogLevel('')).toBeNull();
    expect(normalizeLogLevel(null)).toBeNull();
  });
});
