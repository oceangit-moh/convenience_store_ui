import { Injectable } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class RuntimeConfigService {
  private configuredApiBaseUrl = '';

  get apiBaseUrl(): string {
    return this.configuredApiBaseUrl;
  }

  async load(): Promise<void> {
    const response = await fetch('/app-config.json', { cache: 'no-store' });
    if (!response.ok) {
      throw new Error(`Could not load frontend configuration (${response.status}).`);
    }

    const config: unknown = await response.json();
    if (typeof config !== 'object' || config === null || !('apiBaseUrl' in config)) {
      throw new Error('Frontend configuration must include an apiBaseUrl string.');
    }

    const apiBaseUrl = Reflect.get(config, 'apiBaseUrl');
    if (typeof apiBaseUrl !== 'string') {
      throw new Error('Frontend configuration must include an apiBaseUrl string.');
    }

    const normalizedApiBaseUrl = apiBaseUrl.trim().replace(/\/+$/, '');
    if (normalizedApiBaseUrl) {
      let parsedUrl: URL;
      try {
        parsedUrl = new URL(normalizedApiBaseUrl);
      } catch {
        throw new Error('Frontend apiBaseUrl must be an absolute HTTP or HTTPS URL.');
      }

      if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
        throw new Error('Frontend apiBaseUrl must be an absolute HTTP or HTTPS URL.');
      }
    }

    this.configuredApiBaseUrl = normalizedApiBaseUrl;
  }
}
