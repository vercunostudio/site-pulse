import 'server-only';

import type { AuditStoreConfig } from './store';

export type AuditEnvironment = Readonly<Record<string, string | undefined>>;

export class AuditConfigurationError extends Error {
  constructor() {
    super('Audit configuration is unavailable.');
  }
}

function deployment(env: AuditEnvironment) {
  if (env.VERCEL !== '1') return 'local';
  if (env.VERCEL_ENV === 'preview' || env.VERCEL_ENV === 'production') return env.VERCEL_ENV;
  return 'local';
}

function configured(value: string | undefined): string {
  const clean = value?.trim();
  if (!clean) throw new AuditConfigurationError();
  return clean;
}

function credential(value: string | undefined): string {
  const clean = configured(value);
  if (!/^[\x21-\x7e]+$/.test(clean)) throw new AuditConfigurationError();
  return clean;
}

export function readAuditStoreConfig(env: AuditEnvironment): AuditStoreConfig {
  const url = configured(env.UPSTASH_REDIS_REST_URL);
  const endpoint = URL.parse(url);
  if (endpoint?.protocol !== 'https:' || ![endpoint.origin, endpoint.origin + '/'].includes(url)) {
    throw new AuditConfigurationError();
  }

  return {
    namespace: 'sitepulse-' + deployment(env),
    restUrl: endpoint.origin,
    restToken: credential(env.UPSTASH_REDIS_REST_TOKEN),
    hmacSecret: configured(env.AUDIT_HMAC_SECRET),
  };
}

export function readPostAuditConfig(env: AuditEnvironment) {
  const enabled = env.AUDITS_ENABLED;
  if (!enabled || enabled === 'false') return null;
  if (enabled !== 'true') throw new AuditConfigurationError();

  const hosted = deployment(env) !== 'local';
  const origin = configured(env.APP_ORIGIN);
  const url = URL.parse(origin);
  if (!url || url.origin !== origin
    || (url.protocol !== 'https:' && (hosted || url.protocol !== 'http:'))) {
    throw new AuditConfigurationError();
  }
  credential(env.PSI_API_KEY);

  return { origin, store: readAuditStoreConfig(env), trustVercelIp: hosted };
}

export function readConsultationUrl(env: AuditEnvironment): string | undefined {
  const url = env.CONSULTATION_URL ? URL.parse(env.CONSULTATION_URL) : null;
  if (url?.protocol === 'https:' && !url.username && !url.password) return url.href;
}
