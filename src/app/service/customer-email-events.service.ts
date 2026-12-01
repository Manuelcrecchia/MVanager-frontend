import { Injectable } from '@angular/core';
import { HttpEvent, HttpHandler, HttpInterceptor, HttpRequest, HttpResponse } from '@angular/common/http';
import { Observable, Subject, tap } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class CustomerEmailEventsService {
  readonly changed = new Subject<void>();
}

@Injectable()
export class CustomerEmailRefreshInterceptor implements HttpInterceptor {
  constructor(private events: CustomerEmailEventsService) {}
  intercept(request: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
    return next.handle(request).pipe(tap(event => {
      if (event instanceof HttpResponse && !['GET', 'HEAD', 'OPTIONS'].includes(request.method)) this.events.changed.next();
    }));
  }
}
