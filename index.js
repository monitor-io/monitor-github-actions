import crypto from 'crypto';
import fs from 'fs';
import { fileURLToPath } from 'url';
import * as core from '@actions/core';
import * as github from '@actions/github';
import monitorioSdk from '@monitorio/sdk';

const MAX_KEY_LENGTH = 100;
const KEY_HASH_LENGTH = 8;

function resolveApiKey() {
  return (
    core.getInput('api_key') ||
    core.getInput('cronitor_key') ||
    process.env.MONITORIO_API_KEY ||
    process.env.CRONITOR_API_KEY ||
    ''
  ).trim();
}

function resolveIngestUrl() {
  return (
    core.getInput('ingest_url') ||
    process.env.MONITORIO_INGEST_URL ||
    process.env.CRONITOR_INGEST_URL ||
    ''
  ).trim();
}

function createClient(apiKey) {
  const options = { apiVersion: '2025-11-28' };
  const ingestUrl = resolveIngestUrl();
  if (ingestUrl) {
    options.ingestUrl = ingestUrl;
  }
  return monitorioSdk(apiKey, options);
}

/**
 * Slugify a string to create a URL-safe key
 */
function slugify(text) {
  return text
    .toString()
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')        // Replace spaces with -
    .replace(/[^\w-]+/g, '')     // Remove all non-word chars except -
    .replace(/--+/g, '-')        // Replace multiple - with single -
    .replace(/^-+/, '')          // Trim - from start
    .replace(/-+$/, '');         // Trim - from end
}

/**
 * Extract all cron schedules from workflow content
 */
function extractSchedules(workflowContent) {
  const lines = workflowContent.split('\n');
  const schedules = [];
  let inSchedule = false;

  for (const line of lines) {
    const trimmed = line.trim();

    if (trimmed === 'schedule:') {
      inSchedule = true;
      continue;
    }

    if (inSchedule) {
      const cronMatch = trimmed.match(/^-?\s*cron:\s*['"]?([^'"]+)['"]?$/);
      if (cronMatch) {
        schedules.push(cronMatch[1].trim());
        continue;
      }
      if (trimmed.match(/^[a-z_]+:/) && !trimmed.startsWith('-')) {
        break;
      }
    }
  }

  return schedules.length > 0 ? schedules : null;
}

/**
 * Fetch workflow file content to get schedule
 */
async function getWorkflowSchedule(event) {
  const token = core.getInput('github_token');
  if (!token) {
    core.debug('No github_token provided, skipping schedule fetch');
    return null;
  }

  try {
    const octokit = github.getOctokit(token);
    const [owner, repo] = event.repository.full_name.split('/');

    const { data: workflow } = await octokit.rest.actions.getWorkflow({
      owner,
      repo,
      workflow_id: event.workflow.id
    });

    const { data: fileContent } = await octokit.rest.repos.getContent({
      owner,
      repo,
      path: workflow.path
    });

    if (fileContent.content) {
      const content = Buffer.from(fileContent.content, 'base64').toString('utf8');
      return extractSchedules(content);
    }
  } catch (error) {
    core.debug(`Failed to fetch workflow schedule: ${error.message}`);
  }

  return null;
}

async function run(clientOverride) {
  try {
    core.info('** Monitor.io for GitHub Actions **');
    core.debug(core.getInput('event'));

    const apiKey = resolveApiKey();
    if (!apiKey && !clientOverride) {
      core.setFailed('A Monitor.io API key is required. Pass api_key or set MONITORIO_API_KEY.');
      return null;
    }

    if (apiKey) {
      core.setSecret(apiKey);
    }
    const githubToken = core.getInput('github_token');
    if (githubToken) {
      core.setSecret(githubToken);
    }

    if (!core.getInput('event')) {
      core.setFailed('Invalid event input: workflow_run JSON expected');
      return null;
    }

    const event = JSON.parse(core.getInput('event'));
    if (!event?.workflow) {
      core.setFailed('Invalid event input: workflow_run JSON expected');
      return null;
    }

    const client = clientOverride || createClient(apiKey);
    const monitor = await putMonitorDetails(event, client);
    core.debug(String(monitor));

    return sendTelemetry(event, client);
  } catch (error) {
    core.setFailed(error.message);
  }
}

async function putMonitorDetails(event, client) {
  core.info('Syncing workflow details to Monitor.io');
  const group = core.getInput('group') || core.getInput('cronitor_group');
  const notify = core.getInput('notify') || core.getInput('cronitor_notify');

  const payload = {
    type: 'job',
    platform: 'github actions',
    name: event.workflow.name,
    key: getKey(event),
    defaultNote: 'View this workflow on GitHub:\n' +
      event.workflow.html_url,
  };

  const schedules = await getWorkflowSchedule(event);
  if (schedules) {
    core.info(`Found workflow schedules: ${schedules.join(', ')}`);
    payload['schedules'] = schedules;
  }

  if (group) {
    payload['group'] = group;
  }
  if (notify) {
    payload['notify'] = [notify];
  }

  return client.Monitor.put(payload);
}

async function sendTelemetry(event, client) {
  core.info('Sending telemetry to Monitor.io');
  const monitor = new client.Monitor(getKey(event));
  const monitorState = getMonitorState(event);

  if (!monitorState) {
    core.info('No telemetry to send for this event');
    return;
  }

  return monitor.ping({
    state: monitorState,
    series: event.workflow_run.id,
    message: getMessage({ event, monitorState })
  });
}

function getMonitorState(event) {
  if (event.action === 'completed' && event.workflow_run.conclusion === 'success') {
    return 'complete';
  }

  if (event.action === 'completed' && event.workflow_run.conclusion === 'failure') {
    return 'fail';
  }

  if (event.action === 'requested') {
    return 'run';
  }
}

function getMessage({ event, monitorState }) {
  if (monitorState === 'run') {
    return event.workflow_run.html_url;
  }
}

function getGuidKey(event) {
  return `${event.repository.id}-${event.workflow.id}`;
}

function getSlugifiedKey(event) {
  const [owner, repo] = event.repository.full_name.split('/');
  const key = `gh-${slugify(owner)}-${slugify(repo)}-${slugify(event.workflow.name)}`;
  if (key.length <= MAX_KEY_LENGTH) {
    return key;
  }

  const hash = crypto.createHash('sha256').update(key).digest('hex').slice(0, KEY_HASH_LENGTH);
  const prefix = key.slice(0, MAX_KEY_LENGTH - KEY_HASH_LENGTH - 1).replace(/-+$/, '');
  return `${prefix}-${hash}`;
}

function getSlugifiedWorkflowKey(event) {
  return `gh-${slugify(event.workflow.name)}`;
}

function getKey(event) {
  const keyFormat = core.getInput('key_format') || 'slugified';
  if (keyFormat === 'guid') {
    return getGuidKey(event);
  }
  if (keyFormat === 'slugified-workflow') {
    return getSlugifiedWorkflowKey(event);
  }
  return getSlugifiedKey(event);
}

function isMainModule() {
  if (!process.argv[1] || !fs.existsSync(process.argv[1])) {
    return false;
  }
  return fs.realpathSync(fileURLToPath(import.meta.url)) === fs.realpathSync(process.argv[1]);
}

if (isMainModule()) {
  run();
}

export {
  slugify,
  extractSchedules,
  getMonitorState,
  getKey,
  getGuidKey,
  getSlugifiedKey,
  getSlugifiedWorkflowKey,
  resolveApiKey,
  resolveIngestUrl,
  createClient,
  putMonitorDetails,
  sendTelemetry,
  run,
};
