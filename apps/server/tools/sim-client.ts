/**
 * ClassIsland 客户端模拟器（Cyrene MSP 2.0.0.0）
 *
 * 复刻真实客户端的完整接入流程，用于端到端验证服务端：
 *   1. ClientRegister.Register      注册实例
 *   2. GET /api/v1/client/{cuid}/manifest 拉取清单，并按清单拉取 7 个数据文件
 *   3. Handshake.BeginHandshake     用服务端 PGP 公钥加密挑战令牌
 *   4. Handshake.CompleteHandshake  接受服务端公钥，换取 SessionId
 *   5. ClientCommandDeliver.ListenCommand 建立命令流，每 10 秒 Ping，处理下发命令
 *   6. ConfigUpload.UploadConfig    响应「获取配置」命令回传配置
 *   7. Audit.LogEvent               上报审计事件
 *
 * 用法：
 *   npx tsx tools/sim-client.ts --client-id sim-101 --duration 120
 *   npx tsx tools/sim-client.ts --cuid <已有实例的 cuid> --client-id 1-101 --duration 120
 */
import * as http from 'http';
import { randomUUID } from 'crypto';
import * as grpc from '@grpc/grpc-js';
import * as openpgp from 'openpgp';
import {
  AuditEvents,
  CommandTypes,
  ConfigTypes,
  MSP_METADATA,
  PROTOCOL_NAME,
  PROTOCOL_VERSION,
  Retcode,
} from '@archipelago/shared';
import { MESSAGE, decodeMessage, encodeMessage, loadProtoPackage } from '../src/modules/grpc/proto';

/* ---------- 参数 ---------- */

function arg(name: string, fallback: string): string {
  const index = process.argv.indexOf('--' + name);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

const HTTP_BASE = arg('http', 'http://127.0.0.1:50050').replace(/\/+$/, '');
const GRPC_TARGET = arg('grpc', '127.0.0.1:50051');
const CLIENT_ID = arg('client-id', 'sim-101');
const CLIENT_MAC = arg('mac', 'AA:BB:CC:DD:EE:01');
const CUID = arg('cuid', randomUUID());
const DURATION_SECONDS = Number(arg('duration', '120'));

const log = (...args: unknown[]) => console.log(`[sim ${new Date().toISOString().slice(11, 19)}]`, ...args);

/* ---------- gRPC 客户端 ---------- */

const pkg = loadProtoPackage();
const Services = pkg?.ClassIsland?.Shared?.Protobuf?.Service;
if (!Services) throw new Error('无法从 proto 解析 ClassIsland.Shared.Protobuf.Service');

const registerClient = new Services.ClientRegister(GRPC_TARGET, grpc.credentials.createInsecure());
const handshakeClient = new Services.Handshake(GRPC_TARGET, grpc.credentials.createInsecure());
const commandClient = new Services.ClientCommandDeliver(GRPC_TARGET, grpc.credentials.createInsecure());
const configClient = new Services.ConfigUpload(GRPC_TARGET, grpc.credentials.createInsecure());
const auditClient = new Services.Audit(GRPC_TARGET, grpc.credentials.createInsecure());

function metadata(extra: Record<string, string> = {}): grpc.Metadata {
  const meta = new grpc.Metadata();
  meta.set(MSP_METADATA.cuid, CUID);
  meta.set(MSP_METADATA.protocolName, PROTOCOL_NAME);
  meta.set(MSP_METADATA.protocolVersion, PROTOCOL_VERSION);
  for (const [key, value] of Object.entries(extra)) meta.set(key, value);
  return meta;
}

function unary<T = any>(call: (request: unknown, meta: grpc.Metadata, cb: (err: Error | null, rsp: T) => void) => void, meta: grpc.Metadata, request: unknown): Promise<T> {
  return new Promise((resolve, reject) => {
    call.call(client => client, request, meta, (err: Error | null, rsp: T) => (err ? reject(err) : resolve(rsp)));
  });
}

function callUnary<T = any>(client: any, method: string, request: unknown, meta: grpc.Metadata): Promise<T> {
  return new Promise((resolve, reject) => {
    client[method](request, meta, (err: Error | null, rsp: T) => (err ? reject(err) : resolve(rsp)));
  });
}

function httpJson(path: string): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    http
      .get(HTTP_BASE + path, response => {
        let body = '';
        response.setEncoding('utf8');
        response.on('data', chunk => (body += chunk));
        response.on('end', () => resolve({ status: response.statusCode ?? 0, body }));
      })
      .on('error', reject);
  });
}

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/* ---------- 主流程 ---------- */

async function main(): Promise<void> {
  log(`开始模拟：cuid=${CUID} clientId=${CLIENT_ID} http=${HTTP_BASE} grpc=${GRPC_TARGET}`);

  /* 1. 注册 */
  const registerRsp = await callUnary<any>(registerClient, 'Register', { ClientUid: CUID, ClientId: CLIENT_ID, ClientMac: CLIENT_MAC }, metadata());
  log('Register →', `Retcode=${registerRsp.Retcode}(${retcodeName(registerRsp.Retcode)}) Message="${registerRsp.Message || ''}"`);

  /* 2. 拉取清单与数据文件 */
  const manifestResp = await httpJson(`/api/v1/client/${CUID}/manifest`);
  if (manifestResp.status !== 200) {
    log('拉取清单失败：', manifestResp.status, manifestResp.body.slice(0, 200));
    return;
  }
  const manifest = JSON.parse(manifestResp.body);
  log(`清单：Organization=${manifest.OrganizationName} CoreVersion=${manifest.CoreVersion} ServerKind=${manifest.ServerKind}`);
  const sourceFields: Array<[string, string]> = [
    ['ClassPlanSource', 'classplans'],
    ['TimeLayoutSource', 'timelayouts'],
    ['SubjectsSource', 'subjects'],
    ['PolicySource', 'policy'],
    ['CredentialSource', 'credentials'],
    ['DefaultSettingsSource', 'default-settings'],
    ['ComponentsSource', 'components'],
  ];
  for (const [field, path] of sourceFields) {
    const source = manifest[field];
    if (!source?.Value) {
      log(`  ${field}: 未启用`);
      continue;
    }
    const url = source.Value.replace('{host}', HTTP_BASE).replace('{cuid}', CUID);
    const file = await httpJson(new URL(url).pathname);
    log(`  ${field}: Version=${source.Version} → HTTP ${file.status}，${file.body.length} 字节`);
  }

  /* 3. 第一次握手：用服务端公钥加密挑战令牌 */
  const serverPublicKey = registerRsp.ServerPublicKey ? String(registerRsp.ServerPublicKey) : '';
  const challengeToken = randomUUID();
  let encrypted = '';
  if (serverPublicKey) {
    const publicKey = await openpgp.readKey({ armoredKey: serverPublicKey });
    const message = await openpgp.createMessage({ text: challengeToken });
    encrypted = String(await openpgp.encrypt({ message, encryptionKeys: publicKey, format: 'armored' }));
  } else {
    log('Register 未返回公钥，跳过真实加密（仅测试服务端拒绝路径）');
  }
  const beginRsp = await callUnary<any>(
    handshakeClient,
    'BeginHandshake',
    { ClientUid: CUID, ClientMac: CLIENT_MAC, ChallengeTokenEncrypted: encrypted, RequestedServerKeyId: 0 },
    metadata(),
  );
  log('BeginHandshake →', `Retcode=${beginRsp.Retcode}(${retcodeName(beginRsp.Retcode)}) Message="${beginRsp.Message || ''}"`);
  if (beginRsp.Retcode !== Retcode.Success) return;
  const tokenMatches = String(beginRsp.ChallengeTokenDecrypted) === challengeToken;
  const keyMatches = String(beginRsp.ServerPublicKey) === serverPublicKey;
  log(`  挑战令牌一致：${tokenMatches}，服务端公钥一致：${keyMatches}`);

  /* 4. 完成握手，换取会话 */
  const completeRsp = await callUnary<any>(handshakeClient, 'CompleteHandshake', { Accepted: tokenMatches && keyMatches }, metadata());
  if (completeRsp.Retcode !== Retcode.Success) {
    log('CompleteHandshake 失败：', completeRsp.Retcode, completeRsp.Message);
    return;
  }
  const sessionId = String(completeRsp.SessionId ?? '');
  log(`CompleteHandshake → SessionId=${sessionId.slice(0, 10)}…`);

  /* 5. 建立命令流 */
  const stream = commandClient.listenCommand(metadata({ [MSP_METADATA.session]: sessionId }));
  let pingTimer: NodeJS.Timeout | null = null;

  stream.on('data', async (rsp: any) => {
    const type = Number(rsp.Type ?? 0);
    const payload = rsp.Payload ? Buffer.from(rsp.Payload) : Buffer.alloc(0);
    log(`收到命令 Type=${type}(${commandName(type)}) RetCode=${rsp.RetCode} 载荷 ${payload.length} 字节`);

    if (rsp.RetCode !== Retcode.Success) return;
    if (type === CommandTypes.Ping) {
      stream.write({ Type: CommandTypes.Pong, Payload: encodeMessage(MESSAGE.HeartBeat, { isOnline: true }) });
      return;
    }
    if (type === CommandTypes.SendNotification) {
      try {
        const decoded = decodeMessage(MESSAGE.SendNotification, payload);
        log('  通知内容：', JSON.stringify(decoded));
      } catch (error) {
        log('  通知解码失败：', String(error));
      }
      return;
    }
    if (type === CommandTypes.GetClientConfig) {
      const decoded = decodeMessage(MESSAGE.GetClientConfig, payload);
      log('  请求配置：', JSON.stringify(decoded));
      const upload = await callUnary<any>(
        configClient,
        'UploadConfig',
        {
          RequestGuidId: String(decoded.RequestGuid ?? ''),
          Payload: JSON.stringify({
            Simulated: true,
            ConfigType: decoded.ConfigType,
            ThemeColor: '#3D5AFE',
            MainWindowFontSize: 24,
            CollectedAt: new Date().toISOString(),
          }),
        },
        metadata({ [MSP_METADATA.session]: sessionId }),
      );
      log('ConfigUpload →', `Retcode=${upload.Retcode}(${retcodeName(upload.Retcode)})`);
      return;
    }
    if (type === CommandTypes.DataUpdated) {
      const refreshed = await httpJson(`/api/v1/client/${CUID}/manifest`);
      log(`  收到数据更新，重新拉取清单 → HTTP ${refreshed.status}`);
      return;
    }
    if (type === CommandTypes.RestartApp) {
      log('  收到重启应用命令（模拟器不真正重启）');
    }
  });
  stream.on('error', (error: Error) => log('命令流出错：', error.message));
  stream.on('end', () => log('命令流被服务端结束'));

  // 客户端每 10 秒发送一次 Ping
  pingTimer = setInterval(() => {
    try {
      stream.write({ Type: CommandTypes.Ping, Payload: Buffer.alloc(0) });
    } catch (error) {
      log('发送 Ping 失败：', String(error));
    }
  }, 10_000);

  /* 6. 上报审计事件 */
  const audit1 = await callUnary<any>(
    auditClient,
    'LogEvent',
    { Event: AuditEvents.AppSettingsUpdated, Payload: encodeMessage('ClassIsland.Shared.Protobuf.AuditEvent.AppSettingsUpdated', { PropertyName: 'ThemeColor' }), TimestampUtc: Math.floor(Date.now() / 1000) },
    metadata({ [MSP_METADATA.session]: sessionId }),
  );
  log('Audit(AppSettingsUpdated) →', `Retcode=${audit1.Retcode}`);
  const audit2 = await callUnary<any>(
    auditClient,
    'LogEvent',
    {
      Event: AuditEvents.ClassChangeCompleted,
      Payload: encodeMessage('ClassIsland.Shared.Protobuf.AuditEvent.ClassChangeCompleted', {
        ClassPlanId: 'sim-classplan',
        ChangeMode: 1,
        SourceClassIndex: 2,
        SourceClassSubjectId: 'sim-subject-a',
        TargetClassIndex: 5,
        TargetClassSubjectId: 'sim-subject-b',
        WriteToSourceClassPlan: false,
      }),
      TimestampUtc: Math.floor(Date.now() / 1000),
    },
    metadata({ [MSP_METADATA.session]: sessionId }),
  );
  log('Audit(ClassChangeCompleted) →', `Retcode=${audit2.Retcode}`);

  log(`客户端已在线，保持命令流 ${DURATION_SECONDS} 秒…`);

  await sleep(DURATION_SECONDS * 1000).catch(() => undefined);
  if (pingTimer) clearInterval(pingTimer);
  stream.end();
  stream.cancel();
  log('模拟结束');
  await sleep(300);
  process.exit(0);
}

function retcodeName(code: number): string {
  return Object.entries(Retcode).find(([, value]) => value === code)?.[0] ?? String(code);
}

function commandName(type: number): string {
  return Object.entries(CommandTypes).find(([, value]) => value === type)?.[0] ?? String(type);
}

main().catch(error => {
  console.error('[sim] 运行失败：', error);
  process.exit(1);
});
