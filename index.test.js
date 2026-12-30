import { jest } from '@jest/globals';

const actualCore = await import('@actions/core');
const core = {
  ...actualCore,
  getInput: jest.fn(actualCore.getInput),
  info: jest.fn(actualCore.info),
  debug: jest.fn(actualCore.debug),
  setSecret: jest.fn(actualCore.setSecret),
};

jest.unstable_mockModule('@actions/core', () => core);

const {
  slugify,
  extractSchedules,
  getMonitorState,
  getKey,
  getGuidKey,
  getSlugifiedKey,
  resolveApiKey,
  createClient,
  run,
} = await import('./index.js');

function resetCoreMocks() {
  core.getInput.mockReset().mockImplementation(actualCore.getInput);
  core.info.mockReset().mockImplementation(actualCore.info);
  core.debug.mockReset().mockImplementation(actualCore.debug);
  core.setSecret.mockReset().mockImplementation(actualCore.setSecret);
}

describe('slugify', () => {
  it('converts spaces to hyphens', () => {
    expect(slugify('Hello World')).toBe('hello-world');
  });

  it('removes special characters', () => {
    expect(slugify('Deploy (Production)')).toBe('deploy-production');
  });

  it('collapses multiple hyphens', () => {
    expect(slugify('Test -- Build')).toBe('test-build');
  });

  it('trims leading and trailing hyphens', () => {
    expect(slugify('  --Test--  ')).toBe('test');
  });

  it('handles complex workflow names', () => {
    expect(slugify('CI/CD Pipeline - Main Branch')).toBe('cicd-pipeline-main-branch');
  });
});

describe('extractSchedules', () => {
  it('extracts single cron schedule as array', () => {
    const content = `
name: Test Workflow
on:
  schedule:
    - cron: '0 6 * * *'
  workflow_dispatch:
`;
    expect(extractSchedules(content)).toEqual(['0 6 * * *']);
  });

  it('extracts multiple cron schedules', () => {
    const content = `
on:
  schedule:
    - cron: '0 6 * * *'
    - cron: '0 18 * * *'
    - cron: '0 0 * * 0'
`;
    expect(extractSchedules(content)).toEqual(['0 6 * * *', '0 18 * * *', '0 0 * * 0']);
  });

  it('handles double-quoted cron expressions', () => {
    const content = `
on:
  schedule:
    - cron: "30 5 * * 1-5"
`;
    expect(extractSchedules(content)).toEqual(['30 5 * * 1-5']);
  });

  it('returns null when no schedule is present', () => {
    const content = `
name: Test Workflow
on:
  push:
    branches: [main]
`;
    expect(extractSchedules(content)).toBe(null);
  });

  it('returns null for empty content', () => {
    expect(extractSchedules('')).toBe(null);
  });

  it('handles step values in cron', () => {
    const content = `
on:
  schedule:
    - cron: '*/15 * * * *'
`;
    expect(extractSchedules(content)).toEqual(['*/15 * * * *']);
  });

  it('handles ranges and lists in cron', () => {
    const content = `
on:
  schedule:
    - cron: '0,30 9-17 * * 1-5'
`;
    expect(extractSchedules(content)).toEqual(['0,30 9-17 * * 1-5']);
  });
});

describe('getMonitorState', () => {
  it('returns "complete" for successful completion', () => {
    const event = {
      action: 'completed',
      workflow_run: { conclusion: 'success' }
    };
    expect(getMonitorState(event)).toBe('complete');
  });

  it('returns "fail" for failed completion', () => {
    const event = {
      action: 'completed',
      workflow_run: { conclusion: 'failure' }
    };
    expect(getMonitorState(event)).toBe('fail');
  });

  it('returns "run" for requested action', () => {
    const event = {
      action: 'requested',
      workflow_run: {}
    };
    expect(getMonitorState(event)).toBe('run');
  });

  it('returns undefined for other actions', () => {
    const event = {
      action: 'in_progress',
      workflow_run: {}
    };
    expect(getMonitorState(event)).toBeUndefined();
  });
});

describe('getGuidKey', () => {
  it('generates key from repository and workflow IDs', () => {
    const event = {
      repository: { id: 123456 },
      workflow: { id: 789012 }
    };
    expect(getGuidKey(event)).toBe('123456-789012');
  });
});

describe('getSlugifiedKey', () => {
  it('generates key with gh- prefix, owner, repo, and workflow name', () => {
    const event = {
      repository: { full_name: 'acme/api' },
      workflow: { name: 'CI/CD (Main)' }
    };
    expect(getSlugifiedKey(event)).toBe('gh-acme-api-cicd-main');
  });

  it('generates distinct keys for the same workflow name in different repositories', () => {
    const apiEvent = {
      repository: { full_name: 'acme/api' },
      workflow: { name: 'CI' }
    };
    const webEvent = {
      repository: { full_name: 'acme/web' },
      workflow: { name: 'CI' }
    };
    expect(getSlugifiedKey(apiEvent)).toBe('gh-acme-api-ci');
    expect(getSlugifiedKey(webEvent)).toBe('gh-acme-web-ci');
    expect(getSlugifiedKey(apiEvent)).not.toBe(getSlugifiedKey(webEvent));
  });

  it('shortens keys over 100 characters with a deterministic hash suffix', () => {
    const first = getSlugifiedKey({
      repository: { full_name: 'open-telemetry/opentelemetry-java-instrumentation' },
      workflow: { name: 'PR build Security Manager test app images for smoke tests' }
    });
    const second = getSlugifiedKey({
      repository: { full_name: 'open-telemetry/opentelemetry-java-instrumentation' },
      workflow: { name: 'PR build Security Manager test app images for smoke tests v2' }
    });

    expect(first.length).toBeLessThanOrEqual(100);
    expect(second.length).toBeLessThanOrEqual(100);
    expect(first).toMatch(/^gh-open-telemetry-opentelemetry-java-instrumentation-[a-z0-9-]+-[0-9a-f]{8}$/);
    expect(first).not.toContain('--');
    expect(first).toBe(getSlugifiedKey({
      repository: { full_name: 'open-telemetry/opentelemetry-java-instrumentation' },
      workflow: { name: 'PR build Security Manager test app images for smoke tests' }
    }));
    expect(first).not.toBe(second);
  });
});

describe('getKey', () => {
  afterEach(() => {
    resetCoreMocks();
  });

  it('defaults to slugified format with owner and repository', () => {
    const event = {
      workflow: { name: 'Deploy Production' },
      repository: { id: 123456, full_name: 'acme/api' }
    };
    expect(getKey(event)).toBe('gh-acme-api-deploy-production');
  });

  it('supports slugified-workflow legacy format', () => {
    core.getInput.mockImplementation((name) => (
      name === 'key_format' ? 'slugified-workflow' : ''
    ));
    const event = {
      workflow: { name: 'Deploy Production' },
      repository: { id: 123456, full_name: 'acme/api' }
    };
    expect(getKey(event)).toBe('gh-deploy-production');
  });
});

describe('resolveApiKey and createClient', () => {
  const envBackup = { ...process.env };

  afterEach(() => {
    resetCoreMocks();
    process.env = { ...envBackup };
  });

  it('prefers api_key input over cronitor_key and env vars', () => {
    process.env.MONITORIO_API_KEY = 'env-new';
    process.env.CRONITOR_API_KEY = 'env-legacy';
    core.getInput.mockImplementation((name) => {
      if (name === 'api_key') return 'input-new';
      if (name === 'cronitor_key') return 'input-legacy';
      return '';
    });
    expect(resolveApiKey()).toBe('input-new');
  });

  it('falls back through cronitor_key, MONITORIO_API_KEY, CRONITOR_API_KEY', () => {
    process.env.MONITORIO_API_KEY = 'env-new';
    process.env.CRONITOR_API_KEY = 'env-legacy';
    core.getInput.mockImplementation((name) => {
      if (name === 'cronitor_key') return 'input-legacy';
      return '';
    });
    expect(resolveApiKey()).toBe('input-legacy');

    core.getInput.mockReturnValue('');
    expect(resolveApiKey()).toBe('env-new');

    delete process.env.MONITORIO_API_KEY;
    expect(resolveApiKey()).toBe('env-legacy');
  });

  it('configures @monitorio/sdk client with ingest.monitor.io and monitor.io defaults', () => {
    core.getInput.mockReturnValue('');
    const client = createClient('test-api-key');
    expect(client._api.pingUrl('my-key')).toBe('https://ingest.monitor.io/ping/test-api-key/my-key');
    expect(client._api.monitorUrl()).toBe('https://monitor.io/api/monitors');
  });

  it('supports custom ingest_url override', () => {
    core.getInput.mockImplementation((name) => (
      name === 'ingest_url' ? 'https://eu.ingest.monitor.io' : ''
    ));
    const client = createClient('test-api-key');
    expect(client._api.pingUrl('my-key')).toBe('https://eu.ingest.monitor.io/ping/test-api-key/my-key');
  });
});

describe('run', () => {
  afterEach(() => {
    resetCoreMocks();
  });

  it('syncs workflow details and sends telemetry with group/notify aliases', async () => {
    const event = {
      action: 'completed',
      repository: { id: 100, full_name: 'monitor-io/demo' },
      workflow: { id: 200, name: 'Nightly Sync', html_url: 'https://github.com/monitor-io/demo/actions/workflows/nightly.yml' },
      workflow_run: { id: 300, conclusion: 'success', html_url: 'https://github.com/monitor-io/demo/actions/runs/300' },
    };

    core.getInput.mockImplementation((name) => {
      const inputs = {
        event: JSON.stringify(event),
        api_key: 'secret-key',
        cronitor_group: 'ci-jobs',
        cronitor_notify: 'ops-alerts',
      };
      return inputs[name] || '';
    });
    core.info.mockImplementation(() => {});
    core.debug.mockImplementation(() => {});
    core.setSecret.mockImplementation(() => {});

    const putSpy = jest.fn().mockResolvedValue({ key: 'gh-monitor-io-demo-nightly-sync' });
    const pingSpy = jest.fn().mockResolvedValue(true);
    function FakeMonitor(key) {
      this.key = key;
      this.ping = pingSpy;
    }
    FakeMonitor.put = putSpy;

    const result = await run({ Monitor: FakeMonitor });

    expect(core.setSecret).toHaveBeenCalledWith('secret-key');
    expect(putSpy).toHaveBeenCalledWith(expect.objectContaining({
      type: 'job',
      platform: 'github actions',
      name: 'Nightly Sync',
      key: 'gh-monitor-io-demo-nightly-sync',
      group: 'ci-jobs',
      notify: ['ops-alerts'],
    }));
    expect(pingSpy).toHaveBeenCalledWith({
      state: 'complete',
      series: 300,
      message: undefined,
    });
    expect(result).toBe(true);
  });
});
