import { randomBytes } from 'node:crypto';
import type { RedisCommand, RedisExecutor } from '../../src/lib/server/store/client';
import { ADMISSION_SCRIPT, COMMIT_SCRIPT, IP_LIMIT_SCRIPT, RELEASE_SCRIPT, SHARE_SCRIPT } from '../../src/lib/server/store/scripts';

type TargetEnvironment = {
  REDIS_LIVE_URL?: string;
  REDIS_LIVE_DISPOSABLE_RUN_ID?: string;
  NODE_ENV?: string;
  VERCEL_ENV?: string;
};

export function readDisposableRedisTarget(env: TargetEnvironment) {
  // Require literal loopback, an explicit non-default port, DB 0 and an
  // ephemeral password. Reject alternate URL spellings before any I/O.
  const target = /^redis:\/\/:([A-Za-z0-9_-]{22,128})@(127\.0\.0\.1|\[::1\]):([1-9]\d{0,4})\/0$/.exec(env.REDIS_LIVE_URL ?? '');
  const runId = env.REDIS_LIVE_DISPOSABLE_RUN_ID;
  if (!target || target[0] !== env.REDIS_LIVE_URL || !runId || !/^[a-f0-9]{40}$/.test(runId) || runId.length !== 40
    || env.NODE_ENV === 'production' || env.VERCEL_ENV === 'production') {
    throw new Error('Authorize a disposable loopback Redis 7 instance with REDIS_LIVE_URL and REDIS_LIVE_DISPOSABLE_RUN_ID.');
  }
  const [, password, hostname, portText] = target;
  const port = Number(portText);
  if (port < 1024 || port > 65535 || port === 6379) throw new Error('Use a dedicated non-default loopback port.');
  return { host: hostname === '[::1]' ? '::1' : hostname, port, password, runId };
}

export async function verifyDisposableRedis(run: RedisExecutor, target: ReturnType<typeof readDisposableRedisTarget>) {
  if (await run(['AUTH', target.password]) !== 'OK') throw new Error('Disposable Redis authentication failed.');
  const info = await run(['INFO', 'server']);
  if (typeof info !== 'string') throw new Error('Could not verify the disposable Redis instance.');
  const fields = new Map(info.split(/\r?\n/).map((line) => line.split(':', 2) as [string, string]));
  if (fields.get('run_id') !== target.runId || fields.get('redis_mode') !== 'standalone'
    || !/^7\./.test(fields.get('redis_version') ?? '')) {
    throw new Error('Connected Redis does not match the authorized disposable Redis 7 instance.');
  }
}

const SCRIPT_KEYS = new Map<string, number>([
  [ADMISSION_SCRIPT, 5],
  [COMMIT_SCRIPT, 2],
  [IP_LIMIT_SCRIPT, 1],
  [RELEASE_SCRIPT, 1],
  [SHARE_SCRIPT, 2],
]);

export function createRedisHarnessScope(run: RedisExecutor) {
  const namespace = `sitepulse-wp08-${randomBytes(16).toString('hex')}`;
  // Check each prospective write key once, before allowing any mutation of it.
  // A shared promise allows real concurrent EVAL calls on the same fresh keys.
  const checked = new Map<string, Promise<void>>();
  const owned = new Set<string>();

  const keysIn = (values: readonly unknown[]) => values.map((key) => {
    if (typeof key !== 'string' || !key.startsWith(namespace + ':')) {
      throw new Error('Redis harness command references a key outside this run.');
    }
    return key;
  });

  async function claim(key: string) {
    if (!checked.has(key)) {
      checked.set(key, (async () => {
        if (await run(['EXISTS', key]) !== 0) throw new Error('Redis harness key already exists.');
        owned.add(key);
      })());
    }
    return checked.get(key);
  }

  return {
    namespace,
    key: (...parts: string[]) => [namespace, ...parts].join(':'),
    async execute(command: RedisCommand): Promise<unknown> {
      switch (command[0]) {
        case 'GET':
        case 'TTL':
          keysIn([command[1]]);
          return run(command);
        case 'DEL': {
          const keys = keysIn(command.slice(1)).filter((key) => owned.has(key));
          return keys.length ? run(['DEL', ...keys]) : 0;
        }
        case 'SET':
        case 'INCR':
        case 'EXPIRE':
          await Promise.all(keysIn([command[1]]).map(claim));
          return run(command);
        case 'EVAL': {
          const count = typeof command[1] === 'string' ? SCRIPT_KEYS.get(command[1]) : undefined;
          if (!count || Number(command[2]) !== count || command.length < 3 + count) {
            throw new Error('Only the documented Redis harness scripts are allowed.');
          }
          await Promise.all(keysIn(command.slice(3, 3 + count)).map(claim));
          return run(command);
        }
        default:
          throw new Error('Redis command is outside the harness allowlist.');
      }
    },
    async cleanup() {
      if (owned.size) await run(['DEL', ...owned]);
    },
  };
}
