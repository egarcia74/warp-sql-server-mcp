# 🤖 Dependabot Auto-Triage System

> **Audience**: Maintainers handling the automated dependency PR flow

## Overview

This repository implements a comprehensive **Dependabot Auto-Triage System** that intelligently manages dependency updates, security alerts, and vulnerability responses with minimal manual intervention.

## 🔒 Security-First Approach

### Intelligent Risk Classification

Dependencies are automatically classified into security risk categories:

#### 🔒 **Security-Critical** (Manual Review Required)

- **Database Libraries**: `mssql`, `tedious`
- **Authentication**: `@azure/*` (the `@azure/identity` and `@azure/msal-*` packages `tedious` pulls in
  for Azure AD authentication)
- **Impact**: Core functionality, potential breaking changes
- **Applies at every bump level**: these are held back from auto-merge for patch and minor
  updates too, not just majors. `dependabot-auto-merge.yml` evaluates this class **before**
  the patch/minor rule, so a `mssql` patch is labelled `manual-review-required` rather than
  queued for auto-merge.
- **SLA**: Review within 24-48 hours

#### 🔧 **Development Dependencies** (Auto-Merge Eligible)

- **Code Quality**: `eslint*`, `prettier*`, `*lint*`
- **Testing**: `vitest*`, `@vitest/*`, testing tools
- **Development Tools**: `husky`, `lint-staged`
- **Impact**: Development experience only
- **SLA**: Auto-merge after tests pass

#### 📚 **Documentation/Utility** (Auto-Merge Eligible)

- **Documentation**: `markdownlint*`, documentation tools
- **Utilities**: `winston*`, `js-yaml`, `chalk`, `yargs`
- **Impact**: Non-critical functionality
- **SLA**: Auto-merge after tests pass

> **⚠️ "Auto-merge eligible" applies per dependency, not per group.** Dependabot opens a
> single-dependency PR with a parseable title
> (`bump eslint from 10.9.1 to 10.10.0 in the dev-dependencies group across 1 directory`),
> and those auto-merge as described. When it batches several updates into one PR the title
> becomes `bump the dev-dependencies group with N updates` - no package, no version pair -
> and the workflow cannot tell a patch from a major, so it holds the PR for review no
> matter how low-risk the group is. Expect grouped `dev-dependencies`,
> `testing-dependencies`, `docs-dependencies` and `utility-dependencies` PRs to wait on
> you. Classifying them from `dependabot/fetch-metadata` instead of the title is what
> would restore auto-merge for these.

## 🚀 Auto-Merge Workflow

### Trigger Conditions

Auto-merge is enabled when **ALL** conditions are met:

1. ✅ **PR Author**: Created by `dependabot[bot]` - the PR's _author_, not whoever
   triggered the event. A maintainer correcting the title of a queued Dependabot PR must
   still reclassify it, and gating on `github.actor` would have skipped exactly that case
2. ✅ **Dependency Type**: Not a core database/auth dependency and not a security-critical
   GitHub Action (`github/codeql-action`, `step-security/*`)
3. ✅ **Update Type**: Patch or minor versions only
4. ✅ **No Breaking Changes**: No major version bumps
5. ✅ **Named in the title**: The title carries a `from X to Y` pair the classifier can
   parse. This is a hard requirement, not a heuristic - a title with no parseable version
   pair is held, whatever else it says. The version must start with a **digit**: a
   `v`-prefixed title such as `bump foo from v1.2.3 to v1.2.4` does not parse and is
   therefore held. That is deliberate and predates the shared classifier - both workflows
   already required a bare digit - and none of the 400 Dependabot PRs this repository has
   opened has ever used a `v` prefix. A grouped multi-dependency update -
   `bump the <group> group with N updates` - names no package and no versions, so it is
   held regardless of which group it belongs to, `dev-dependencies` and the docs/build
   groups included

Tests are **not** one of these conditions. Auto-merge is enabled purely from the
classifier's verdict; GitHub then holds the merge until every required check is green (see
"Failed checks" below).

### Security keywords in a title carry no weight

A PR whose title contains `security`, `vulnerability` or `cve` is classified **exactly like
any other PR**: by its version pair. A security patch auto-merges because it is a patch, not
because of the word.

This used to work the other way. A keyword branch marked such a title auto-merge eligible
_even when no version pair could be parsed from it_, and the group names `security-actions`
and `security-critical` contain the literal substring `security` - so
`bump the security-actions group with 4 updates` matched it and auto-merged the CodeQL and
step-security actions the first manual-review rule claims to hold. PRs #1071 and #1136 both
merged that way. A grouped-title rule was added ahead of the branch to stop that specific
shape, and the branch itself has now been removed along with its two siblings (an allowlist
of build/utility actions, and a bare `\bpatch\b`/`\bminor\b` match).

The rule that replaced all three is blunter and easier to reason about: **a title we cannot
parse a version pair from is held, never merged.** Measured against all 400 Dependabot PRs
this repository has ever opened, no title reached those branches with a parseable version,
so nothing that merges today stopped merging.

### Manual Review Triggers

Auto-merge is **disabled** for, in the order the workflow evaluates them:

- 🔒 **Security-critical GitHub Actions** (`github/codeql-action`, `step-security/*`)
- 🔒 **Core database libraries** (`mssql`, `tedious`) - at any bump level
- 🔑 **Authentication libraries** (`@azure/*`, transitive via `tedious`) - at any bump level
- 📦 **Grouped updates** whose title names no dependency or version pair
- 🚨 **Major version updates** on any dependency

Each of these sets `auto_merge=false`, labels the PR `manual-review-required`, posts the
manual-review comment, and runs `gh pr merge --disable-auto` to **revoke** any auto-merge
already queued - declining to grant it is not enough, because `--auto` is sticky and a PR
queued by an earlier run or by the re-triage workflow would otherwise merge on the next
green check. The order matters: the core-dependency rule is checked before the patch/minor
rule, so a patch bump of one of those packages is held.

### A manual `--disable-auto` is not sticky

This job re-derives the verdict and re-grants auto-merge **every time it runs**. So turning
auto-merge off by hand on a PR the classifier considers eligible holds only until the next
qualifying event - and Dependabot rebases produce `synchronize` events routinely.

`edited` runs are now gated on the title having actually changed
(`github.event.changes.title`), because `edited` also fires for body and base-branch edits
and it would otherwise re-grant auto-merge on an unrelated body edit. That closes the
instance that is easiest to trip over, but not the class: a `synchronize` will still
re-grant it.

If you need a hold that survives, do not rely on the merge box. Either close the PR, or add
a rule here that refuses to enable auto-merge when a human-applied label is present - the
latter does not exist today and is the right fix if this ever bites.

### What the classifier trusts

Classification is derived **entirely from the PR title**, so it trusts whoever can set that
title: Dependabot, and anyone with write access to the repository. Since `edited` now
re-runs the classification, a retitle can move a PR between held and eligible.

That is not an escalation as this repository is configured - `main` has no push
restrictions and the only collaborator is the owner, who can merge directly regardless - but
it is worth stating, because it stops being true the moment write access is wider than
merge rights. The fix in that case is not a title guard: it is to classify from
`dependabot/fetch-metadata`, which reads the update's real metadata rather than its prose,
and which is also what would restore auto-merge for grouped updates.

The title is passed to the classifier through the step's `env:` block and quoted at the
call site, never interpolated into the shell with `${{ }}`, so a title cannot inject a
command whoever wrote it.

### The verdict comes from the live title, not the event payload

Each workflow run carries an **immutable snapshot** of the PR title as it was when its event
fired, and GitHub documents that the order of runs within a concurrency group is **not
guaranteed**. So a stale `synchronize` run can be admitted after a newer `edited` run and,
on its own, would apply an obsolete verdict - re-enabling auto-merge on an update that
should be held.

The classifier therefore reads the title with `gh pr view --json title` immediately before
deciding, and logs a notice when that differs from the event payload. Whichever run goes
last, it classifies what the PR actually says now.

Concurrency is still configured, but only to cut redundant runs - correctness no longer
depends on which run finishes last:

- runs are grouped per PR with `cancel-in-progress: true`;
- runs the job will skip (a body- or base-only `edited`) are keyed into a **separate**
  group, because GitHub allows only one pending run per group, so a skip-run joining the
  queue would evict a title reclassification that was waiting its turn.

Expect to see superseded runs marked **cancelled** on busy PRs. That is the mechanism
working, not a failure.

### Failed checks are not a manual-review trigger

A failing required check does **not** put a PR in the class above. The `Enable auto-merge`
step is gated only on the classifier's verdict and runs `gh pr merge --auto` regardless of
current check state, so on an otherwise eligible PR auto-merge stays **enabled** and the
merge sits queued: GitHub holds it while a required check is red and completes it as soon as
a later run goes green. No `manual-review-required` label and no comment are produced. Treat
a red check as blocking the queued merge, not as disabling auto-merge - a rerun merges the
PR without anyone revisiting it.

> **There is one copy of these rules.** `scripts/ci/classify-dependabot-pr.mjs` is a pure
> function of the PR title, and both workflows call it:
>
> - the `analyze` step in `.github/workflows/dependabot-auto-merge.yml`, triggered by
>   `pull_request` types `opened`, `synchronize`, `reopened` and `edited` - `edited` is
>   there because Dependabot rewrites a title when it regroups or rebases an update, and
>   without it the classification from the original title would stand
> - the per-PR loop in `.github/workflows/dependabot-retriage.yml` (manual
>   `workflow_dispatch`, used to re-classify a backlog)
>
> `notify-manual-review` reads `auto_merge` and `reason` from the classifier through
> `needs`, so it cannot drift either.
>
> **This is what the duplication cost.** The rules lived in two hand-maintained copies of
> the same shell, and three separate defects came out of that: the re-triage copy lacked
> the core-dependency and grouped-title rules and queued `gh pr merge --auto` on exactly
> the packages the other one holds, while stripping the `manual-review-required` label;
> the two parsers disagreed on a leading `v`, so `bump foo from v1.2.3 to v1.2.4` was held
> by one and merged as a patch by the other; and the event workflow carried three
> eligibility fallbacks the other had no equivalent for. In every case the copy missing a
> rule was the one that granted auto-merge.
>
> The shared classifier is unit-tested in `test/unit/classify-dependabot-pr.test.js`,
> which shell embedded in YAML never was. A change to the rules is now one edit with tests
> in front of it.

## 📊 Security Alert Triage

### Daily Monitoring

The security triage workflow checks **open Dependabot alerts** on `main` at 06:00 UTC,
on pushes that change the dependency manifests or Dependabot configuration, and on
manual dispatch. This is an inventory read, separate from npm audit and code scanning.

### Automatic Issue Creation

Only a complete, nonempty inventory permits the separate issue writer to run. It keeps
one generic reminder open, without package names, severity, advisory text or alert IDs.
Maintainers review the details privately in the repository Security view. Close the
reminder once triage is complete. A later positive scan can open a new reminder.
A failed issue lookup stops creation to avoid duplicate reminders.

### Severity-Based SLA

| Severity    | Response Time | Action Required        |
| ----------- | ------------- | ---------------------- |
| 🚨 Critical | 24 hours      | Immediate patch/hotfix |
| ⚠️ High     | 48 hours      | Urgent update          |
| 📊 Medium   | 1 week        | Standard cycle         |
| ℹ️ Low      | Regular cycle | Next release           |

## 🔧 Configuration Files

### Core Configuration

- **`.github/dependabot.yml`**: Enhanced Dependabot configuration
- **`scripts/ci/classify-dependabot-pr.mjs`**: the classifier - the single source of truth
  for which updates may merge unattended
- **`.github/workflows/dependabot-auto-merge.yml`**: acts on the classifier's verdict per PR
- **`.github/workflows/dependabot-retriage.yml`**: acts on it in bulk, on manual dispatch
- **`.github/workflows/security-triage.yml`**: Security alert monitoring

### Supporting Files

- **`.github/SECURITY.md`**: Security policy and reporting procedures
- **`.github/PULL_REQUEST_TEMPLATE/dependabot.md`**: PR review template
- **`test/unit/classify-dependabot-pr.test.js`**: the classifier's tests
- **`scripts/ci/security-triage.mjs`**: alert validation, aggregate metrics and reminder logic

## 📈 Monitoring and Metrics

### Security Metrics Tracking

Each scan uploads `security-metrics.json` in the `security-metrics` artifact for 30 days.
Read `last_updated` alongside the result. A previous successful scan cannot establish the
current state.

| Status        | Open alerts | Meaning                                                   |
| ------------- | ----------- | --------------------------------------------------------- |
| `secure`      | `0`         | Complete response with no open Dependabot alerts          |
| `monitoring`  | Positive    | Complete response with open Dependabot alerts             |
| `unavailable` | `null`      | Unknown count. The workflow fails after uploading metrics |

Treat a missing report as unknown. Never infer overall repository security from an empty
Dependabot inventory.

### Workflow Status

Monitor the auto-triage system:

```bash
# Check recent Dependabot activity
gh run list --workflow="dependabot-auto-merge.yml"

# Check security alert triage
gh run list --workflow="security-triage.yml"

# Use the latest main run ID, including failed runs. Download into a fresh directory.
report_dir=$(mktemp -d)
gh run download "$RUN_ID" --name security-metrics --dir "$report_dir"
cat "$report_dir/security-metrics.json"
```

## 🛠️ Manual Operations

### Force Security Scan

```bash
# Trigger manual security triage
gh workflow run security-triage.yml --ref main

# Recheck with an authorized local account and the same validation.
node --input-type=module -e '
  import { collectMetrics } from "./scripts/ci/security-triage.mjs";
  const report = collectMetrics();
  console.log(report);
  if (report.status === "unavailable") process.exitCode = 1;
'
```

### Override Auto-Merge

To prevent auto-merge for a specific PR:

1. Add label `manual-review-required`
2. Remove `auto-merge-eligible` label
3. Comment with override reason

### Emergency Security Response

For critical vulnerabilities:

1. **Immediate Response**: Create hotfix branch
2. **Emergency PR**: Bypass normal review for critical fixes
3. **Post-Deploy**: Monitor for regressions
4. **Documentation**: Update security metrics

## 🔍 Troubleshooting

### Common Issues

#### Auto-Merge Not Working

1. **Check PR labels**: Ensure correct classification
2. **Verify tests**: Every required CI check must pass
3. **Review permissions**: GitHub token needs write access
4. **Check workflow logs**: Look for errors in auto-merge workflow

#### Security Alerts Not Creating Issues

1. Confirm a complete positive inventory and check for an existing open reminder.
2. Verify the reader's built-in token has `vulnerability-alerts: read`. The separate
   reminder job needs `issues: write`. Both jobs use `contents: read` for the helper.
3. Check for API denial, rate limits and incomplete pagination. Re-run on `main` after
   resolving the failure. Never paste private alert details into the issue.

#### False Positives

1. **Update ignore rules** in `dependabot.yml`
2. **Adjust classification** in auto-merge workflow
3. **Add manual override labels**

## 📋 Best Practices

### For Developers

1. **Monitor auto-merged PRs**: Review changes even if auto-merged
2. **Test locally**: Verify functionality after security updates
3. **Update ignore rules**: Keep Dependabot configuration current
4. **Respond to alerts**: Follow SLA for manual review items

### For Maintenance

1. **Weekly review**: Check auto-merge effectiveness
2. **Monthly audit**: Review security alert response times
3. **Quarterly update**: Refresh classification rules
4. **Annual review**: Update security policy and procedures

## 🎯 Success Metrics

### Automation Effectiveness Targets

- **Auto-merge rate**: ~80% for development dependencies
- **Security response time**: < 24 hours for critical issues
- **Manual overhead reduction**: ~70% fewer manual dependency reviews
- **Security coverage**: 100% vulnerability tracking
