import type { HttpClient } from '../infrastructure/httpClient';

/** The one base of every REST resource: it holds the shared HTTP client the resource calls through. */
export abstract class ApiResource {
  protected readonly http: HttpClient;

  constructor(http: HttpClient) {
    this.http = http;
  }
}
