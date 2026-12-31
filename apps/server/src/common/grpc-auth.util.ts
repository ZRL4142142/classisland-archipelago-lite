/**
 * gRPC 鉴权与 metadata 校验的纯函数工具（供 grpc-handlers 使用，便于单元测试）。
 */

/** 归一化 MAC：去掉分隔符并转大写（同时接受 AA:BB:CC:DD:EE:FF 与 AABBCCDDEEFF） */
export function normalizeMac(value: unknown): string {
  return String(value ?? '').replace(/[^0-9a-fA-F]/g, '').toUpperCase();
}

/** 校验协议 metadata（protocol_name / protocol_version）；通过返回 null，否则返回中文错误 */
export function validateProtocolMeta(
  actualName: string,
  actualVersion: string,
  expectedName: string,
  expectedVersion: string,
): string | null {
  if (!actualName) return '缺少协议元数据 protocol_name';
  if (actualName !== expectedName) return `协议名不匹配：期望 ${expectedName}，实际 ${actualName}`;
  if (!actualVersion) return '缺少协议元数据 protocol_version';
  if (actualVersion !== expectedVersion) return `协议版本不匹配：期望 ${expectedVersion}，实际 ${actualVersion}`;
  return null;
}

/**
 * 握手时的 MAC 校验：不再允许「空 MAC 跳过校验」。
 *  - 实例未登记 MAC → 拒绝并提示先 Register / 重新登记；
 *  - 客户端未携带 MAC → 拒绝；
 *  - 两边归一化后必须完全一致。
 */
export function validateHandshakeMac(registeredMac: unknown, presentedMac: unknown): string | null {
  const registered = normalizeMac(registeredMac);
  const presented = normalizeMac(presentedMac);
  if (!registered) return '实例尚未登记 MAC 地址，请先调用 Register 或由管理员重新登记后再握手';
  if (!presented) return '缺少客户端 MAC 地址（ClientMac），握手被拒绝';
  if (registered !== presented) return '客户端 MAC 地址验证失败';
  return null;
}
