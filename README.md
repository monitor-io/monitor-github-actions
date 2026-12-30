<p>
  <a href="https://monitor.io">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://cdn.cronitor.io/static/img/monitorio-logo-dark.svg">
      <source media="(prefers-color-scheme: light)" srcset="https://cdn.cronitor.io/static/img/monitorio-logo-light.svg">
      <img alt="Monitor.io" src="https://cdn.cronitor.io/static/img/monitorio-logo-light.svg" width="222" height="28">
    </picture>
  </a>
</p>

# Monitor.io for GitHub Actions

[Monitor.io](https://monitor.io/) is production monitoring for developers and their agents — error tracking, cron and background job monitoring, uptime checks, heartbeats, web analytics, and status pages in one tool. Use this GitHub Action to automatically monitor your GitHub Actions workflows.

When a workflow is created or runs, Monitor.io will:

- Track every run with start time, finish time, duration, and status
- Extract `schedule.cron` triggers so Monitor.io knows when scheduled runs should start
- Alert you when workflows fail, run too long, or fail to start on time

## Usage

Create a dedicated workflow triggered by [`workflow_run`](https://docs.github.com/en/actions/using-workflows/events-that-trigger-workflows#workflow_run):

1. Store your Monitor.io API key as an encrypted repository secret named `MONITORIO_API_KEY`.
2. Add `.github/workflows/monitorio.yml`:

```yaml
on:
  workflow_run:
    workflows: ["*"]
    types: [requested, completed]

jobs:
  monitor:
    runs-on: ubuntu-latest
    steps:
      - uses: monitor-io/monitor-github-actions@v1
        with:
          event: ${{ toJson(github.event) }}
          api_key: ${{ secrets.MONITORIO_API_KEY }}
          github_token: ${{ secrets.GITHUB_TOKEN }}
```

### Inputs

| Input | Required | Description |
|-------|----------|-------------|
| `event` | Yes | The latest `workflow_run` event (`${{ toJson(github.event) }}`). |
| `api_key` | No* | Monitor.io API key. Falls back to `cronitor_key`, `MONITORIO_API_KEY`, or `CRONITOR_API_KEY`. |
| `github_token` | No | GitHub token (`${{ secrets.GITHUB_TOKEN }}`) used to read workflow `schedule` definitions. |
| `group` | No | Optional Monitor.io group key. Also accepts `cronitor_group`. |
| `notify` | No | Optional notification list key for alerts. Also accepts `cronitor_notify`. |
| `key_format` | No | `slugified` (default, `gh-<owner>-<repo>-<workflow>`), `slugified-workflow` (legacy, `gh-<workflow>`), or `guid` (`<repo-id>-<workflow-id>`). |
| `ingest_url` | No | Optional telemetry ingest URL override (defaults to `https://ingest.monitor.io`). |

\* Either `api_key` (or `cronitor_key`) input or `MONITORIO_API_KEY` / `CRONITOR_API_KEY` environment variable must be provided.

### Upgrading to 1.1.0

Starting in `1.1.0`, the default `slugified` key format includes the repository owner and name (`gh-<owner>-<repo>-<workflow>`, e.g. `gh-acme-api-ci`) so workflows with the same name in different repositories report to separate monitors. Keys longer than 100 characters are shortened with a deterministic hash suffix. Existing users will see new monitors created under the updated keys, and old monitors can be deleted once no longer needed.

To keep the previous workflow-only keys (`gh-<workflow>`), set `key_format: slugified-workflow`:

```yaml
- uses: monitor-io/monitor-github-actions@v1
  with:
    event: ${{ toJson(github.event) }}
    api_key: ${{ secrets.MONITORIO_API_KEY }}
    key_format: slugified-workflow
```

### Migrating from `cronitorio/monitor-github-actions`

Update your workflow `uses:` reference to `monitor-io/monitor-github-actions@v1`. Existing `cronitor_key`, `cronitor_group`, `cronitor_notify`, and `CRONITOR_API_KEY` configuration continues to work alongside `api_key`, `group`, `notify`, and `MONITORIO_API_KEY`.

### Example with groups and alerts

```yaml
on:
  workflow_run:
    workflows: ["Nightly Backup", "Deploy"]
    types: [requested, completed]

jobs:
  monitor:
    runs-on: ubuntu-latest
    steps:
      - uses: monitor-io/monitor-github-actions@v1
        with:
          event: ${{ toJson(github.event) }}
          api_key: ${{ secrets.MONITORIO_API_KEY }}
          github_token: ${{ secrets.GITHUB_TOKEN }}
          group: production-ci
          notify: on-call-slack
```

## Development

```bash
npm ci
npm run all
```
