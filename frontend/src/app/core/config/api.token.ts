import { InjectionToken } from '@angular/core';

/**
 * Resolves the backend API v1 base URL across local development, Render deployments,
 * custom runtime overrides (`window.__API_BASE__`), and same-origin proxy setups.
 */
export function resolveApiBaseUrl(): string {
  if (typeof window !== 'undefined') {
    let customApi = (window as unknown as { __API_BASE__?: string }).__API_BASE__;
    if (customApi) {
      // Fix Render internal private hostname (eco-urba-api without .onrender.com suffix)
      if (customApi.includes('://eco-urba-api/') || customApi.endsWith('://eco-urba-api')) {
        customApi = customApi.replace('://eco-urba-api', '://eco-urba-api.onrender.com');
      }
      if (customApi.trim()) {
        return customApi;
      }
    }

    const host = window.location.hostname;
    if (host === 'localhost' || host === '127.0.0.1') {
      return 'http://localhost:8000/api/v1';
    }
    if (host.includes('onrender.com')) {
      return 'https://eco-urba-api.onrender.com/api/v1';
    }
  }

  return '/api/v1';
}

export const API_BASE_URL = new InjectionToken<string>('API_BASE_URL', {
  providedIn: 'root',
  factory: resolveApiBaseUrl,
});
