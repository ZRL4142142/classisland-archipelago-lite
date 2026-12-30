import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { ServerEvent } from '@archipelago/shared';
import { api, getToken } from './api';

/** 订阅后端 SSE 事件并增量刷新 react-query 缓存 */
export function useServerEvents(enabled = true): void {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!enabled || !getToken()) return;
    const source = new EventSource(api.eventsUrl());

    const onMessage = (message: MessageEvent) => {
      let event: ServerEvent;
      try {
        event = JSON.parse(message.data) as ServerEvent;
      } catch {
        return;
      }
      switch (event.type) {
        case 'instance.online':
        case 'instance.offline':
        case 'instance.updated':
        case 'instance.registered':
          void queryClient.invalidateQueries({ queryKey: ['instances'] });
          void queryClient.invalidateQueries({ queryKey: ['instance', event.instance.id] });
          void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
          break;
        case 'command.sent':
          void queryClient.invalidateQueries({ queryKey: ['commands'] });
          void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
          break;
        case 'audit.received':
          void queryClient.invalidateQueries({ queryKey: ['audits'] });
          void queryClient.invalidateQueries({ queryKey: ['instance-audits'] });
          void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
          break;
        case 'upload.received':
          void queryClient.invalidateQueries({ queryKey: ['uploads'] });
          void queryClient.invalidateQueries({ queryKey: ['instance-uploads'] });
          void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
          break;
        case 'versions.bumped':
          void queryClient.invalidateQueries({ queryKey: ['instance', event.instanceId] });
          void queryClient.invalidateQueries({ queryKey: ['instances'] });
          void queryClient.invalidateQueries({ queryKey: ['mgmt-files', event.instanceId] });
          break;
        default:
          break;
      }
    };

    source.addEventListener('message', onMessage);
    return () => {
      source.removeEventListener('message', onMessage);
      source.close();
    };
  }, [enabled, queryClient]);
}
