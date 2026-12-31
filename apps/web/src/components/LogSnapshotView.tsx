import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ScrollText, Search } from 'lucide-react';
import { api } from '../lib/api';
import { formatDateTime } from '../lib/format';
import { Badge, CodeBlock, EmptyState, LoadingBlock, Select } from './ui';

const LEVEL_TONE: Record<string, 'neutral' | 'primary' | 'tertiary' | 'error' | 'success'> = {
  trace: 'neutral',
  debug: 'neutral',
  info: 'primary',
  warn: 'tertiary',
  error: 'error',
  fatal: 'error',
};

export function LogSnapshotView({ uploadId }: { uploadId: number }) {
  const snapshot = useQuery({ queryKey: ['upload-logs', uploadId], queryFn: () => api.uploads.logs(uploadId) });
  const [level, setLevel] = useState('');
  const [keyword, setKeyword] = useState('');

  const entries = snapshot.data?.entries ?? [];
  const levels = useMemo(() => Array.from(new Set(entries.map((entry) => entry.level).filter((value): value is string => Boolean(value)))), [entries]);
  const filtered = useMemo(() => {
    const word = keyword.trim().toLowerCase();
    return entries.filter((entry) => {
      if (level && entry.level !== level) return false;
      if (!word) return true;
      return entry.message.toLowerCase().includes(word) || entry.raw.toLowerCase().includes(word) || (entry.source ?? '').toLowerCase().includes(word);
    });
  }, [entries, level, keyword]);

  if (snapshot.isLoading) return <LoadingBlock label="正在解析运行日志快照…" />;
  if (snapshot.error) return <CodeBlock content={snapshot.error instanceof Error ? snapshot.error.message : '读取日志失败'} maxHeight="30vh" />;
  if (!snapshot.data) return null;

  const data = snapshot.data;
  if (data.entries.length === 0) {
    return (
      <div className="space-y-3">
        <EmptyState icon={<ScrollText className="size-8" />} title="日志快照为空" description={`上传于 ${formatDateTime(data.createdAt)}；客户端回传的日志内容无法解析为条目，可切换到「原始载荷」查看。`} />
        <CodeBlock content={JSON.stringify(data.entries, null, 2)} maxHeight="40vh" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="primary">共 {data.summary.total} 条</Badge>
        {Object.entries(data.summary.byLevel).map(([name, count]) => (
          <Badge key={name} tone={LEVEL_TONE[name] ?? 'neutral'}>
            {name} · {count}
          </Badge>
        ))}
        <span className="text-label-small text-on-surface-variant">解析自 {formatDateTime(data.createdAt)} 的日志上传</span>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="w-44">
          <Select
            label="日志级别"
            value={level}
            onChange={(event) => setLevel(event.target.value)}
            options={[{ value: '', label: '全部级别' }, ...levels.map((value) => ({ value, label: value }))]}
          />
        </div>
        <div className="min-w-64 flex-1">
          <label className="block">
            <span className="mb-1 block text-label-medium text-on-surface-variant">搜索关键字</span>
            <div className="flex items-center gap-2 rounded-lg bg-surface-container-high px-3 py-2">
              <Search className="size-4 text-on-surface-variant" />
              <input
                value={keyword}
                onChange={(event) => setKeyword(event.target.value)}
                placeholder="按消息 / 来源过滤，例如 课表、PGP、Ping"
                className="w-full bg-transparent text-body-medium text-on-surface outline-none placeholder:text-on-surface-variant/70"
              />
            </div>
          </label>
        </div>
        <span className="pb-2 text-label-small text-on-surface-variant">
          匹配 {filtered.length} / {data.summary.total} 条
        </span>
      </div>

      <div className="max-h-[56vh] overflow-auto rounded-lg border border-outline-variant/60 bg-surface-container-low">
        {filtered.length === 0 ? (
          <div className="p-6 text-center text-body-medium text-on-surface-variant">没有匹配的日志条目</div>
        ) : (
          <ul className="divide-y divide-outline-variant/40">
            {filtered.map((entry) => (
              <li key={entry.index} className="grid gap-1 px-3 py-2 font-mono text-label-small md:grid-cols-[3.5rem_11rem_4.5rem_1fr] md:items-start">
                <span className="text-on-surface-variant">#{entry.index}</span>
                <span className="break-all text-on-surface-variant">{entry.time ?? '—'}</span>
                <span>
                  {entry.level ? <Badge tone={LEVEL_TONE[entry.level] ?? 'neutral'}>{entry.level}</Badge> : <span className="text-on-surface-variant">—</span>}
                </span>
                <span className="break-words whitespace-pre-wrap text-on-surface">
                  {entry.source ? <span className="mr-2 text-primary">[{entry.source}]</span> : null}
                  {entry.message}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
