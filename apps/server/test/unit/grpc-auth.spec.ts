import { describe, expect, it } from 'vitest';
import { normalizeMac, validateHandshakeMac, validateProtocolMeta } from '../../src/common/grpc-auth.util';

describe('gRPC 鉴权工具', () => {
  it('normalizeMac 归一化分隔符、大小写与非十六进制字符', () => {
    expect(normalizeMac('aa:bb:cc:dd:ee:ff')).toBe('AABBCCDDEEFF');
    expect(normalizeMac(' AA-BB-CC-DD-EE-FF ')).toBe('AABBCCDDEEFF');
    expect(normalizeMac(null)).toBe('');
    expect(normalizeMac(undefined)).toBe('');
  });

  it('validateProtocolMeta 只接受完全匹配的协议名与版本', () => {
    expect(validateProtocolMeta('Cyrene_MSP', '2.0.0.0', 'Cyrene_MSP', '2.0.0.0')).toBeNull();
    expect(validateProtocolMeta('', '2.0.0.0', 'Cyrene_MSP', '2.0.0.0')).toContain('protocol_name');
    expect(validateProtocolMeta('Other', '2.0.0.0', 'Cyrene_MSP', '2.0.0.0')).toContain('协议名不匹配');
    expect(validateProtocolMeta('Cyrene_MSP', '1.0.0.0', 'Cyrene_MSP', '2.0.0.0')).toContain('协议版本不匹配');
    expect(validateProtocolMeta('Cyrene_MSP', '', 'Cyrene_MSP', '2.0.0.0')).toContain('protocol_version');
  });

  it('validateHandshakeMac 拒绝空 MAC、未登记 MAC 与不匹配的 MAC', () => {
    expect(validateHandshakeMac('AABBCCDDEEFF', 'aa:bb:cc:dd:ee:ff')).toBeNull();
    expect(validateHandshakeMac('AABBCCDDEEFF', '')).toContain('缺少客户端 MAC');
    expect(validateHandshakeMac('AABBCCDDEEFF', 'AA:BB:CC:DD:EE:00')).toContain('验证失败');
    expect(validateHandshakeMac('', 'AABBCCDDEEFF')).toContain('尚未登记 MAC');
    expect(validateHandshakeMac('', '')).toContain('尚未登记 MAC');
  });
});
