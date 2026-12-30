import { Injectable } from '@nestjs/common';
import { Observable, Subject } from 'rxjs';
import type { ServerEvent } from '@archipelago/shared';

@Injectable()
export class EventsService {
  private readonly subject = new Subject<ServerEvent>();

  publish(event: ServerEvent): void {
    this.subject.next(event);
  }

  stream(): Observable<ServerEvent> {
    return this.subject.asObservable();
  }
}
