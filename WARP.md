# WARP.md

> **📋 Note for Human Readers**: This file is primarily designed for machine consumption by the
> Warp terminal (warp.dev) for AI context and code indexing. For user-facing documentation,
> please see:
>
> - **[README.md](README.md)** - Main project overview and quick links
> - **[QUICKSTART-VSCODE.md](docs/user/QUICKSTART-VSCODE.md)** - VS Code + GitHub Copilot setup
> - **[QUICKSTART.md](docs/user/QUICKSTART.md)** - Warp Terminal setup
> - **[Complete Documentation Site](https://egarcia74.github.io/warp-sql-server-mcp/)**

This file provides comprehensive technical guidance to WARP (warp.dev) when working with code in this repository.

## Project Overview

This is a **production-validated** and **enterprise-ready** Model Context Protocol (MCP) server that enables Warp to interact with
Microsoft SQL Server databases safely and securely. The project provides a bridge between
Warp's AI capabilities and SQL Server through the MCP standard, featuring a **comprehensively tested
three-tier graduated safety system** for production database security, **advanced query validation**,
**streaming support for large datasets**, and **comprehensive performance monitoring**. Built with a
modular architecture for enterprise-scale deployments.

**✅ Production Status**: This MCP server has been **fully validated** through 1,761 tests, every
one of which runs automatically on every pull request (1,694 unit + 27 integration + 40
live-database). Covers all security phases with **100% success rates**.

**🚀 Quick Start**: New users should begin with the [Quick Start Guide](docs/user/QUICKSTART.md) for a 5-minute setup walkthrough.

## Architecture

### Core Components

- **SqlServerMCP Class** (`index.js`): Main MCP server implementation that orchestrates all components
- **🔒 Three-Tier Safety System**: Revolutionary security architecture with graduated safety levels
- **Query Validation Engine**: Intelligent SQL parsing and security policy enforcement
- **MCP Tools**: 16 different database operation tools exposed through the MCP interface
- **🏗️ Modular Architecture**: Extracted specialized components for better maintainability:
  - **ServerConfig** (`lib/config/server-config.js`): Centralized configuration management
  - **ConnectionManager** (`lib/database/connection-manager.js`): Database connection handling
  - **DatabaseToolsHandler** (`lib/tools/handlers/database-tools.js`): Database operation implementations
  - **ToolRegistry** (`lib/tools/tool-registry.js`): MCP tool definitions and registration
- **Security Monitoring**: Runtime security status reporting and startup security summaries
- **Error Handling**: Comprehensive error handling with structured MCP error responses

### MCP Tools Available

<!-- BEGIN GENERATED MCP TOOLS -->

- [`execute_query`](docs/tools.html#execute_query)
- [`list_databases`](docs/tools.html#list_databases)
- [`list_tables`](docs/tools.html#list_tables)
- [`describe_table`](docs/tools.html#describe_table)
- [`list_foreign_keys`](docs/tools.html#list_foreign_keys)
- [`get_table_data`](docs/tools.html#get_table_data)
- [`export_table_csv`](docs/tools.html#export_table_csv)
- [`get_performance_stats`](docs/tools.html#get_performance_stats)
- [`get_query_performance`](docs/tools.html#get_query_performance)
- [`get_connection_health`](docs/tools.html#get_connection_health)
- [`explain_query`](docs/tools.html#explain_query)
- [`analyze_query_performance`](docs/tools.html#analyze_query_performance)
- [`get_index_recommendations`](docs/tools.html#get_index_recommendations)
- [`detect_query_bottlenecks`](docs/tools.html#detect_query_bottlenecks)
- [`get_optimization_insights`](docs/tools.html#get_optimization_insights)
- [`get_server_info`](docs/tools.html#get_server_info)

<!-- END GENERATED MCP TOOLS -->

#### Usage notes

- `list_databases` lists user databases; it excludes `master`, `tempdb`, `model`, and `msdb`.
- `export_table_csv` automatically streams large exports.
- `get_performance_stats` accepts `timeframe`: `recent` covers the last five minutes;
  `session` and `all` cover activity since startup.
- `get_query_performance` accepts `limit`, `tool_filter` to select one MCP tool, and `slow_only`
  to include only queries over the configured slow-query threshold.
- `get_index_recommendations` reads `sys.dm_db_missing_index_*` DMVs and accepts `database`,
  `schema`, `limit`, and `impact_threshold` filters.
- `analyze_query_performance` uses lexical heuristics for query classification, complexity scores,
  anti-pattern warnings, and suggestions, plus operator and access-method data from execution plans.
  It does not use an AST or SQL parser.
- `detect_query_bottlenecks` reads `sys.dm_exec_query_stats` and accepts `database`, `limit`, and
  `severity_filter` filters.
- `get_optimization_insights` combines missing-index and expensive-query counts into a prioritized
  roadmap. It accepts `analysis_period` but does not apply it; `analysisPeriod.applied` is `false`.

### Authentication Methods

- **SQL Server Authentication**: Username/password based
- **Windows Authentication**: NTLM-based (when user/password not provided)

## Enhanced Architecture (v1.4.0+)

### 🏗️ Modular Architecture

Starting with v1.4.0, the project follows a modular architecture with specialized components. This was **significantly enhanced in v1.7.0+** with comprehensive refactoring:

```text
lib/
├── analysis/                 # 🔬 Query optimization & performance analysis
│   ├── bottleneck-detector.js # 🚨 Query bottleneck detection & categorization
│   └── query-optimizer.js     # ⚡ Query analysis & optimization recommendations
├── config/
│   └── server-config.js      # ⚙️ Centralized configuration management
├── database/
│   └── connection-manager.js # 🗄️ Database connection pooling & management
├── security/
│   ├── sql-batch-guard.js    # 🔒 Whole-batch keyword scan (fail-closed)
│   └── where-clause-guard.js # 🔒 Single-predicate WHERE-clause validation
├── tools/
│   ├── tool-registry.js      # 📋 MCP tool definitions & registration
│   └── handlers/
│       ├── base-handler.js   # 🧩 Base class for tool handlers
│       └── database-tools.js # 🔧 Database operation implementations
└── utils/
    ├── logger.js             # 📝 Structured logging (always to stderr - stdout is JSON-RPC)
    ├── performance-monitor.js # ⚡ Performance tracking
    └── streaming-handler.js   # 📈 Large data streaming
```

#### **Key Architecture Components (v1.7.0+)**

**🏗️ Modular Refactoring**: The main `index.js` (previously 2,307 lines) has been refactored into specialized modules:

##### **Configuration Management**

- **`lib/config/server-config.js`**: Centralized configuration with environment variable management
  - Secure defaults for production deployment
  - Configuration validation and security warnings
  - Environment variable reloading for testing
  - Redacted logging for sensitive data
  - Configuration summary and health validation

##### **Configuration CLI**

- `config edit` lazily loads a guided prompt adapter; draft, inherited and effective values remain separate.
  Each field shows the draft, effective value here and source before/after editing, distinguishes
  blocking overrides from replaceable fallbacks, and keeps passwords hidden. Launch-context copy
  makes clear that inherited provenance cannot identify an original shell or MCP-client file.
- `config validate` performs strict stored/effective checks and a fixed `SELECT 1` probe in a private child,
  with a 60-second operation deadline including normal cleanup, then up to 2 seconds for graceful
  shutdown and 1 second for termination confirmation, plus OS scheduling.
- Shared `lib/config/environment.js` preserves CLI home-file overlay and installed dotenv options,
  selected from the candidate environment with exact assignment provenance and quiet output.
- `config-store.js` checks private-home/target identity, holds an exclusive sibling lock and atomically
  publishes; after publication, cleanup failures are warnings, never a false rollback claim.
- ConnectionManager cancellation and strict close are opt-in; existing server calls keep their behavior.
- See [Guided Configuration](docs/user/CONFIGURATION-CLI.md) for exact semantics, platform evidence,
  plaintext credentials, legacy NTLM limits, warnings and exit statuses. Native Windows/Linux terminals
  and Windows ACLs are not established by simulated environment tests.

##### **Database Layer**

- **`lib/database/connection-manager.js`**: Extracted database connection handling
  - Connection pooling with retry logic and exponential backoff
  - Windows Authentication and SQL Server Authentication support
  - Connection health monitoring and SSL certificate information
  - Proper connection lifecycle management

##### **Tool System**

- **`lib/tools/tool-registry.js`**: MCP tool definitions and registration
- **`lib/tools/handlers/base-handler.js`**: Base class for all tool handlers
- **`lib/tools/handlers/database-tools.js`**: Database operation implementations
  - Extracted from main class: `listDatabases`, `listTables`, `describeTable`
  - Proper separation of concerns for database operations
  - Consistent error handling and response formatting

##### **Benefits of Modular Architecture**

- **🧪 Improved Testability**: Each component can be tested in isolation
- **📈 Better Maintainability**: Single responsibility principle throughout
- **🚀 Enhanced Development**: Faster IDE performance and better code navigation
- **👥 Team Collaboration**: Multiple developers can work on different modules
- **🔧 Easier Debugging**: Clear separation makes issue identification easier

### 🔒 Query Safety Policy

Query safety is enforced by three fail-closed lexical layers — not by AST/SQL parsing.
A parser's T-SQL dialect coverage is partial, so both security guards are deliberate
single-pass scanners with no regex backtracking on untrusted input:

- **`validateQuery` (`index.js`)**: Classifies the statement by its anchored prefix
  (`^\s*SELECT`, `^\s*DELETE`, …) and applies the active safety tier (read-only →
  destructive-operations → schema-changes). When any restriction is active it delegates
  the whole batch to the batch guard.
- **`sql-batch-guard.js` (`findForbiddenBatchStatement`)**: Scans the _entire_ batch —
  after stripping string literals, quoted/bracketed identifiers and comments — for
  statement keywords the active tier forbids, wherever they appear (T-SQL does not
  require `;` between statements), and requires the batch to open with a recognised
  T-SQL statement keyword. It **fails closed** on an unterminated literal, identifier or
  block comment. This blocks `xp_*`/`sp_*` procedures, `openrowset`/`openquery`/`opendatasource`
  unless both data and schema changes are enabled. Server-administration statements
  require the destructive-operations tier (read-only mode blocks them outright), and closes the multi-statement bypass in
  `GHSA-qhf4-jmhq-73c8`.
- **Procedure execution**: EXEC/EXECUTE, bare procedure calls and provider-based remote
  execution require all safety restrictions to be disabled, since their effects cannot
  be inferred from the outer statement. `OPENROWSET(BULK ...)` retains its file-read policy.
- **Service Broker**: RECEIVE and conversation-changing statements require data modification
  permission. In restricted queries, quote columns named Receive as `[Receive]`.
  WHERE filters always reject unquoted RECEIVE and CONVERSATION; bracket these identifiers.
- **Bracket identifiers**: Both lexical guards honor SQL Server's doubled `]]` escape.
  Generated missing-index recommendations decode DMV lists and bracket-quote every identifier,
  including index names and key/included columns; malformed lists are rejected.
- **Sequence consumption**: `NEXT VALUE FOR` advances SQL Server sequence state even in a
  `SELECT`. The batch guard blocks it in read-only mode and whenever destructive operations
  are disabled, after ignoring quoted text and comments. Use a database principal without
  sequence `UPDATE` permission for read-only access as an independent safeguard.
- **`where-clause-guard.js` (`findForbiddenWhereClauseSyntax`)**: Validates the
  caller-supplied WHERE clause for `get_table_data`/`export_table_csv`, requiring a
  single predicate on the requested table. It rejects batch separators, comments,
  statement keywords, top-level set operators/`SELECT` and unbalanced parentheses, and
  fails closed on unterminated literals or identifiers.

### 🔒 Constructing SQL Safely

The safety policy above governs the _statement_ a caller submits. Beneath it is a
separate rule for the SQL this server _assembles itself_ from caller arguments
(`database`/`schema`/`table_name`/`limit`/`offset`/`where`):

**A caller-controlled value may reach an executed SQL string only through an approved
escaper/coercion helper from `lib/utils/sql-identifier.js`, applied for its exact
context:**

- **`escapeBracketIdentifier(id)`** — a value used inside `[ … ]` bracket quoting
  (database/schema/table identifiers). Doubles `]`.
- **`escapeSqlStringLiteral(v)`** — a value used inside a single-quoted `'…'` literal
  (e.g. `WHERE name = '…'`). Doubles `'`.
- **`sanitizeDbName(db)`** — a database/schema name used inside `DB_ID(N'…')` /
  `OBJECT_SCHEMA_NAME(…) = N'…'`. Doubles `'`, rejects brackets.
- **`parseRowCount(v, …)`** — a `limit`/`offset`/`TOP` value coerced to a bounded
  integer (rejected otherwise).

The caller-supplied `where` clause is the one deliberate exception: it is interpolated
raw but is gated by the `where-clause-guard` policy layer (`validateWhereClause`) before
the statement runs.

This convention is enforced by two complementary tests (#1093):

- **`test/unit/sql-injection-battery.test.js` — the authoritative guard.** It drives the
  real handlers/methods (`list_tables`, `describe_table`, `list_foreign_keys`,
  `get_table_data`, `export_table_csv`, the streaming query + size-probe,
  `get_index_recommendations`, and `execute_query`'s database `USE` switch) with a mocked
  pool, feeds injection payloads into each caller-controlled argument in isolation, and
  asserts the emitted SQL neutralizes them (quotes doubled, `]` doubled, non-integer
  pagination rejected). Because it checks the security property on real output, it is
  immune to source-scanning blind spots. Its scope is precisely the inputs neutralized by
  **escaping/coercion**: `database`, `schema`, `table_name`, `limit`, and `offset` across
  those tools. It does **not** cover `where` — see below.
- **The `where` clause is caller-controlled but protected by a DIFFERENT model, by
  design.** On the `execute_query` / `get_table_data` path (`index.js`) the raw `where`
  string is validated as a single predicate by `validateWhereClause` +
  `lib/security/where-clause-guard.js`; it is **not** escaped, so it is intentionally out
  of the escaping-oriented battery's scope. "Full coverage" therefore means the escaped
  inputs above plus the separately-guarded `where` — not that the battery escapes `where`.
- **`test/unit/sql-construction-guard.test.js` — a best-effort static lint (secondary).**
  A regex/tokenizer scan of the SQL-building sources that fails if a SQL template literal
  interpolates a bare caller argument without an approved escaper. Its file list is
  self-verifying: the lint recursively discovers any production source that BOTH
  interpolates an identifier into a SQL template (`[${…}]` / `'${…}'`) AND executes SQL
  in-file (`.query(`/`.batch(`), and fails if such a file is not registered for scanning.
  So the concrete guarantee is: a new source that both builds identifier SQL and executes
  it is auto-detected and must be registered, after which it is scanned. The honest
  residual (still best-effort): SQL built in one file but executed in another, or assembled
  without a `[${…}]`/`'${…}'` template shape, is not auto-detected and is covered only by
  the behavioral battery. It is a tripwire, not a proof — the battery is the real guarantee.

When adding a new SQL-building site, route the value through the helper above; do not add
its raw variable name to any allow-list. If it is a **new file** that both builds
identifier SQL and executes it, the registration test will fail until you add it to both
`SQL_SOURCE_FILES` and `MIN_SCANNED` in the static lint — and you must **also** add a
behavioral-battery case for each caller-controlled input it accepts. Both steps are
required: registration gets the file scanned; the battery is what actually proves the
inputs are neutralized.

### 📈 Streaming Support for Large Data

**Memory-Efficient Processing**: Handles large datasets without memory exhaustion:

- **Intelligent Detection**: Automatically streams based on query patterns and table size
- **Configurable Batching**: Process data in configurable batch sizes (default: 1000 rows)
- **Multiple Formats**: CSV and JSON streaming support
- **Memory Monitoring**: Real-time memory usage tracking and estimation

#### Streaming Configuration

```bash
# Enable/disable streaming
ENABLE_STREAMING=true

# Configure batch sizes
STREAMING_BATCH_SIZE=1000
```

#### **Enhanced CSV Export with Streaming (v1.7.0+)**

**Automatic Detection and Streaming**: The `export_table_csv` tool now intelligently detects large datasets and automatically switches to streaming mode:

- **Table Size Analysis**: Queries table statistics to determine if streaming is needed (>10k rows or >10MB)
- **Memory-Efficient Processing**: Processes data in configurable batches (default: 1000 rows)
- **Chunk-Based Output**: Large exports are returned as chunks for memory efficiency
- **Performance Monitoring**: Integrated performance tracking for all streaming operations
- **Automatic CSV Formatting**: Proper CSV escaping and header handling across chunks

**Configuration Options**:

- Uses existing `ENABLE_STREAMING` and `STREAMING_BATCH_SIZE` settings
- Automatic streaming detection based on table size analysis
- Fallback to regular export for smaller datasets

**Example Usage in Warp**:

```json
// Small table - returns immediately with full CSV
{"name": "export_table_csv", "input": {"table_name": "Categories"}}

// Large table - automatically streams with memory efficiency
{"name": "export_table_csv", "input": {"table_name": "Orders", "database": "Northwind"}}

// With limits - respects streaming settings
{"name": "export_table_csv", "input": {"table_name": "Products", "limit": 5000}}
```

**Performance Benefits**:

- **Memory Efficiency**: Constant memory usage regardless of dataset size
- **Responsive Export**: Large exports don't block other operations
- **Progress Tracking**: Performance metrics track streaming statistics
- **Error Resilience**: Proper error handling for large dataset operations

#### Streaming Security Enhancements (v1.7.4+)

**Secure JSON Reconstruction**: The streaming handler now includes comprehensive security validation for JSON chunk processing:

- **Prototype Pollution Protection**: Detects and blocks `__proto__`, `constructor`, and `prototype` key manipulations
- **Safe JSON Parsing**: Validates JSON structure and prevents malformed data injection
- **Size Limit Enforcement**: 10MB maximum JSON chunk size to prevent DoS attacks
- **Input Type Validation**: Ensures only valid string data is processed for JSON parsing
- **Recursive Security Scanning**: Deep validation of nested object structures

**Security Features**:

```javascript
// Enhanced streaming security validates:
- JSON structure integrity before parsing
- Prototype pollution attempt detection
- Malicious key pattern recognition
- Size-based DoS attack prevention
- Safe reconstruction from trusted chunks
```

**Security Configuration**: Uses existing streaming settings with additional validation layers - no configuration changes required.

### ⚡ Performance Monitoring

**Comprehensive Performance Tracking**: Enterprise-grade monitoring and alerting:

- **Query Execution Tracking**: Duration, memory usage, row counts
- **Connection Pool Monitoring**: live driver counters (size, available, pending,
  borrowed, max) come from `ConnectionManager.getConnectionHealth().pool`, and after every
  recorded query `PerformanceMonitor` snapshots them through `recordPoolMetrics()`, so the
  `PerformanceMonitor.getPoolStats()` block that `get_connection_health` also returns
  carries the latest snapshot and a health assessment. `TRACK_POOL_METRICS=false` stops
  the sampling and collapses that block to `{ enabled: false }`. Connection-error rates
  are still not recorded: `recordConnectionEvent()` has no production call site
- **Slow Query Detection**: Configurable thresholds with alerting
- **Performance Recommendations**: AI-powered optimization suggestions
- **Historical Analytics**: Trend analysis and performance insights

#### Performance Configuration

```bash
# Performance monitoring
ENABLE_PERFORMANCE_MONITORING=true
SLOW_QUERY_THRESHOLD=5000          # milliseconds
PERFORMANCE_SAMPLING_RATE=1.0       # 0.0 to 1.0
MAX_METRICS_HISTORY=1000
```

### 📝 Enhanced Logging & Error Handling

**Structured Logging with Winston**: Professional logging system:

- **Configurable Log Levels**: debug, info, warn, error
- **Security Audit Trails**: Dedicated security event logging
- **Context-Aware Errors**: Database name, tool arguments, execution context
- **Structured Output**: JSON logging for production environments
- **Performance Correlation**: Link performance metrics with log events

#### Logging Configuration

```bash
# Logging configuration
SQL_SERVER_LOG_LEVEL=info              # debug, info, warn, error
ENABLE_SECURITY_AUDIT=true
LOG_FILE=/var/log/sql-server-mcp.log
SECURITY_LOG_FILE=/var/log/security-audit.log
```

## Development Commands

### Core Development

```bash
# Install dependencies
npm install

# Run the MCP server in development mode (auto-restart on changes)
npm run dev

# Start the server normally
npm start
```

### Testing

```bash
# Run all automated tests (unit + integration)
npm test

# Run tests in watch mode (reruns on file changes)
npm run test:watch

# Run tests with coverage report
npm run test:coverage

# Run tests with UI interface
npm run test:ui

# Run EVERYTHING - complete test suite (recommended for pre-release)
npm run test:all             # 🚀 Unit + Integration tests (complete test suite)
```

Run the live-database integration suites on their own (requires a live database):

```bash
npm run test:integration:manual    # All 3 phases (40 tests)
# Note: Individual phases are run sequentially within the manual test script
# Phase 1: Read-only security (20 tests)
# Phase 2: DML operations (10 tests)
# Phase 3: DDL operations (10 tests)
```

Run performance tests:

```bash
npm run test:integration:performance # ⭐ Fast performance test (~2s, 100% success)
npm run test:integration:warp # Warp MCP integration test (~10s)
```

Run MCP protocol tests (requires a live database):

```bash
npm run test:integration:protocol # MCP server startup + JSON-RPC handshake
```

### Code Quality and Formatting

```bash
# Lint code for issues
npm run lint

# Lint and auto-fix issues
npm run lint:fix

# Format code with Prettier
npm run format

# Check formatting without making changes
npm run format:check

# Lint markdown files
npm run markdown:lint

# Fix markdown formatting issues
npm run markdown:fix

# Check for dead links in markdown files
npm run links:check

# Check links with full CI configuration
npm run links:check:ci
```

## Security and Auditing

```bash
# Run security audit (checks for high-severity vulnerabilities)
npm run security:audit

# Fix security vulnerabilities automatically
npm run audit:fix
```

### Security Threat Analysis & Response Process

This section documents standardized procedures for reviewing and responding to security analysis reports from automated tools.

#### CodeQL Security Analysis Workflow

**When CodeQL reports issues:**

1. **Review Alert Details**: Check GitHub Security → Code scanning alerts for specific vulnerability details
2. **Assess Impact**: Determine if the issue affects production code paths vs. test/development code
3. **Prioritize Response**:
   - **Critical/High**: Address immediately with input validation, bounds checking, or safe parsing methods
   - **Medium**: Schedule for next development cycle
   - **Low/Info**: Document for future consideration

**Common CodeQL Remediation Patterns:**

- **Integer Parsing**: Replace `parseInt()` with safe parsing methods that include range validation
- **Regular Expressions**: Add size limits and timeout protection for ReDoS prevention
- **Input Validation**: Add null checks, type validation, and boundary enforcement
- **Error Handling**: Implement graceful fallbacks and secure error messages

#### npm Security Audit Workflow

**When npm audit reports vulnerabilities:**

1. **Check Report Date**: npm audit reports can include historical vulnerabilities from supply chain incidents
2. **Verify Exploitability**: Review if the reported package/version is actually used in production paths
3. **Research Context**: Check if this is part of a known supply chain incident (e.g., September 8th, 2024 incident)
4. **Response Actions**:
   - **True Positives**: Update dependencies immediately
   - **False Positives**: Document reasoning and monitor for resolution
   - **Development Dependencies**: Lower priority but track for updates

#### GitHub Security Alerts Response

**For Dependabot and Advanced Security alerts:**

1. **Immediate Assessment**: Review severity level and affected components
2. **Impact Analysis**: Check if vulnerability affects runtime dependencies vs. development tools
3. **Remediation Planning**:
   - **Runtime Dependencies**: Update immediately or implement workarounds
   - **Development Dependencies**: Schedule updates during next maintenance window
   - **Test Dependencies**: Update when convenient but monitor for patches

#### Supply Chain Hardening (Containers & CI)

- Docker image pinning: All container images used in tests are pinned by digest to ensure reproducible builds and prevent tag drift.
  - Example: `mcr.microsoft.com/mssql/server:2022-latest@sha256:d1d2fa72786dd255f25ef85a4862510db1d4f9aa844519db565136311c0d7c7f` (see `test/docker/detect-platform.js`).
  - Guidance: Periodically refresh to a newer digest after validation; keep docs in `test/docker/README.md` in sync.
- GitHub Actions pinning: Third‑party actions are pinned to commit SHAs where feasible.
- Documentation PRs: The main-only docs generator runs npm and repository scripts with read-only
  permissions. A separate read-only writer job checks out the triggering main SHA, downloads only
  that run's generated artifact, and validates its three expected files and hashes. Only its final
  step receives `DOCS_PAT` to commit, push, and create a PR; a changed artifact fails closed if the
  PAT is unavailable. A no-diff run needs no PAT. The hashes detect transfer changes, while the
  main-only event gate and exact-SHA checkout establish the source trust boundary.
- SAST coverage: CodeQL runs on all branches (push and pull_request) to maximize coverage and satisfy Scorecard SAST checks.
- CI enforcement: Protect `main` by requiring "Tests" and "CodeQL" checks to pass before merge.

#### Security Enhancement Development Process

**When implementing security improvements:**

1. **Create Comprehensive Tests**: Add security-focused test cases before implementing fixes
2. **Apply Defense in Depth**: Implement multiple layers of protection (validation + parsing + error handling)
3. **Maintain Backward Compatibility**: Ensure security improvements don't break existing functionality
4. **Document Changes**: Update relevant documentation and add inline code comments for complex security logic
5. **Verify Integration**: Run full test suite and manual integration tests to validate security improvements

#### Ongoing Security Monitoring

**Regular security maintenance tasks:**

- **Weekly**: Review GitHub Security tab for new alerts
- **Before Releases**: Run `npm run security:audit` and review all findings
- **Monthly**: Review and update security dependencies
- **Quarterly**: Conduct comprehensive security review of authentication and validation logic

**Security Metrics Tracking:**

- CodeQL Advanced Security Analysis pass/fail status
- Number of npm audit vulnerabilities (distinguish true vs. false positives)
- Time to resolution for security alerts
- Test coverage for security-critical code paths

### System Maintenance

```bash
# List leftover test processes - reports only, frees nothing
npm run cleanup

# Alternative alias (same functionality)
npm run cleanup:processes

# Terminate the ones you judged stale, by PID
npm run cleanup -- --kill <pid> [<pid>...]
```

### Git Hooks and CI

```bash
# Install git hooks (pre-commit and pre-push with security audit)
npm run hooks:install

# Run the full CI pipeline locally (includes security audit)
npm run ci

# Run pre-commit checks manually
npm run precommit

# Run pre-push checks manually (includes security audit)
npm run prepush
```

#### Git Workflow Documentation

Comprehensive checklists for quality git workflows:

- **[Git Commit Checklist](docs/developer/GIT-COMMIT-CHECKLIST.md)**: Pre-commit quality gates and guidelines
  - Documents actual pre-commit hook behavior (ESLint --fix, Prettier --write, Markdownlint --fix, npm test)
  - Conventional commits format with examples
  - Manual verification steps for security and change review
  - Generic guidelines for consistent development workflow
- **[Git Push Checklist](docs/developer/GIT-PUSH-CHECKLIST.md)**: Pre-push validation and deployment guidelines
  - Documents automated pre-push checks (full test suite, coverage, security audit, linting)
  - Troubleshooting guidance for common push failures
  - Advanced push options and force push safety guidelines
  - Pull request creation and post-push validation steps
- **[Git Release Checklist](docs/developer/GIT-RELEASE-CHECKLIST.md)**: Step-by-step release guide
  - Covers automated Release workflow (dry runs, auto detection, tag-collision handling)
  - Version-bump PR to sync `package.json` and `package-lock.json` with the released tag
  - Manual release fallback and npm publish instructions

### Log Viewing Commands

```bash
# View server logs (smart path detection - development vs production)
npm run logs

# View server logs (explicit)
npm run logs:server

# View security audit logs
npm run logs:audit

# Follow server logs in real-time (like tail -f)
npm run logs:tail
npm run logs:tail:server

# Follow security audit logs in real-time
npm run logs:tail:audit

# Direct script usage with options
./scripts/show-logs.sh server --compact    # Compact format
./scripts/show-logs.sh audit --all         # Show all entries
./scripts/show-logs.sh --help              # Show help
```

**Smart Path Detection:**

- **Development**: Uses `./logs/server.log` and `./logs/security-audit.log`
- **Production**: Uses `~/.local/state/warp-sql-server-mcp/` directory
- **Windows**: Uses `%LOCALAPPDATA%/warp-sql-server-mcp/` directory

### Environment Setup

```bash
# Copy environment template and configure
cp .env.example .env
# Then edit .env with your SQL Server connection details
```

## Environment Configuration

> **📖 Complete Reference**: See **[docs/reference/ENV-VARS.md](docs/reference/ENV-VARS.md)** for
> comprehensive documentation of all environment variables, defaults, context-aware behavior, and
> configuration examples.

### Essential Variables (Quick Reference)

**Connection Settings:**

- `SQL_SERVER_HOST`, `SQL_SERVER_PORT`, `SQL_SERVER_DATABASE` - Server connection details
- `SQL_SERVER_USER`, `SQL_SERVER_PASSWORD` - SQL Server authentication (leave empty for Windows Auth)
- `SQL_SERVER_DOMAIN` - Windows domain for NTLM authentication

**SSL/TLS Settings:**

- `SQL_SERVER_ENCRYPT` - Enable SSL encryption (default: `true`)
- `SQL_SERVER_TRUST_CERT` - New CLI configs explicitly verify certificates (`false`); direct
  environment-only starts use context-aware trust when this variable is unset

**Connection Pool:**

- `SQL_SERVER_CONNECT_TIMEOUT_MS`, `SQL_SERVER_REQUEST_TIMEOUT_MS` - Timeout settings
- `SQL_SERVER_MAX_RETRIES`, `SQL_SERVER_RETRY_DELAY_MS` - Retry configuration
- `SQL_SERVER_POOL_MAX`, `SQL_SERVER_POOL_MIN` - Connection pool sizing

### 🔒 Security Configuration (Three-Tier Safety System)

**⚠️ IMPORTANT**: Starting with v1.3.0, the MCP server defaults to maximum security.

> **📖 Complete Security Guide**: See **[docs/reference/ENV-VARS.md#database-security-settings](docs/reference/ENV-VARS.md#database-security-settings)** for detailed security configuration options.

**Quick Security Levels:**

| Variable                                  | Default | Impact                                                                                                                                          |
| ----------------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `SQL_SERVER_READ_ONLY`                    | `true`  | Only SELECT queries allowed                                                                                                                     |
| `SQL_SERVER_ALLOW_DESTRUCTIVE_OPERATIONS` | `false` | Blocks INSERT/UPDATE/DELETE/MERGE/TRUNCATE, EXEC, WRITETEXT/UPDATETEXT, Service Broker RECEIVE, `NEXT VALUE FOR`, and administrative operations |
| `SQL_SERVER_ALLOW_SCHEMA_CHANGES`         | `false` | Blocks CREATE/DROP/ALTER, GRANT/REVOKE/DENY, ENABLE/DISABLE TRIGGER, and `SELECT ... INTO`                                                      |

The destructive tier also covers `WRITETEXT`/`UPDATETEXT` and the Service Broker `RECEIVE`
statement. Administrative operations — SHUTDOWN, KILL, BACKUP/RESTORE, DBCC, RECONFIGURE,
CHECKPOINT, SETUSER, `xp_*`/`sp_*` procedures, and the linked-server rowset functions
OPENQUERY/OPENDATASOURCE/OPENROWSET (except `OPENROWSET(BULK ...)` file reads) — are gated by the
destructive-operations tier, and ENABLE/DISABLE TRIGGER counts as a schema change. Note that
read-only mode (the default) is stricter still: it additionally rejects `OPENROWSET(BULK ...)` and
`WAITFOR`, so those are _not_ usable under the default configuration. Every statement in a batch is
checked against these tiers — T-SQL does not require `;` between statements — and batches with
unterminated string literals, identifiers, or comments are rejected.

**Common Configurations:**

- **🔒 Maximum Security** (Default): All three restrictions enabled
- **📆 Data Analysis**: Enable destructive operations, block schema changes
- **🛠️ Full Development**: Disable all restrictions (use with caution)

See **[docs/reference/ENV-VARS.md#security-configuration-examples](docs/reference/ENV-VARS.md#security-configuration-examples)** for complete configuration examples.

## Warp Integration

### ⭐ **Method 1: CLI Tool Configuration (Recommended)**

The simplest local configuration uses a permission-restricted plaintext file. For native setup in
Codex, Claude, Cursor, Gemini, Copilot CLI, OpenCode, Warp and VS Code, see
[Native MCP Client Setup](docs/user/MCP-CLIENT-SETUP.md).

#### **Installation & Setup**

```bash
# Install globally via npm
npm install -g @egarcia74/warp-sql-server-mcp

# Initialize configuration file
warp-sql-server-mcp init

# Edit the config file with your SQL Server details
# File location: ~/.warp-sql-server-mcp.json
```

New CLI configs set `SQL_SERVER_ENCRYPT=true` and `SQL_SERVER_TRUST_CERT=false`. If a local,
isolated SQL Server uses a self-signed certificate, explicitly set only
`SQL_SERVER_TRUST_CERT=true` for that connection. `init` never overwrites an existing file:
review older configs for `SQL_SERVER_ENCRYPT=false` or `SQL_SERVER_TRUST_CERT=true` before
connecting remotely. An inherited environment variable overrides the saved value.

#### **Configure Warp MCP Settings**

1. **Open Warp Settings**: `Cmd+,` → **MCP** tab
2. **Add New Server**:
   - **Name**: `sql-server`
   - **Command**: `warp-sql-server-mcp`
   - **Args**: `["start"]`
3. **Environment Variables**: **Not needed!** ✨

**Benefits:**

- ✅ **Local plaintext credential storage** with POSIX mode `0600` requested; review Windows ACLs
- ✅ **No complex environment variables** in Warp settings
- ✅ **Easy configuration updates** without touching Warp
- ✅ **Password masking** and validation
- ✅ **Shared setup** for clients running under the same home directory

### **Method 2: Manual Environment Variables (Advanced)**

**⚠️ NOTE**: Client environment inheritance and working directories vary. The CLI first fills
missing or empty environment values from its home JSON config, then the server loads the selected
dotenv source (normally working-directory `.env`) without overriding existing values by default.
Explicit `DOTENV_OVERRIDE=true` allows replacement. Use complete explicit client settings or the home config,
not an assumed working directory. See [configuration precedence](docs/reference/ENV-VARS.md#environment-variable-precedence).

#### **Required MCP Configuration**

In Warp's MCP settings, you must provide ALL environment variables:

#### 🔒 Production Configuration (Maximum Security - Recommended)

```json
{
  "SQL_SERVER_HOST": "localhost",
  "SQL_SERVER_PORT": "1433",
  "SQL_SERVER_DATABASE": "master",
  "SQL_SERVER_USER": "your_username",
  "SQL_SERVER_PASSWORD": "your_password",
  "SQL_SERVER_ENCRYPT": "true",
  "SQL_SERVER_TRUST_CERT": "false",
  "SQL_SERVER_CONNECT_TIMEOUT_MS": "10000",
  "SQL_SERVER_REQUEST_TIMEOUT_MS": "30000",
  "SQL_SERVER_MAX_RETRIES": "3",
  "SQL_SERVER_RETRY_DELAY_MS": "1000",
  "SQL_SERVER_READ_ONLY": "true",
  "SQL_SERVER_ALLOW_DESTRUCTIVE_OPERATIONS": "false",
  "SQL_SERVER_ALLOW_SCHEMA_CHANGES": "false"
}
```

#### 📊 Development Configuration (Data Analysis Mode)

```json
{
  "SQL_SERVER_HOST": "localhost",
  "SQL_SERVER_PORT": "1433",
  "SQL_SERVER_DATABASE": "master",
  "SQL_SERVER_USER": "your_username",
  "SQL_SERVER_PASSWORD": "your_password",
  "SQL_SERVER_ENCRYPT": "true",
  "SQL_SERVER_TRUST_CERT": "true",
  "SQL_SERVER_CONNECT_TIMEOUT_MS": "10000",
  "SQL_SERVER_REQUEST_TIMEOUT_MS": "30000",
  "SQL_SERVER_MAX_RETRIES": "3",
  "SQL_SERVER_RETRY_DELAY_MS": "1000",
  "SQL_SERVER_READ_ONLY": "false",
  "SQL_SERVER_ALLOW_DESTRUCTIVE_OPERATIONS": "true",
  "SQL_SERVER_ALLOW_SCHEMA_CHANGES": "false"
}
```

#### 🛠️ Full Development Configuration (Use with Caution)

```json
{
  "SQL_SERVER_HOST": "localhost",
  "SQL_SERVER_PORT": "1433",
  "SQL_SERVER_DATABASE": "master",
  "SQL_SERVER_USER": "your_username",
  "SQL_SERVER_PASSWORD": "your_password",
  "SQL_SERVER_ENCRYPT": "true",
  "SQL_SERVER_TRUST_CERT": "true",
  "SQL_SERVER_CONNECT_TIMEOUT_MS": "10000",
  "SQL_SERVER_REQUEST_TIMEOUT_MS": "30000",
  "SQL_SERVER_MAX_RETRIES": "3",
  "SQL_SERVER_RETRY_DELAY_MS": "1000",
  "SQL_SERVER_READ_ONLY": "false",
  "SQL_SERVER_ALLOW_DESTRUCTIVE_OPERATIONS": "true",
  "SQL_SERVER_ALLOW_SCHEMA_CHANGES": "true"
}
```

### 🚀 Performance Optimization - Full Destruction Mode

**⚡ Revolutionary Performance Enhancement**: When all three safety restrictions are disabled, the MCP server automatically enables "Full Destruction Mode" optimization:

```bash
SQL_SERVER_READ_ONLY=false                      # Enable write operations
SQL_SERVER_ALLOW_DESTRUCTIVE_OPERATIONS=true    # Allow data modifications
SQL_SERVER_ALLOW_SCHEMA_CHANGES=true           # Allow schema changes
```

**Performance Benefits:**

- **⚡ Zero Query Validation Overhead**: When all restrictions are disabled, `validateQuery` approves immediately and skips the batch-guard keyword scan
- **🚀 Immediate Query Approval**: Direct execution without security analysis
- **📊 Monitoring Flag**: Adds `optimized: true` flag to validation responses for tracking
- **🔒 Preserved Security**: Validation still applies when any restriction is enabled
- **🛡️ Enterprise DDL Support**: All complex DDL operations work reliably:
  - Multi-line CREATE/ALTER/DROP statements
  - Constraints, foreign keys, and defaults
  - Stored procedures, functions, and triggers
  - Advanced SQL Server features (CTEs, window functions, MERGE, PIVOT)

**Use Cases for Full Destruction Mode:**

- **🏗️ Database Development**: Full DDL capabilities for schema changes
- **📊 Data Engineering**: Complex ETL operations and data transformations
- **🧪 Testing Environments**: Rapid prototyping and testing workflows
- **🔬 Data Science**: Unrestricted analytical queries and model development

### Configuration Methods

1. **Warp MCP Settings**: Configure through Warp's UI with explicit environment variables
2. **Configuration File**: Import `warp-mcp-config.json` with complete environment variables

### Connection Initialization

The MCP server establishes stdio at startup. SQL connections are acquired lazily when a database
operation needs one; `get_server_info` does not establish a database connection. Verify configuration
first, then run `SELECT 1 AS mcp_ok` through `execute_query` against an approved database.

The server communicates via stdio transport and provides structured responses
for all database operations.

## Documentation System

### Auto-Generated Documentation

The project features an enhanced auto-generated documentation system that keeps API
documentation perfectly synchronized with the codebase:

#### Documentation Generation Scripts

- **`extract-docs.js`**: Reads the live MCP tool registry objects and extracts
  structured information including tool names, descriptions, parameter constraints,
  and usage examples
- **`generate-tools-html.js`**: Creates comprehensive HTML documentation with parameter
  tables, constraints, required/optional field indicators, and example usages
- **`generate-landing-page.js`**: Generates a dynamic landing page listing all MCP tools
  with tool counts and consistent styling
- **`generate-warp-tools.mjs`**: Rebuilds the marked tool inventory above from the live registry;
  `--check` reports drift without writing. The adjacent usage notes remain manually maintained

#### Live Documentation Sites

- **GitHub Pages**: [https://egarcia74.github.io/warp-sql-server-mcp/](https://egarcia74.github.io/warp-sql-server-mcp/)
- **Tool API Reference**: [https://egarcia74.github.io/warp-sql-server-mcp/tools.html](https://egarcia74.github.io/warp-sql-server-mcp/tools.html)

#### Continuous Integration

Documentation is automatically updated:

- **On every push**: GitHub Actions extracts tool definitions and regenerates HTML
- **Drift checks**: Required CI compares generated tool data and this file's marked inventory
  with the registry. Other explanatory prose remains manually reviewed
- **Automated deployment**: Generated docs are published to GitHub Pages automatically

#### For Contributors

To update documentation locally:

```bash
# Regenerate tool data, HTML pages, and the marked inventory above
npm run docs:build

# Check all documentation drift without writing
npm run docs:check
```

Generated files:

- `docs-data/tools.json`: Extracted tool definitions
- `docs/index.html`: Landing page
- `docs/tools.html`: Detailed API documentation
- `WARP.md` MCP Tools Available inventory: Only the marked list; usage notes are manual

## Testing Architecture

📖 **For comprehensive test documentation, see [test/README.md](test/README.md)**

- **Vitest Framework**: Modern testing with Vitest for fast execution and great DX
- **Mocked Dependencies**: SQL Server connections are mocked for reliable, fast tests
- **Comprehensive Coverage**: 1,761 tests total, **all of them automated** on every pull request:
  1,694 unit and 27 integration under Vitest, plus the 40 live-database phase tests that `npm test`
  drives against a Docker SQL Server the CI `Tests` job starts itself. Together they cover all MCP
  tools, connection handling, and error scenarios
- **Test Data**: Structured test data and realistic mock responses for consistent testing
- **Production Validation**: 40 comprehensive integration tests validate all three security phases with live database
- **🐳 Docker Testing**: Automated containerized SQL Server for zero-configuration testing

The LCOV coverage report measures the shipped MCP server and command-line entry point:
`index.js`, `cli.js`, and `lib/**/*.js`. SonarCloud still analyzes maintenance scripts and
configuration for issues; its coverage-only exclusions keep those files out of the product
coverage percentage.

### 🐳 **Docker Testing (Recommended for Development)**

**Automated SQL Server Container Testing**: Complete testing environment in Docker containers for fast, consistent validation.

Generated Docker test credentials currently require POSIX file permissions and fail closed on
Windows. Windows Docker testing remains unavailable until a separate change protects both the
credential and generated Compose files with private ACLs. The external-SQL-Server test commands do
not use those generated Docker credentials.

On macOS, POSIX mode `0600` is not enough if an inherited ACL grants another account access.
Generation and Docker-mode loading reject ACL-bearing credential files or parent directories, and
verify the opened file still matches its path before using it. Use a private checkout directory
without inherited ACLs for Docker tests.

Docker-mode initialization and test runners refuse to connect if the private generated environment
file is missing or incomplete, even when external database credentials are present in the shell.
The legacy-volume guard asks Docker Compose for its effective project name before creating a new
credential, so a custom Compose project cannot silently reuse an old-volume password.

After manually starting the Docker container, use the explicit
`test:integration:manual:docker`, `test:integration:protocol:docker`, or
`test:integration:performance:docker` entrypoints so the generated credentials load. The unsuffixed
commands remain suitable for externally configured SQL Server instances.

```bash
# Quick automated testing with container management
# Docker testing is done automatically via test:integration
# These individual docker scripts don't exist as separate commands:
# - All Docker testing is handled through npm run test:integration
# - Docker containers are managed automatically during integration tests

# Manual container management
npm run docker:start                  # Start SQL Server 2022 container
npm run docker:wait                   # Wait for database initialization
npm run docker:stop                   # Stop and cleanup container
npm run docker:clean                  # Remove all data and containers
```

**Docker Benefits:**

- ✅ **Zero Configuration**: Works immediately on supported macOS/Linux Docker hosts
- ✅ **Complete Isolation**: No interference with existing SQL Server instances
- ✅ **Consistent Environment**: SQL Server 2022 with standardized test data
- ✅ **Fast Setup**: 2-3 minutes vs 30+ minutes for manual setup
- ✅ **Automatic Cleanup**: No leftover test databases or configuration

**[Complete Docker Testing Guide →](test/docker/README.md)**

### Test Structure

Counts below are the vitest suite sizes measured with `npm run test:unit`
(39 files, 1,694 tests); the live-database suites are counted from their own runners.

```text
test/
├── README.md                                # Comprehensive test documentation
├── TEST_IMPROVEMENTS.md                     # Test-suite improvement notes
├── setup.js                                 # Vitest global setup
├── unit/                                    # Vitest unit suites - 39 files, 1,694 tests
│   ├── index.test.js                        # 144 - MCP server entry point, dispatch, validateQuery
│   ├── query-optimizer.test.js              # 136 - Query analysis and optimization engine
│   ├── sql-injection-battery.test.js        # 103 - Authoritative behavioral injection guard
│   ├── where-clause-guard.test.js           #  81 - WHERE-clause validation
│   ├── performance-monitor.test.js          #  84 - Metrics collection
│   ├── streaming-handler.test.js            #  63 - Streaming large result sets
│   ├── tool-registry.test.js                #  59 - Tool definitions and input schemas
│   ├── database-tools-handler.test.js       #  59 - Database tool handlers
│   ├── logger.test.js                       #  56 - Structured logging and audit trail
│   ├── mcp-security.test.js                 #  38 - Three-tier safety system
│   ├── connection-manager.test.js           #  34 - Pooling, retries, auth
│   ├── sql-batch-guard.test.js              #  30 - Whole-batch forbidden-statement scan
│   ├── sql-construction-guard.test.js       #  30 - Dispatch-vs-escaping static guard
│   ├── get-server-info.test.js              #  29 - Server diagnostics tool
│   ├── cleanup-test-processes.test.js        #  Process inspector: PID guards, exit status
│   ├── git-spawn-scrub-guard.test.js         #  50 - Lint guard: git spawns must scrub the environment
│   ├── run-one-test.test.js                  #  29 - Single-suite runner the Claude action is allowed to call
│   ├── verify-publish-tree.test.js          #  40 - Published-tree verification before npm publish
│   ├── release-script.test.js               # 146 - Release dispatch: type detection, semver bump, flags, run selection
│   ├── classify-dependabot-pr.test.js       #  32 - Dependabot PR title classification rules
│   ├── docs-html-writer.test.js              #  10 - Docs writer: timestamp churn guard
│   ├── server-config.test.js                #  24 - Configuration parsing and defaults
│   ├── query-policy.test.js                 #  19 - Safety-tier policy decisions
│   ├── sql-identifier.test.js               #  16 - Identifier/literal escaping helpers
│   ├── query-optimizer-security.test.js     #  13 - Optimizer input hardening
│   ├── bottleneck-detector.test.js          #   9 - Bottleneck categorisation
│   ├── check-fenced-blocks.test.js          #   9 - Markdown fence-balance scanner
│   ├── csv.test.js                              #   13 - CSV serialisation shared by both export paths
│   ├── result-formatter.test.js                 #   7 - Text-table rendering shared by every tool
│   ├── link-checker.test.js                 #   8 - Documentation link validation
│   ├── cli.test.js                          #   4 - cli.js behavior
│   ├── docker-command-utils.test.js         #   4 - Docker helper argument handling
│   ├── dependabot-config.test.js            #   2 - Dependabot config validation
│   ├── mcp-shared-fixtures.js               # Shared fixtures and mocks (not a suite)
│   ├── fixtures/cleanup-node-harness.js     # Injected process and signal fixtures
│   └── fixtures/modern-fixtures.js          # Additional shared fixtures
├── integration/                             # Vitest integration suites + live-DB scripts
│   ├── error-scenarios-integration.test.js  #  15 tests - failure-path integration
│   ├── sqlserver-mcp-integration.test.js    #  12 tests - component integration
│   ├── shared/config-validator.js           # Shared config assertions
│   └── manual/                              # Live-database tests (40, also run in CI)
│       ├── README.md                        # Manual testing guide
│       ├── test-database-helper.js          # Live-DB fixture helper
│       ├── phase1-readonly-security.test.js #  20 tests - Maximum security
│       ├── phase2-dml-operations.test.js    #  10 tests - DML operations
│       └── phase3-ddl-operations.test.js    #  10 tests - DDL operations
├── protocol/                                # MCP protocol tests (live DB)
│   ├── README.md                            # Protocol testing guide
│   └── mcp-server-startup-test.js           # Startup + JSON-RPC handshake check
├── manual/                                  # Performance runners
│   ├── improved-performance-test.js         # npm run test:integration:performance
│   └── warp-mcp-performance-test.js         # npm run test:integration:warp
└── docker/                                  # Docker testing infrastructure
    ├── README.md, PLATFORM-DETECTION.md, QUICK-REFERENCE.md,
    │   STRESS-TESTING.md, TESTING-SUMMARY.md, MCP-BENEFIT-SUMMARY.md
    ├── docker-env.template                  # Tracked Docker environment template
    ├── .env.docker                          # Generated, ignored local Docker credentials
    ├── detect-platform.js                   # Generates docker-compose.yml (untracked)
    ├── command-utils.js, verify-platform-detection.js, troubleshoot-apple-silicon.js
    ├── init-db.sql, init-db-node.js, wait-for-db.js, test-connectivity.js
    └── quick-stress-test.js, developer-stress-test.js
```

> **Note**: `test/docker/docker-compose.yml` is generated by `npm run docker:detect` and is not tracked.

### Test Categories

#### **Unit Tests (1,694 across 39 files)**

Grouped by area; the group totals sum to 1,694:

- **Core MCP server** (144): `index.test.js` - entry point, tool dispatch, `validateQuery`
- **SQL safety and injection guards** (317): `sql-injection-battery` (103), `where-clause-guard` (81),
  `mcp-security` (38), `sql-batch-guard` (30), `sql-construction-guard` (30), `query-policy` (19),
  `sql-identifier` (16)
- **Infrastructure utilities** (274): `csv` (26), `result-formatter` (7), `performance-monitor` (84), `streaming-handler` (67),
  `logger` (56), `connection-manager` (34)
- **Query analysis** (158): `query-optimizer` (136), `query-optimizer-security` (13),
  `bottleneck-detector` (9)
- **Tools and handlers** (152): `tool-registry` (59), `database-tools-handler` (64),
  `get-server-info` (29)
- **Configuration** (24): `server-config` (24)
- **Repository and CLI tooling**: `cleanup-test-processes`, `release-script` (146), `git-spawn-scrub-guard` (50), `run-one-test` (29), `verify-publish-tree` (43),
  `packed-window` (29), `classify-dependabot-pr` (32), `docs-html-writer` (10), `check-fenced-blocks` (9), `link-checker` (8),
  `check-orphan-docs` (71), `markdown-blocks` (21), `check-env-var-docs` (103), `check-tool-docs` (11), `run-doc-checks` (3), `cli` (6), `docker-command-utils` (4), `dependabot-config` (2)

#### **Integration Tests (27 Vitest + 40 live-database)**

- **Vitest Integration Tests** (27): Mocked, no external dependencies. These live in `test/integration/`
  and run under a bare `vitest run` (`npm run test:coverage`, `npm run ci`); `npm run test:unit` scopes itself
  to `test/unit` and does not include them
- **Live-Database Integration Tests** (40): **Production validation with live database**. They live
  in `test/integration/manual/` because they are not Vitest suites, but they are fully automated:
  `npm test` runs them via `test:integration:manual`, and CI's required `Tests` job runs `npm test`
  against a Docker SQL Server it starts itself
  - **Phase 1 - Read-Only Security** (20 tests): Maximum security configuration validation
  - **Phase 2 - DML Operations** (10 tests): Selective write permissions validation
  - **Phase 3 - DDL Operations** (10 tests): Full development mode validation
  - **Security Boundary Enforcement**: All three phases validated with **100% success rates**
  - **Production Readiness**: SSL/TLS, configuration management, error handling

#### **Protocol Tests**

- **MCP Server Startup Test**: `mcp-server-startup-test.js` spawns the server over stdio and drives
  a real JSON-RPC `initialize` / `notifications/initialized` handshake.
  `npm run test:integration:protocol` runs it as part of `npm test`, so CI's required `Tests` job
  covers it; `npm run docker:test -- protocol` (or `-- all`) runs the same file against a container
  the runner starts and seeds for you. Note that `scripts/docker-test-runner.sh` defaults to
  `phase1` when no phase is passed
  - MCP server startup and initialization
  - Request/response message formatting
  - JSON-RPC handshake and protocol compliance
  - Clean shutdown after the handshake completes
  - **Located in**: `test/protocol/` - [Protocol Testing Guide →](test/protocol/README.md)

**📋 Live-Database Integration Testing**: Located in `test/integration/manual/` (the directory
name predates these tests being automated) - [Complete Guide →](test/integration/manual/README.md)

**✅ Note**: Every test suite in this repository runs in CI. The 40 live-database phase tests do
require a SQL Server, but CI supplies one via Docker and runs them - together with the
`mcp-server-startup-test.js` handshake check - in the required `Tests` job.

## Key Implementation Details

### Connection Pooling

- Uses `mssql` package connection pooling for efficient database connections
- **Startup Initialization**: Connection pool established at server startup to eliminate
  first-request delays
- Automatic connection reuse and cleanup
- Configurable connection timeout and exponential backoff retry logic
- Optimized pool settings for MCP server environment

### Error Handling Strategy

- All database errors are caught and converted to structured MCP error responses
- Specific error types for different failure scenarios (connection, authentication, query execution)
- Descriptive error messages for debugging

### SQL Query Construction

- Uses parameterized queries where possible to prevent SQL injection
- Dynamic schema/database switching support
- Proper SQL escaping and quoting for identifiers

## Product Backlog & Roadmap

### Feature Tracking System

The project uses a comprehensive multi-layered tracking system for managing features and development priorities:

#### 📋 **Product Backlog Document**

- **[PRODUCT-BACKLOG.md](PRODUCT-BACKLOG.md)**: Complete prioritized feature list with business value analysis
- **19 features** organized by priority and implementation phase
- **Strategic alignment** with enterprise-grade software framework vision
- **Updated on change**: revised when features ship, priorities move, or new work is planned

#### 🎯 **GitHub Issues Integration**

- **Feature Request Template**: [.github/ISSUE_TEMPLATE/feature-request.md](.github/ISSUE_TEMPLATE/feature-request.md)
- **Comprehensive labeling system**: priority, phase, and category labels
- **Acceptance criteria**: Each issue includes detailed technical and testing requirements
- **Cross-references**: Links between backlog document and GitHub issues

#### 🏷️ **Label System**

- **Priority Labels**: `high-priority`, `medium-priority`, `low-priority`
- **Phase Labels**: `phase-1` (0-3 months), `phase-2` (3-6 months), `phase-3` (6-12 months), `phase-4` (12+ months)
- **Category Labels**: `enhancement`, `backlog`, plus standard GitHub labels

#### 🛠️ **Batch Issue Creation**

- **Script**: `scripts/backlog/create-backlog-issues.sh`
- **Automated issue creation** from backlog items
- **Consistent formatting** and labeling
- **GitHub CLI integration** for streamlined workflow

### Implementation Phases

Phases express ordering, not calendar dates. See
[PRODUCT-BACKLOG.md](PRODUCT-BACKLOG.md) for the numbered items these lists reference.

#### **Phase 1 (Next)**: User Experience Focus

- Advanced Data Export Options (Excel, JSON, Parquet)
- Query Builder & Template System

#### **Phase 2 (Following)**: Analytics & Performance

- Enhanced Data Visualization Support
- Data Quality & Validation Framework
- Automatic Environment Configuration Detection

#### **Phase 3 (Later)**: Enterprise Features

- Real-time Data Monitoring
- Advanced Security & Audit Features
- Database Comparison & Synchronization

#### **Phase 4 (Exploratory)**: Platform Expansion

- API Integration & Webhooks
- Advanced Caching System
- Multi-Database Support
- Natural Language Query Interface
- Machine Learning Integration
- Collaborative Features

#### **Shipped**

- ✅ **Performance Monitoring MCP Tools** (v1.4.0): `get_performance_stats`,
  `get_query_performance`, `get_connection_health`
- ✅ **Query Optimization & Performance Tools** (v1.6.0): `get_index_recommendations`,
  `analyze_query_performance`, `detect_query_bottlenecks`, `get_optimization_insights`

### Backlog Management Process

1. **Feature Request**: Use GitHub issue template for new features
2. **Backlog Review**: Priorities are revisited when features ship or new work arrives, not on a fixed cadence
3. **Planning**: Phase membership is adjusted alongside those reviews
4. **Implementation**: Follow TDD process with comprehensive testing
5. **Documentation**: Update backlog status and maintain synchronization

## Development Workflow

### Bounded investigations and evidence

- Before live investigation, define the success condition, time and attempt budgets, and an
  exit or hold condition. Separate product defects from environment failures; infrastructure
  repair does not automatically expand the product task or authorize repeated attempts.
- Obtain initial independent adversarial plan review and explicit PASS before implementation,
  as required by [AGENTS.md](AGENTS.md#standing-plan-review-requirement). Re-review material
  changes to an approved plan, and review final source and actual evidence independently.
  Reuse unchanged accepted evidence without replaying unrelated investigations.
- Index private evidence by source revision, command, exit result and full log location before
  cleanup. Preserve failed attempts alongside successes; cleanup still requires the applicable
  ownership and preservation checks. Publish only non-sensitive summaries.
- Label verification as fresh, historical, skipped or untested, and distinguish implementation
  from offline checks and live validation. A historical pass or skipped job does not validate
  the current source and environment; record remaining gaps explicitly.
- Check the authorized publication route and its prerequisites early. Keep hooks intact and
  satisfy applicable checks; alternative routes require applicable authorization. General
  contributor advice does not override task-specific safeguards.
- Assess scanner findings individually against source and execution context, retaining the
  evidence and decision for each finding. Passing a severity threshold does not resolve lower
  severity findings. External classification, suppression or exceptions require specific
  authorization; prior exceptions do not cover new findings.
- Track deferred remediation and validation as separate follow-ups with acceptance criteria.
  Recording a follow-up does not authorize starting its workload.
- At substantive closeout or a meaningful pause, review what helped, what failed and where effort
  was wasted. Capture actionable lessons in the existing relevant lessons record; update
  durable WARP or CONTRIBUTING guidance only when evidence warrants a reusable rule.
  If no new lessons emerge, record a brief "no new lessons" outcome in the existing closeout
  or handoff. Trivial tasks do not require a separate retrospective.
  Link only non-sensitive evidence in public records and retain private logs under the
  preservation rules above. Keep follow-ups separately scoped.
  Material process changes follow the independent review requirements in the
  [standing AGENTS policy](AGENTS.md#standing-plan-review-requirement).

See the [2026-11-01 stabilization lessons review](docs/developer/STABILIZATION-LESSONS-20261101.md)
for the observations behind this guidance and the remaining validation limits.

### 🏗️ **Architecture-First Development Process**

**With the new modular architecture (v1.7.0+), development follows a structured approach:**

#### **1. Component-Based Development**

- **Identify the component**: Determine which lib module handles your change
  - `lib/config/` - Configuration and environment management
  - `lib/database/` - Connection handling and database operations
  - `lib/tools/` - MCP tool definitions and handlers
  - `lib/security/` - Query validation and security
  - `lib/utils/` - Shared utilities and helpers

#### **2. Modular Testing Strategy**

```bash
# Test individual components in isolation
npm run test:watch                    # Watch mode for active development
npm run test:coverage                 # Component test coverage
```

Live-database validation for database components - these are the same steps `npm test`
and CI's required `Tests` job run:

```bash
npm run test:integration:manual      # Security validation (all phases)
npm run test:integration:protocol    # Protocol validation
npm run test:integration:performance # Performance validation
```

End-to-end protocol validation:

```bash
npm run test:integration:protocol # MCP server startup + JSON-RPC handshake
```

#### **3. Development Best Practices**

- **Single Responsibility**: Each module should have one clear purpose
- **Dependency Injection**: Use constructor injection for testability
- **Error Boundaries**: Handle errors at appropriate component boundaries
- **Configuration Isolation**: Keep configuration logic in ServerConfig
- **Database Abstraction**: Use ConnectionManager for all database access

### Code Quality Standards

This project maintains high code quality through automated tooling and architectural principles:

#### **No-Compromise Quality Philosophy**

> **📊 Case Study**: For a comprehensive analysis of the challenges and outcomes of implementing
> **zero-tolerance quality standards**, see [Quality No-Compromise Case Study](docs/developer/QUALITY-NO-COMPROMISE.md).
>
> This document captures real-world metrics from the WARP project including:
>
> - **525 automated tests** with 100% pass rate enforcement (the figure captured by that case study; the
>   suite has since grown to 1,694 automated unit tests)
> - **74% code coverage** with strict quality gates
> - **3x development time** vs. 90% reduction in debugging time
> - **The five critical challenges** teams face with no-compromise quality
> - **Measurable outcomes** and lessons learned from production implementation

#### **Automated Quality Tools**

- **ESLint**: Modern flat config setup for JavaScript linting with focus on code
  quality (formatting handled by Prettier)
- **Prettier**: Authoritative code formatter handling all style concerns
  including indentation
- **Markdownlint**: Documentation formatting and consistency
- **Link Checking**: Automated dead link detection for documentation integrity
- **Vitest**: Fast, modern testing framework with coverage reporting
- **Git Hooks**: Automated pre-commit and pre-push quality checks

#### **Architecture Quality Standards**

- **Modular Design**: Clear separation of concerns across lib/ modules
- **Interface Contracts**: Consistent APIs between components
- **Error Handling**: Structured error responses throughout
- **Security By Design**: Security validation at appropriate layers
- **Performance Awareness**: Monitoring and optimization built-in

### Git Workflow Integration

The project includes automated quality gates:

#### Pre-commit Hook

- Runs ESLint to check for code quality issues
- Validates Prettier formatting
- Executes markdown linting
- Runs full test suite to ensure no regressions

#### Pre-push Hook

- All pre-commit checks plus:
- Full test suite with coverage reporting
- Comprehensive linting validation
- Ensures code meets quality standards before sharing

### Resolving Quality Check Issues

If git hooks block your commit/push:

```bash
# Fix linting issues automatically
npm run lint:fix

# Fix formatting issues
npm run format

# Fix markdown issues
npm run markdown:fix

# Then retry your git operation
git commit -m "Your message"
```

### System Maintenance and Resource Management

The project includes comprehensive system maintenance tools to manage development environment resources effectively:

#### **Process Cleanup Infrastructure**

During intensive testing sessions (like our 1,694-test unit suite), Node.js/Vitest processes can sometimes become orphaned and consume significant system resources.

The project includes tools to inspect them:

```bash
# List leftover test processes (reports only; terminate by PID with --kill)
npm run cleanup

# Alternative alias
npm run cleanup:processes

# Direct script execution (also lists only)
./scripts/cleanup-test-processes.js

# Terminate specific PIDs from that list
npm run cleanup -- --kill <pid> [<pid>...]
```

#### **Automated Integration**

- **Pre-Push Hook Integration**: the inspector runs automatically before comprehensive testing,
  and terminates nothing
- **Reports, Does Not Kill**: `npm run cleanup` and the pre-push hook only list leftover Vitest
  processes. Terminating requires naming PIDs explicitly (`npm run cleanup -- --kill <pid>`),
  because process state cannot distinguish an adopted orphan from one a service manager started
  deliberately - see the [System Maintenance Guide](docs/operations/MAINTENANCE.md)
- **Resource Monitoring**: reports current system load after the run
- **Quality Gate Protection**: surfaces overload before a test run; acting on it is a deliberate
  `--kill`

#### **Real-World Validation**

A point-in-time record from one session, kept for the scale of the problem:

- **Observed under 138% CPU load** during comprehensive test execution
- **1.8GB RAM recovered** by terminating 3 named PIDs - `npm run cleanup` on its own would have
  listed them and changed nothing
- **Integrated seamlessly** with existing quality gates

> **📋 Complete Guide**: See [System Maintenance Guide](docs/operations/MAINTENANCE.md) for comprehensive
> maintenance procedures, troubleshooting, and prevention strategies.

## ESLint and Prettier Integration

The project uses a coordinated approach:

- **ESLint focuses on code quality**: Logic errors, unused variables, best practices
- **Prettier handles formatting**: Indentation, spacing, line breaks, quotes
- **No conflicts**: ESLint's `indent` rule is disabled to prevent formatting
  conflicts

### CI/CD Pipeline

GitHub Actions workflow validates:

- Code linting (ESLint)
- Format checking (Prettier)
- Documentation linting (Markdownlint)
- Full test suite execution
- Coverage reporting with Codecov integration

## Release Process

### Overview

This project follows a structured release process with automated quality gates and
comprehensive documentation. The process ensures consistent, high-quality releases
with proper versioning, changelog maintenance, and artifact creation.

### Release Types

Follows [Semantic Versioning](https://semver.org/):

- **Patch (x.x.X)**: Bug fixes, documentation updates, dependency updates, minor improvements
- **Minor (x.X.x)**: New features, significant enhancements
- **Major (X.x.x)**: Breaking changes, major architectural changes

Dependency updates are a **patch**, matching what the classifier does with Dependabot's `deps` and
`deps-dev` prefixes (#1232). A dependency bump does change the published bytes - `package.json` ships
in the tarball with both dependency lists verbatim - but it adds no feature, so it does not earn a
minor. Do not select a minor by hand for a dependency-only window; that would disagree with the
release automation for the very same commits.

### Prerequisites

- All development work completed and merged to `main`
- Working directory clean (no uncommitted changes)
- GitHub CLI (`gh`) installed and authenticated
- All tests passing locally

### Step-by-Step Release Process

#### 1. Pre-Release Quality Verification

```bash
# Run the complete CI pipeline locally
npm run ci
```

**Expected Output**: All linting, formatting, markdown checks, and tests should pass.

#### 2. Analyze Changes and Determine Version

Review the `[Unreleased]` section in `CHANGELOG.md` to determine the appropriate version bump:

- **Security updates** (like dependency upgrades): Patch, as above
- **New features**: Minor version bump
- **Breaking changes**: Major version bump
- **Bug fixes only**: Patch version bump

#### 3. Update CHANGELOG.md

Move items from `[Unreleased]` section to a new version section:

```markdown
## [Unreleased]

## [X.Y.Z] - YYYY-MM-DD

### Security

- List security-related changes

### Added

- List new features

### Fixed

- List bug fixes

### Enhanced

- List improvements and enhancements
```

Update the version links at the bottom:

```markdown
[X.Y.Z]: https://github.com/egarcia74/warp-sql-server-mcp/compare/vPREV...vX.Y.Z
```

#### 4. Update package.json and package-lock.json Versions

Use `npm version` rather than hand-editing `package.json` - it rewrites the version in both
`package.json` and `package-lock.json` consistently, which a manual edit does not
([#1112](https://github.com/egarcia74/warp-sql-server-mcp/issues/1112)):

```bash
npm version X.Y.Z --no-git-tag-version
```

`--no-git-tag-version` suppresses the commit and tag `npm version` would otherwise create, leaving
the tag to step 5 and the commit to step 7. The tag must exist **before** the version bump lands on
`main`: `npm-publish.yml` has no `tags:` trigger - it fires on a push to `main` that touches
`package.json` and then publishes only if a tag matching the new version already exists. Tagging
after the merge means the publish fires once, finds no tag, and skips; it does not fire again on
its own - create the tag, then re-run it with `gh workflow run npm-publish.yml --ref main`.

#### 5. Create and Push Git Tag

Tag `main` at the commit being released - **not** the version-bump branch, and before that bump
lands. `package.json` catches up in step 7. This mirrors `release.yml`, whose tag step is named
"Create Git tag (without committing version bump)".

`release.yml` tags whatever ref it was dispatched on, not `main` specifically: it is
`workflow_dispatch`-only with no branch restriction, and none of its checkouts pin a `ref:`. So
`gh workflow run release.yml --ref some-branch` tags that branch's SHA and bases the version-bump PR
on it, releasing code that is not on `main`. **Always dispatch it from `main`.**

> **The tag does not determine what gets published, so the publish verifies it.**
> `npm-publish.yml` checks out the admitted main event's exact SHA, so it packs the step 7
> merge's tree - not the tagged tree. If another PR lands on `main` between step 5 and step 7, that
> code is in the tarball but in neither the tag nor the GitHub Release. This is a property of the
> automated path too: `release.yml` tags `main` and its version-bump PR merges later, leaving the
> same window.
>
> The window is not closed, but it is no longer silent. `scripts/ci/verify-publish-tree.mjs` runs
> before the publish and compares the tree against the tag: it **fails** the publish if any file
> npm packs differs by anything other than the version bump, and **reports** a difference in a file
> that is not packed. `CHANGELOG.md` is exempt - it documents the release and lands separately.
> If it fails, the version number is spent: cut a new release from the current tip rather than
> trying to republish.

```bash
git tag -a vX.Y.Z -m "Release vX.Y.Z

🔒 Security Updates:
- List security changes

✨ New Features:
- List new features

🐛 Bug Fixes:
- List bug fixes

📈 Enhancements:
- List enhancements"

git push origin vX.Y.Z
```

#### 6. Create GitHub Release

```bash
gh release create vX.Y.Z --title "Release vX.Y.Z" --notes "## vX.Y.Z - YYYY-MM-DD

### 🔒 Security Updates
- List security changes

### ✨ Added Features
- List new features

### 🐛 Bug Fixes
- List bug fixes

### 📈 Enhancements
- List enhancements

**Full Changelog**: https://github.com/egarcia74/warp-sql-server-mcp/compare/vPREV...vX.Y.Z"
```

#### 7. Land the Version Changes via Pull Request

`main` is protected and requires a reviewed pull request, so the version bump cannot be pushed
to `main` directly. Put it on a branch and merge it.

**Merging this PR is what publishes to npm.** The push to `main` touching `package.json` triggers
`npm-publish.yml`, which finds the tag from step 5 and publishes with provenance. Do not run
`npm publish` by hand - that bypasses the OIDC Sigstore attestation the release advertises.

```bash
git checkout -b chore/release/vX.Y.Z
git add CHANGELOG.md package.json package-lock.json
git commit -m "chore(release): bump version to vX.Y.Z

- Update CHANGELOG.md with vX.Y.Z release notes
- Update package.json and package-lock.json version to X.Y.Z
- Include summary of key changes"
git push -u origin chore/release/vX.Y.Z
gh pr create --base main --title "chore(release): bump version to vX.Y.Z" --fill
# Merge once required checks and review pass
```

**Note**: Pre-commit hooks run automatically and must pass. Both `package.json` and
`package-lock.json` must be staged; step 4's `npm version` command is what keeps them in step
([#1112](https://github.com/egarcia74/warp-sql-server-mcp/issues/1112)).

#### 8. Verify Release

Confirm the release was created successfully:

```bash
gh release view vX.Y.Z
git tag --list | grep vX.Y.Z
```

The tag and the Release existing does **not** mean the package shipped - step 7 only starts
`npm-publish.yml`, whose tests, tag gate, authentication or publish step can each fail. Check the
run and the registry:

```bash
gh run list --workflow=npm-publish.yml --limit 3
npm view @egarcia74/warp-sql-server-mcp version              # must report X.Y.Z
npm view @egarcia74/warp-sql-server-mcp@X.Y.Z dist.attestations
```

Do **not** use `npm audit signatures` for this. Run from a checkout it audits the installed
dependency tree - 506 packages, none of them the one being released - so it reports success no matter
what the published tarball contains. `dist.attestations` inspects that exact version in the registry
instead, and must come back non-empty. Nothing published before 1.7.21 carries an attestation
(`1.7.20`'s `dist` has `signatures` but no `attestations`), so the first release this check can pass
on is the first one published after provenance was enabled.

### Alternative: Automated Release Workflow

The project includes a GitHub Actions workflow for releases that can be manually triggered.
The preferred way to trigger it is the release script, which shows what the workflow will do
before anything is tagged:

```bash
npm run release:dry     # preview + dispatch with dry_run=true; nothing is tagged
npm run release         # preview, type the version to confirm, dispatch, watch
```

`scripts/release.mjs` (the CLI; its decision rules are the pure functions in
`scripts/lib/release-plan.mjs`) checks that `gh` is authenticated, pins every `gh` call to the
repository that remote `origin` names (`--repo owner/name`, so `GH_REPO` or `gh repo set-default`
cannot point the dispatch elsewhere), unshallows a shallow clone, fetches `origin/main` by explicit
refspec, reads tags from the remote (`git ls-remote`) so a stale local tag cannot skew the version,
warns if the local `main` is not at `origin/main` (the workflow releases `origin/main`'s HEAD, and the
preview is computed from that), and warns about open PRs - `main` must stay frozen until the
version-bump PR merges, since the publish gate below compares the tree against the tag. It
then prints `current -> next` version, the release type, the last tag, the commit count, the
commit mix by type and the subjects that decided the type, running the very same classifier
as the workflow's "Check conventional commits" step - `scripts/lib/release-plan.mjs`, mapping
listed under Behavior Notes. When no commit is of a releasing type it says so and names the
mix, which is not the same message as "no commits at all". `npm run release` proceeds
only when you type the previewed version back exactly; it dispatches with `--ref main` and two
optional inputs - `expected_sha`, the full SHA it previewed, which makes the workflow's first
step refuse if `main` has moved, and `dispatch_id`, a random id the workflow puts in its run
name - takes the run id from the URL `gh workflow run` prints (falling back to the run whose
name carries the id), watches it, then reads the version the workflow actually tagged from the remote
and prints the Release URL, the `chore/release/vX.Y.Z` bump PR and the remaining steps
(CHANGELOG heading, merge, verify on npm). The workflow still makes
the final decision on the runner. `npm run release -- --type <patch|minor|major>` overrides the
detection; `--yes` skips the prompt for non-interactive use; `--help` lists the flags.

The same dispatch by hand, or from the GitHub UI (both leave the two optional inputs
`expected_sha` and `dispatch_id` empty, which is fine - the SHA check and the run-name marker
are then simply skipped):

```bash
gh workflow run release.yml --ref main -f release_type=auto
gh run watch <run-id>
```

1. Go to:
   `https://github.com/egarcia74/warp-sql-server-mcp/actions/workflows/release.yml`
2. Click "Run workflow"
3. Fill in the three dispatch inputs:
   - **`release_type`** (required, default `auto`): `auto`, `patch`, `minor`, `major`, or `prerelease`
   - **`dry_run`** (optional, default `false`): preview the computed version and changelog without
     creating a tag, GitHub Release, or version-bump PR
   - **`create_version_pr`** (optional, default `true`): open a PR that bumps `package.json` **and**
     `package-lock.json` to the released version
4. Click "Run workflow"

**Note**: The automated workflow is currently set to `workflow_dispatch`
(manual trigger) to provide better control over releases.

#### Behavior Notes (Automation Details)

- Auto detection (when `release_type=auto`) — **the subjects that count are whatever lands on
  `main`, with merge commits skipped** (`git log --no-merges`). A squash-merge contributes one
  subject, the PR TITLE; a merge commit contributes every commit from the branch and its own
  merge subject is skipped. This repository permits both, so a release depends on the PR
  title OR on the branch commits, according to how the PR is merged:

  | Subject prefix                                                    | Release                               |
  | ----------------------------------------------------------------- | ------------------------------------- |
  | `BREAKING CHANGE` or `!:` anywhere in the subject                 | major                                 |
  | `feat:` / `feat(scope):` / `feature:`                             | minor                                 |
  | `fix:` / `fix(scope):` / `bugfix:`                                | patch                                 |
  | `docs:` / `chore:` (release‑worthy for auditability)              | patch                                 |
  | `perf:` / `refactor:` / `revert:` (incl. `Revert "…"`) / `build:` | patch                                 |
  | `test:` / `ci:` / `style:`                                        | patch                                 |
  | `deps:` / `deps-dev:` (Dependabot's own prefixes)                 | patch                                 |
  | anything else (an unprefixed subject, a malformed one, …)         | **none** — and logged as unclassified |

  A prefix has to be COMPLETE to count: `type:`, `type(scope):`, `type!:` or
  `type(scope)!:`. An unclosed scope such as `ci(release update workflow` is malformed,
  not a `ci` commit, and falls to the last row.

  The first matching row wins, so `feat!: …` is major, not minor; across a window the
  highest level any commit asks for wins. **Every recognised type releases at least a
  patch — provided the window changes something npm packs.** Since #1235 the workflow also
  intersects the window's changed paths with npm's own packlist and refuses a window that
  reaches nothing in the tarball, whatever its subjects say; so "no recognised type" is no
  longer the only non-releasing outcome. The rule lives in `scripts/lib/packed-window.mjs`
  and is reported as `Ships to npm:` by `npm run release`. On the subject side,
  `test:`, `ci:` and `style:` are included: a commit-type prefix is a label the PR
  author chooses, not a guarantee about which paths the diff touched, and the packed tree is
  not only runtime code — `docs/**/*.md`, `README.md` and `CHANGELOG.md` are all in
  `package.json`'s `files`, and `ci:`-titled PRs here routinely edit them. The asymmetry
  decides the rest: over-releasing spends a patch version, under-releasing ships the work
  nowhere and says nothing, which is the #1158 defect itself. So on the subject side alone,
  the only window that releases nothing is one whose subjects match **no type at all**, and
  that window **warns and names them** rather than looking like an empty one (#1158). There
  are now **three** non-releasing outcomes in all, and the workflow distinguishes them:
  an empty window, a window whose subjects match no type, and a window that changes nothing
  npm packs (#1235, reported as `skip_reason=no-packed-changes`). An explicit
  `release_type=patch` (or `npm run release -- --type patch`) forces a release over the **second
  and third** — it bypasses the path gate as well as the subject rules. It cannot force one over
  an **empty** window: that branch returns before the forced type is applied, because there is
  nothing new to tag.

  `deps:` and `deps-dev:` are **not** Conventional Commits types — they are what
  `.github/dependabot.yml` writes (`commit-message.prefix` / `prefix-development`), and they
  are in the table because 739 of this repository's commits carry one of them, so a window
  of nothing but dependency bumps used to compute `none` and ship nothing (#1232). Both are
  patch, `deps-dev:` included: `package.json` is always in the npm tarball and carries
  `devDependencies` verbatim, so a dev-dependency bump changes the published bytes just as a
  runtime one does. Mapping `deps-dev:` to `none` would make it a _recognised_ yet
  non-releasing type, which would silence the unclassified warning above and send a
  dependency-only window back to shipping nothing silently. Replayed over the 26 windows
  `git describe` actually produces (29 `v*` tags, 27 reachable from `main`, less `v1.2.0` which has
  no base - an earlier note said "all 30 `v*` tag windows", counting a non-`v` tag and the
  unreachable ones), these two rules change **no** past window's release level.

  These rules exist in exactly one place, `scripts/lib/release-plan.mjs`; the workflow's two
  `github-script` steps (release type, changelog grouping) both reach them through
  `scripts/ci/classify-release-commits.mjs`, and so does `npm run release`'s preview. Do not
  transcribe them into a workflow again - three transcriptions is how #1158 happened.

- Tag collision handling: If the computed tag (e.g., `vX.Y.Z`) already exists, the workflow
  automatically increments the patch version until it finds a free tag, then proceeds.
- Version bump on `main`: the `release` job never pushes the bump to `main` directly - branch
  protection forbids it - so the tag and GitHub Release are created from the unbumped commit.
  A separate `version-pr` job then runs when `create_version_pr=true` (the default): it creates
  the branch `chore/release/vX.Y.Z`, then runs
  `npm version <version> --no-git-tag-version --allow-same-version`
  so `package.json` and `package-lock.json` move together, and opens a PR against `main`. Set `create_version_pr=false` to create only the tag and Release and bump the
  version yourself later.
- Dry runs: Set `dry_run=true` to preview the computed version and changelog without creating a
  tag, GitHub Release, or version-bump PR. The run summary includes the preview.

#### Recovering main CI

CI checks for missing validation of the latest main commit every 30 minutes. This can skip
intermediate commits. A scheduled run marked `No CI required` is never release evidence.
A scheduled admission failure before any substantive validation starts may be retried automatically.
The recovery check requires exact failed-admission and skipped-job evidence, then looks back
through verified first-attempt scheduled no-ops and admission-only failures; reruns of skipped
validation cannot establish safe recovery. It runs fresh full validation only if the earlier full CI
succeeded or complete history proves none exists, and rechecks the exact tip and complete history.
Pending validation, including an older run being rerun, is not duplicated. Substantive failures, incomplete or ambiguous
evidence require manual recovery; admission failures are never release or publish evidence.
To retry a failed substantive run or validate a new tip immediately, run `gh workflow run ci.yml --ref main`.
Wait for a complete successful attempt including both test jobs, integration and the installed
CLI on Node 22.12.0. A partial rerun cannot authorize release. The release workflow checks
the latest substantive run on the exact dispatch commit before granting release permissions
and again before tagging. Dry runs still preview changes without needing successful CI.

#### Publishing to npm

Publishing is a separate workflow, `.github/workflows/npm-publish.yml`. It is **not** triggered by
the tag or the Release - it triggers on a push to `main` that touches `package.json`, which in
practice means the merge of the version-bump PR above. It can also be retried by hand with
`gh workflow run npm-publish.yml --ref main` (`workflow_dispatch`). The job guard checks the
repository, event and main ref, checks out that event SHA, and requests the `npm-publish`
environment. GitHub expression string equality ignores case, so a case-variant branch ref such as
`refs/heads/MAIN` can pass the YAML check. The required exact-main environment branch rule must
reject it.

Pushes and manual retries share one queue from admission through publication. New runs
wait for the active run to finish. GitHub allows 100 pending runs and cancels additional arrivals.
Off-main dispatches can delay the queue before admission rejects them. Older workflow
revisions may run outside this queue. Check for outstanding runs before retrying.
For an authorized retry, confirm the current main commit, its CI results, the release tag,
npm version availability and trusted publisher settings again.

The tag and npm-version gates below decide whether an admitted run publishes:

- It publishes only when a tag matching the new `package.json` version already exists, and skips if
  that version is already on npm - so a `package.json` edit that is not a release bump is a no-op.
- Read-only admission checks the exact remote tag and npm version metadata, runs
  `npm run test:unit` and waits up to 30 minutes for complete CI on the **bump** commit.
  After a timeout, verify main CI and retry the publish workflow manually. The publishing
  job rechecks main, the unchanged tag, registry and packed tree before publication.
  Check `npm trust list @egarcia74/warp-sql-server-mcp` before authorizing a release.
  If publisher settings cannot be verified, keep the release on hold.
- It authenticates with npm Trusted Publishing: the job's OIDC `id-token` is exchanged for a
  short-lived npm credential, so there is no `NPM_TOKEN` secret to rotate or to expire under a
  release (the 2.0.0 publish failed exactly that way). Before this workflow is relied upon,
  GitHub must restrict the `npm-publish` environment to the exact `main` branch (no tag patterns),
  and npm must bind this workflow's trusted publisher to that environment with no alternate
  environment-unbound entry. The YAML guard alone can be removed on another branch; remote
  settings require fresh readback. See `docs/operations/RELEASE-TOKEN-SETUP.md`. Trusted publishing
  needs npm 11.5.1+; the workflow runs on Node 24, uses its bundled npm, and fails early if
  `npm --version` is below that floor.
- It publishes with `npm publish --access public --provenance`, so each tarball carries a Sigstore
  provenance attestation binding it to the workflow run and commit that built it (trusted
  publishing generates the attestation even without the flag; the flag is kept explicit). Verify
  that exact published version's `dist.attestations` field with `npm view`; the npm package page
  shows a Provenance badge. See the command in "Verify Release" above.
- The package is published as `@egarcia74/warp-sql-server-mcp`.

If `create_version_pr=false` was used, nothing publishes to npm until a `package.json` version bump
lands on `main` by some other route.

### Post-Release Tasks

1. **Verify Artifacts**: Check that the GitHub release contains correct information
2. **Update Documentation**: Ensure any version-specific documentation is updated
3. **Notify Users**: Consider updating README badges or notifying users of significant changes
4. **Monitor**: Watch for any issues reported after the release

### Quality Gates

The release process includes several automated quality gates:

- **Pre-commit hooks**: ESLint, Prettier, Markdownlint, full test suite
- **Pre-push hooks**: All pre-commit checks plus coverage reporting
- **CI/CD Pipeline**: Multi-Node.js version testing, security audits, integration tests
- **Release Workflow**: Automated changelog generation and artifact creation

### Best Practices

1. **Always test locally** before releasing
2. **Keep CHANGELOG.md up to date** throughout development
3. **Use conventional commit messages** to help with automated changelog generation
4. **Version dependencies carefully** - security updates should be released promptly
5. **Document breaking changes clearly** in both changelog and release notes
6. **Tag before the version bump lands** - `npm-publish.yml` publishes only if the tag already
   exists when `package.json` reaches `main` (steps 5 and 7)
7. **Verify release artifacts** before announcing to users

### Troubleshooting

#### Pre-commit Hooks Fail

```bash
# Fix linting issues
npm run lint:fix

# Fix formatting issues
npm run format

# Fix markdown issues
npm run markdown:fix

# Re-run tests
npm test

# Then retry the commit
git commit -m "Your message"
```

#### GitHub CLI Authentication

```bash
# Check authentication status
gh auth status

# Login if needed
gh auth login
```

#### Release Workflow Issues

If the automated release workflow fails:

1. Check the GitHub Actions logs for specific errors
2. Ensure all environment variables are properly configured
3. Verify branch protection rules don't conflict with the workflow
4. Fall back to manual release creation using GitHub CLI

### Version History Reference

For reference, recent version history:

- **v1.2.0** (2025-08-28): Security updates, new features, bug fixes, enhancements
- **v1.1.1** (2025-08-28): Release workflow fixes, OSSF scorecard adjustments
- **v1.1.0** (2025-08-28): Enhanced release automation, workflow improvements
- **v1.0.0** (2025-08-28): Initial release with complete MCP server implementation

## Development Notes

### 🧪 Test-Driven Development (TDD) - CRITICAL PRACTICE

**🎯 This project follows strict Test-Driven Development practices. ALWAYS write tests first!**

#### TDD Workflow for New Features

**❗ MANDATORY PROCESS:**

1. **Write the Test First** (🔴 RED phase)

   ```bash
   # Create failing tests that describe the desired behavior
   npm run test:watch  # Keep this running during development
   ```

2. **Write Minimal Code** (🟢 GREEN phase)

   ```bash
   # Write just enough code to make the test pass
   # Don't worry about optimization yet
   ```

3. **Refactor and Optimize** (🟡 REFACTOR phase)

   ```bash
   # Improve code quality while keeping tests passing
   npm run test:coverage  # Verify coverage remains high
   ```

4. **Security Validation** (🔒 SECURITY phase)
   ```bash
   # Test security features for any new functionality
   # Ensure safety mechanisms can't be bypassed
   ```

#### TDD Benefits in This Project

- **🔒 Security Assurance**: Tests validate that safety mechanisms can't be bypassed
- **🛡️ Regression Prevention**: Comprehensive test suite prevents breaking changes
- **📚 Documentation**: Tests serve as living documentation of expected behavior
- **🚀 Confidence**: Deploy with confidence knowing all scenarios are tested

### Adding New MCP Tools (TDD Process)

When adding new database operations, **ALWAYS follow TDD**:

1. **Write comprehensive tests first** (following existing test patterns in
   `test/unit/database-tools-handler.test.js` for tool behaviour, `test/unit/index.test.js` for
   dispatch and `validateQuery`, and `test/unit/sql-injection-battery.test.js` for injection
   boundaries)
   - Test normal operation
   - Test error conditions
   - Test security boundaries
   - Test edge cases

2. **Add the tool definition** to the `ListToolsRequestSchema` handler
3. **Implement the corresponding method** in the `SqlServerMCP` class
4. **Add the case handler** in the `CallToolRequestSchema` switch statement
5. **Run tests continuously** during development to ensure correctness
6. **Validate security implications** - ensure new tools respect safety settings

#### Security Testing Requirements

For any new functionality that executes SQL:

```javascript
// Example: Test security validation for new tool
describe('new_tool security validation', () => {
  test('should respect read-only mode', async () => {
    // Test that tool is blocked in read-only mode if it modifies data
  });

  test('should respect destructive operations setting', async () => {
    // Test DML restrictions
  });

  test('should respect schema changes setting', async () => {
    // Test DDL restrictions
  });
});
```

### Database Compatibility

- Designed for SQL Server 2016 and later
- Uses standard INFORMATION_SCHEMA views for maximum compatibility
- System views (sys.\*) used only where necessary for advanced features

### Security Considerations

- Environment variables used for all sensitive connection details
- No hardcoded credentials or connection strings
- **Context-aware SSL/TLS encryption** with smart defaults for development vs production
- Least privilege principle recommended for database accounts
- Proper authentication method selection (SQL Server vs Windows/NTLM)

### Common Configuration Issues

- **NTLM Authentication Errors**: Ensure proper authentication method is selected based on provided credentials
- **SSL Certificate Issues**: The MCP server now automatically detects development environments and trusts certificates appropriately. For production deployments, set `SQL_SERVER_TRUST_CERT=false` explicitly.
- **Missing Environment Variables**: Check client environment, CLI home config and working-directory `.env` precedence; GUI clients may use a different home or working directory
- **First Request Delays**: Database connections are acquired lazily; MCP startup success does not prove SQL connectivity
