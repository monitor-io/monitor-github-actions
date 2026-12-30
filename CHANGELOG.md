# Changelog

## [1.1.0] - Unreleased

### Changed

- Default `key_format: slugified` now includes the repository owner and name (`gh-<owner>-<repo>-<workflow>`, e.g. `gh-acme-api-ci`) instead of only the workflow name (`gh-<workflow>`), preventing monitor collisions when multiple repositories share a workflow name. Keys longer than 100 characters are shortened with a deterministic hash suffix.
- **Upgrade note:** Because monitor keys change for existing users on the default `slugified` format, new monitors will be created when workflows run after upgrading. To keep your existing workflow-only keys, explicitly set `key_format: slugified-workflow`. Otherwise, old monitors can be deleted after upgrading if they are no longer needed.

### Added

- Added `key_format: slugified-workflow` to opt in to the previous workflow-only key format (`gh-<workflow>`).

## [1.0.0]

- Initial release of `monitor-io/monitor-github-actions`.
