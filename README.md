# Monitor.io for GitHub Actions

Automatically monitor your GitHub Actions workflows using [Monitor.io](https://monitor.io).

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
| `key_format` | No | `slugified` (default, `gh-<workflow-name>`) or `guid` (`<repo-id>-<workflow-id>`). |
| `ingest_url` | No | Optional telemetry ingest URL override (defaults to `https://ingest.monitor.io`). |

\* Either `api_key` (or `cronitor_key`) input or `MONITORIO_API_KEY` / `CRONITOR_API_KEY` environment variable must be provided.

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
