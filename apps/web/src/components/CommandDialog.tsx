import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Send } from 'lucide-react';
import {
  CONFIG_TYPE_LABELS,
  DEFAULT_NOTIFICATION,
  type CommandDto,
  type CommandRequest,
  type ConsoleCommandType,
  type SendNotificationPayload,
} from '@archipelago/shared';
import { api } from '../lib/api';
import { Button, Dialog, SegmentedButton, Select, Switch, TextArea, TextField, useSnackbar } from './ui';

export interface CommandTarget {
  type: 'instance' | 'group' | 'all';
  ids?: number[];
  label?: string;
}

export function CommandDialog({
  open,
  onClose,
  target,
  onSent,
}: {
  open: boolean;
  onClose: () => void;
  target: CommandTarget;
  onSent?: (command: CommandDto) => void;
}) {
  const { show } = useSnackbar();
  const queryClient = useQueryClient();
  const [type, setType] = useState<ConsoleCommandType>('notification');
  const [notification, setNotification] = useState<SendNotificationPayload>(DEFAULT_NOTIFICATION);
  const [configType, setConfigType] = useState<number>(1);
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (open) {
      setType('notification');
      setNote('');
    }
  }, [open]);

  const submit = async () => {
    setLoading(true);
    try {
      const payload =
        type === 'notification' ? notification : type === 'getClientConfig' ? { configType } : {};
      const request: CommandRequest = { target: { type: target.type, ids: target.ids }, type, payload: payload as CommandRequest['payload'], note };
      const command = await api.commands.send(request);
      show(`命令已下发：送达 ${command.delivered}，离线 ${command.offline}`, command.delivered > 0 ? 'success' : 'info');
      void queryClient.invalidateQueries({ queryKey: ['commands'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      onSent?.(command);
      onClose();
    } catch (error) {
      show(error instanceof Error ? error.message : '下发失败', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="下发命令"
      description={target.label ?? '选择命令类型并填写内容'}
      size="lg"
      footer={
        <>
          <Button variant="text" onClick={onClose}>
            取消
          </Button>
          <Button icon={<Send className="size-4" />} loading={loading} onClick={submit}>
            立即下发
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <SegmentedButton<ConsoleCommandType>
          value={type}
          onChange={setType}
          options={[
            { value: 'notification', label: '发送通知' },
            { value: 'dataUpdated', label: '数据更新' },
            { value: 'restart', label: '重启应用' },
            { value: 'getClientConfig', label: '获取配置' },
          ]}
        />

        {type === 'notification' ? (
          <div className="space-y-4">
            <TextField
              label="标题（遮罩文本）"
              value={notification.messageMask}
              onChange={(event) => setNotification({ ...notification, messageMask: event.target.value })}
            />
            <TextArea
              label="通知内容"
              rows={3}
              value={notification.messageContent}
              onChange={(event) => setNotification({ ...notification, messageContent: event.target.value })}
              placeholder="例如：下午第一节课调整为自习，请同学们注意。"
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                label="单次显示时长（秒）"
                type="number"
                min={1}
                value={notification.durationSeconds}
                onChange={(event) => setNotification({ ...notification, durationSeconds: Number(event.target.value) })}
              />
              <TextField
                label="重复次数"
                type="number"
                min={1}
                value={notification.repeatCounts}
                onChange={(event) => setNotification({ ...notification, repeatCounts: Number(event.target.value) })}
              />
            </div>
            <div className="grid gap-3 rounded-lg bg-surface-container-high p-4 sm:grid-cols-2">
              <Switch checked={notification.isEmergency} onChange={(v) => setNotification({ ...notification, isEmergency: v })} label="紧急通知" description="抢占最高优先级" />
              <Switch checked={notification.isTopmost} onChange={(v) => setNotification({ ...notification, isTopmost: v })} label="置顶显示" />
              <Switch checked={notification.isSpeechEnabled} onChange={(v) => setNotification({ ...notification, isSpeechEnabled: v })} label="语音播报" />
              <Switch checked={notification.isSoundEnabled} onChange={(v) => setNotification({ ...notification, isSoundEnabled: v })} label="提示音" />
              <Switch checked={notification.isEffectEnabled} onChange={(v) => setNotification({ ...notification, isEffectEnabled: v })} label="通知特效" />
            </div>
          </div>
        ) : null}

        {type === 'getClientConfig' ? (
          <Select
            label="要获取的配置类型"
            value={configType}
            onChange={(event) => setConfigType(Number(event.target.value))}
            options={Object.entries(CONFIG_TYPE_LABELS)
              .filter(([key]) => Number(key) > 0)
              .map(([value, label]) => ({ value: Number(value), label }))}
            hint="客户端会通过 ConfigUpload 回传，可在「上传」页面查看。"
          />
        ) : null}

        {type === 'dataUpdated' ? (
          <p className="rounded-lg bg-secondary-container p-4 text-body-medium text-on-secondary-container">
            通知客户端立即重新拉取集控清单与数据文件。修改档案、策略或集控文件后会自动推送，一般无需手动执行。
          </p>
        ) : null}

        {type === 'restart' ? (
          <p className="rounded-lg bg-error-container p-4 text-body-medium text-on-error-container">
            客户端会立即重启 ClassIsland。正在上课的终端会短暂黑屏，请谨慎使用。
          </p>
        ) : null}

        <TextField label="备注（可选）" value={note} onChange={(event) => setNote(event.target.value)} />
      </div>
    </Dialog>
  );
}
