import * as fs from 'fs';
import * as path from 'path';
import * as grpc from '@grpc/grpc-js';
import * as protoLoader from '@grpc/proto-loader';

function resolveProtoRoot(): string {
  const candidates = [
    path.resolve(__dirname, '../../proto'),
    path.resolve(__dirname, '../../../src/proto'),
    path.resolve(process.cwd(), 'apps/server/src/proto'),
    path.resolve(process.cwd(), 'src/proto'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(path.join(candidate, 'Protobuf'))) return candidate;
  }
  throw new Error('找不到 proto 目录（Protobuf/**），请确认构建产物包含 proto 资源');
}

export const PROTO_ROOT = resolveProtoRoot();

const SERVICE_FILES = [
  'Protobuf/Service/Handshake.proto',
  'Protobuf/Service/ClientRegister.proto',
  'Protobuf/Service/ClientCommandDeliver.proto',
  'Protobuf/Service/ConfigUpload.proto',
  'Protobuf/Service/Audit.proto',
];

function messageFiles(): string[] {
  const auditEventDir = path.join(PROTO_ROOT, 'Protobuf/AuditEvent');
  const auditEvents = fs
    .readdirSync(auditEventDir)
    .filter((f) => f.endsWith('.proto'))
    .map((f) => `Protobuf/AuditEvent/${f}`);
  return [
    'Protobuf/Command/SendNotification.proto',
    'Protobuf/Command/GetClientConfig.proto',
    'Protobuf/Command/HeartBeat.proto',
    ...auditEvents,
  ];
}

const LOADER_OPTIONS: protoLoader.Options = {
  keepCase: true,
  longs: String,
  enums: Number,
  defaults: true,
  oneofs: true,
  includeDirs: [PROTO_ROOT],
};

let cachedPackage: any = null;
let cachedDefinition: protoLoader.PackageDefinition | null = null;

/** 原始 PackageDefinition：消息条目带有 serialize / deserialize，用于手工编解码命令载荷 */
export function loadRawDefinition(): protoLoader.PackageDefinition {
  if (!cachedDefinition) {
    cachedDefinition = protoLoader.loadSync([...SERVICE_FILES, ...messageFiles()], LOADER_OPTIONS);
  }
  return cachedDefinition;
}

export function loadProtoPackage(): any {
  if (cachedPackage) return cachedPackage;
  cachedPackage = grpc.loadPackageDefinition(loadRawDefinition());
  return cachedPackage;
}

/** 形如 `ClientRegister` */
export function serviceDefinition(name: string): grpc.ServiceDefinition {
  const pkg = loadProtoPackage();
  const service = pkg?.ClassIsland?.Shared?.Protobuf?.Service?.[name]?.service;
  if (!service) throw new Error(`未找到 gRPC 服务定义：${name}`);
  return service as grpc.ServiceDefinition;
}

interface MessageCodec {
  serialize: (value: Record<string, unknown>) => Buffer;
  deserialize: (buffer: Buffer) => Record<string, unknown>;
}

function messageDefinition(fullName: string): MessageCodec {
  // proto-loader 0.8 的消息条目形如 { format: 'Protocol Buffer 3 DescriptorProto', type: <描述符>, serialize, deserialize }
  const def = loadRawDefinition()[fullName] as unknown as Partial<MessageCodec> | undefined;
  if (typeof def?.serialize !== 'function' || typeof def?.deserialize !== 'function') {
    throw new Error(`未找到 protobuf 消息类型：${fullName}`);
  }
  return def as MessageCodec;
}

/** 按 proto 字段名（保持 proto 中的大小写，如 MessageMask / isOnline）编码为 protobuf 字节 */
export function encodeMessage(fullName: string, value: Record<string, unknown>): Buffer {
  return Buffer.from(messageDefinition(fullName).serialize(value));
}

export function decodeMessage(fullName: string, buffer: Buffer): Record<string, unknown> {
  return messageDefinition(fullName).deserialize(buffer) as Record<string, unknown>;
}

export const MESSAGE = {
  SendNotification: 'ClassIsland.Shared.Protobuf.Command.SendNotification',
  GetClientConfig: 'ClassIsland.Shared.Protobuf.Command.GetClientConfig',
  HeartBeat: 'ClassIsland.Shared.Protobuf.Command.HeartBeat',
} as const;

export const AUDIT_EVENT_MESSAGES: Record<number, string> = {
  1: 'ClassIsland.Shared.Protobuf.AuditEvent.AuthorizeEvent',
  2: 'ClassIsland.Shared.Protobuf.AuditEvent.AuthorizeEvent',
  4: 'ClassIsland.Shared.Protobuf.AuditEvent.AppSettingsUpdated',
  5: 'ClassIsland.Shared.Protobuf.AuditEvent.ClassChangeCompleted',
  6: 'ClassIsland.Shared.Protobuf.AuditEvent.ProfileItemUpdated',
  7: 'ClassIsland.Shared.Protobuf.AuditEvent.ProfileItemUpdated',
  8: 'ClassIsland.Shared.Protobuf.AuditEvent.ProfileItemUpdated',
  9: 'ClassIsland.Shared.Protobuf.AuditEvent.AppCrashed',
  12: 'ClassIsland.Shared.Protobuf.AuditEvent.PluginInstalled',
  13: 'ClassIsland.Shared.Protobuf.AuditEvent.PluginUninstalled',
};
