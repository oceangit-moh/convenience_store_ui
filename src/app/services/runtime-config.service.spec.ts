import { afterEach, describe, expect, it, vi } from 'vitest';
import { RuntimeConfigService } from './runtime-config.service';

describe('RuntimeConfigService', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('loads and normalizes the configured API origin', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ apiBaseUrl: 'https://store-api.example.com/' }),
    });
    vi.stubGlobal('fetch', fetchMock);
    const service = new RuntimeConfigService();

    await service.load();

    expect(fetchMock).toHaveBeenCalledWith('/app-config.json', { cache: 'no-store' });
    expect(service.apiBaseUrl).toBe('https://store-api.example.com');
  });
});
