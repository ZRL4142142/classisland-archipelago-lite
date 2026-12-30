import { Controller, Sse } from '@nestjs/common';
import { interval, map, merge, Observable } from 'rxjs';
import { EventsService } from '../../common/events/events.service';

@Controller('events')
export class EventsController {
  constructor(private readonly events: EventsService) {}

  @Sse()
  stream(): Observable<{ data: unknown }> {
    const heartbeat = interval(25_000).pipe(map(() => ({ data: { type: 'heartbeat', at: new Date().toISOString() } })));
    const stream = this.events.stream().pipe(map((event) => ({ data: event })));
    return merge(stream, heartbeat);
  }
}
