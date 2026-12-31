import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { AuthSessionService } from './auth-session.service';

export const sessionInterceptor: HttpInterceptorFn = (request, next) => {
  const session = inject(AuthSessionService);
  const unsafeMethod = !['GET', 'HEAD', 'OPTIONS'].includes(request.method);
  const headers = unsafeMethod && session.csrfToken
    ? request.headers.set('X-CSRF-TOKEN', session.csrfToken)
    : request.headers;
  return next(request.clone({ headers, withCredentials: true })).pipe(
    catchError((error: unknown) => {
      if (typeof error === 'object' && error !== null && 'status' in error && error.status === 401) {
        session.csrfToken = null;
      }
      return throwError(() => error);
    }),
  );
};
