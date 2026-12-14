# Contributing to the Enterprise-Grade Software Framework

## Welcome Contributors

Thank you for your interest in contributing to this project! While this appears to be an MCP server for SQL
Server, you're actually contributing to **a comprehensive framework demonstrating enterprise-grade software
development practices**. Your contributions help maintain and extend a reference implementation for rigorous software
engineering.

## Philosophy

Before diving into code, please read our [**Software Engineering Manifesto**](MANIFESTO.md) to understand the principles that guide this project. Every contribution should uphold these standards:

- **Testing as a First-Class Citizen**: No code without comprehensive tests
- **Security by Design**: Security considerations in every change
- **Observability by Default**: Proper logging and monitoring for all features
- **Production Readiness**: Code that's ready for enterprise deployment

**🚀 New to this project?** Review our [Architecture Guide](docs/architecture/ARCHITECTURE.md) and choose your preferred setup:

- **[Warp Terminal Quick Start Guide](docs/user/QUICKSTART.md)** - Original 5-minute setup
- **[VS Code Quick Start Guide](docs/user/QUICKSTART-VSCODE.md)** - Complete VS Code + Warp integration

These guides will help you understand both the technical architecture and practical usage.

## Development Setup

### Prerequisites

- Node.js 22.13.0 or higher - develop on 22 or 24, the lines CI tests. The floor is 22.13
  rather than the package's 22.12 because ESLint 10 and its `@eslint/*` packages require
  `^22.13.0`; and vitest 5 does not support the odd-numbered, non-LTS releases (23, 25),
  so the suite will not run on them
- npm (comes with Node.js)
- Docker (required by the default commit workflow - see below)
- A standalone SQL Server instance (optional; the integration suite starts its own in Docker)

> **⚠️ Docker is effectively required if you install the git hooks.** `npm test` is
> `test:unit && test:integration`, and `test:integration` starts, seeds and stops a SQL Server
> container (`npm run docker:start:init` → tests → `npm run docker:stop`). The `pre-commit` hook
> installed by `npm run hooks:install` runs `npm run test`, so without a working Docker daemon the
> hook cannot pass. Contributors without Docker should run `npm run test:unit` locally and either
> skip the hook install or commit with `--no-verify`, letting CI run the full suite.

### 🧪 Test-Driven Development (TDD) - MANDATORY

**🎯 This project strictly follows Test-Driven Development. ALL new functionality must be test-driven.**

#### TDD is enforced through

- Pre-commit hooks that require passing tests
- Code review process that validates TDD practices
- CI/CD pipeline that enforces test coverage requirements
- Security testing requirements for all SQL-related functionality

### Getting Started

1. **Clone the repository**

   ```bash
   git clone <repository-url>
   cd warp-sql-server-mcp
   ```

2. **Install dependencies**

   ```bash
   npm install
   ```

3. **Install git hooks** (recommended for contributors)
   ```bash
   npm run hooks:install
   # or
   ./install-git-hooks.sh
   ```

## Development Workflow

### Investigation checklist

Use [WARP's bounded investigation guidance](WARP.md#bounded-investigations-and-evidence)
when stabilization or validation needs investigation:

1. Define success, time/attempt limits and the exit or hold condition; separate product and
   environment work.
2. Obtain the required initial independent plan PASS; re-review material plan changes.
3. Confirm publication readiness and applicable authorization while keeping hooks intact.
4. Index full private logs and failed attempts before cleanup; label verification states.
5. Review final source, evidence and individual scanner findings; record unresolved gaps.
6. Complete required checks and track deferred work separately before claiming completion.
7. At closeout or a meaningful pause, [review and capture lessons](WARP.md#bounded-investigations-and-evidence);
   update the relevant record/guidance or note "no new lessons" in the existing closeout/handoff.

### Code Quality Tools

This project uses several tools to maintain code quality:

- **ESLint**: JavaScript linting
- **Prettier**: Code formatting
- **markdownlint**: Markdown formatting
- **Vitest**: Testing framework

### Available Scripts

```bash
# Testing
npm test                    # Run all tests
npm run test:watch         # Run tests in watch mode
npm run test:coverage      # Run tests with coverage report
npm run test:ui            # Run tests with UI interface

# Linting and Formatting
npm run lint               # Check code with ESLint
npm run lint:fix           # Fix ESLint issues automatically
npm run format             # Format code with Prettier
npm run format:check       # Check if code is properly formatted
npm run markdown:lint      # Lint markdown files
npm run markdown:fix       # Fix markdown issues automatically

# Git Hooks
npm run hooks:install      # Install git hooks
npm run hooks:uninstall    # Remove git hooks

# Pre-commit checks (manual)
npm run precommit          # Run all pre-commit checks
npm run ci                 # Run all CI checks locally

# Utilities
npm run clean              # Clean build artifacts
npm run audit:fix          # Fix npm security issues
```

### Git Hooks

When you run `npm run hooks:install`, two git hooks are installed:

1. **pre-commit**: Runs before each commit
   - ESLint on staged JavaScript files
   - Prettier formatting check on staged files
   - markdownlint on staged markdown files
   - `npm run test` - the full suite: unit tests **and** the Docker-backed integration tests

2. **pre-push**: Runs before each push
   - Full test suite
   - Test coverage check
   - Security audit (`npm audit --audit-level=high`)
   - Comprehensive linting (ESLint, Prettier)
   - Markdown formatting validation
   - Dead link checking

Run `npm run links:check`, `npm run links:check:ci` and the checks that invoke them only in a
trusted worktree. Markdown links and HTTP redirects can direct requests to any destination reachable
from your machine, including internal hosts. Review changes to links before running these checks.

### Testing

This project uses Vitest for testing. Tests are located in the `test/` directory.

- **Unit tests**: Test individual functions and methods
- **Integration tests**: Test the MCP server functionality
- **Coverage**: Aim for >80% code coverage

Run tests with:

```bash
npm test                    # Single run
npm run test:watch         # Watch mode for development
npm run test:coverage      # With coverage report
```

### Code Style

The project follows these style guidelines:

- **JavaScript**: ES6 modules, 2-space indentation, single quotes
- **Prettier**: Automatic formatting with 100 character line limit
- **ESLint**: Enforces Node.js best practices
- **Markdown**: markdownlint rules with a 200 character line limit (`MD013` in `.markdownlint.json`)

### CI/CD

GitHub Actions automatically runs:

- **Tests** on Node.js 22 and 24
- **Linting** with ESLint, Prettier, and markdownlint
- **Security audit** with npm audit
- **Coverage reporting** with Codecov (when configured)

## 🔒 Safety Testing Requirements (CRITICAL)

### Security Testing for Contributors

**⚠️ ALL SQL-related functionality MUST include comprehensive safety tests.**

#### Mandatory Safety Test Categories

For any new MCP tool or functionality that interacts with the database:

1. **Read-Only Mode Testing**

   ```javascript
   describe('new_tool read-only mode', () => {
     beforeEach(() => {
       // Set up read-only mode
       process.env.SQL_SERVER_READ_ONLY = 'true';
       process.env.SQL_SERVER_ALLOW_DESTRUCTIVE_OPERATIONS = 'false';
       process.env.SQL_SERVER_ALLOW_SCHEMA_CHANGES = 'false';
     });

     test('should allow SELECT operations', async () => {
       // Test that SELECT operations work
     });

     test('should block non-SELECT operations', async () => {
       // Test that INSERT/UPDATE/DELETE/CREATE/etc are blocked
       // Must return proper error message explaining the restriction
     });
   });
   ```

2. **Destructive Operations Testing**

   ```javascript
   describe('new_tool destructive operations', () => {
     test('should respect destructive operations setting', async () => {
       // Test with SQL_SERVER_ALLOW_DESTRUCTIVE_OPERATIONS=false
       // Ensure DML operations are blocked
     });

     test('should allow DML when enabled', async () => {
       // Test with SQL_SERVER_ALLOW_DESTRUCTIVE_OPERATIONS=true
       // Ensure DML operations work
     });
   });
   ```

3. **Schema Changes Testing**

   ```javascript
   describe('new_tool schema changes', () => {
     test('should respect schema changes setting', async () => {
       // Test with SQL_SERVER_ALLOW_SCHEMA_CHANGES=false
       // Ensure DDL operations are blocked
     });

     test('should allow DDL when enabled', async () => {
       // Test with SQL_SERVER_ALLOW_SCHEMA_CHANGES=true
       // Ensure DDL operations work
     });
   });
   ```

4. **Error Message Testing**
   ```javascript
   describe('new_tool error messages', () => {
     test('should provide clear security error messages', async () => {
       // Verify error messages explain:
       // - What was blocked
       // - Why it was blocked
       // - How to enable the functionality if needed
     });
   });
   ```

#### Safety Testing Checklist

Before submitting a PR with SQL functionality:

- [ ] **Read-only mode tests** - Verify tool respects read-only restrictions
- [ ] **DML restriction tests** - Test destructive operations controls
- [ ] **DDL restriction tests** - Test schema change controls
- [ ] **Error message validation** - Ensure clear, helpful error messages
- [ ] **Security bypass testing** - Attempt to circumvent security (must fail)
- [ ] **Edge case testing** - Test unusual SQL patterns and edge cases
- [ ] **Multi-statement testing** - Ensure multi-statement SQL is properly validated
- [ ] **Configuration matrix testing** - Test all security configuration combinations

### 🧪 TDD Workflow for Safety Features

#### Step-by-Step Safety TDD Process

1. **Write Security Tests First** (🔴 RED Phase)

   ```bash
   # Start with failing security tests
   npm run test:watch  # Keep running during development
   ```

2. **Implement Basic Functionality** (🟢 GREEN Phase)

   ```bash
   # Write minimal code to make security tests pass
   # Security validation should be implemented FIRST
   ```

3. **Add Feature Logic** (🟡 REFACTOR Phase)

   ```bash
   # Add the actual functionality while keeping security tests passing
   ```

4. **Comprehensive Testing** (🔒 SECURITY Phase)
   ```bash
   # Add edge cases, error conditions, and bypass attempts
   npm run test:coverage  # Verify coverage includes security paths
   ```

#### Security Test Examples

**Query Validation Testing:**

```javascript
test('validateQuery should block dangerous patterns', () => {
  const server = new SqlServerMCP();

  // Test various dangerous patterns
  const dangerousQueries = [
    'DROP TABLE Users',
    "INSERT INTO Users VALUES (1, 'test')",
    'DELETE FROM Users WHERE id = 1',
    "UPDATE Users SET name = 'hacked'",
    "EXEC xp_cmdshell 'dir'",
    'CREATE TABLE malicious (id int)'
  ];

  dangerousQueries.forEach(query => {
    const result = server.validateQuery(query);
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain('blocked');
  });
});
```

**Multi-Configuration Testing:**

```javascript
const securityConfigs = [
  { readOnly: true, destructive: false, schema: false }, // Maximum security
  { readOnly: false, destructive: true, schema: false }, // Data analysis
  { readOnly: false, destructive: true, schema: true } // Full development
];

securityConfigs.forEach(config => {
  describe(`Security config: RO=${config.readOnly}, DML=${config.destructive}, DDL=${config.schema}`, () => {
    // Test each configuration thoroughly
  });
});
```

### Safety Testing Resources

- **Existing Tests**: See `test/unit/sql-injection-battery.test.js` (the authoritative behavioral
  guard), plus `test/unit/mcp-security.test.js`, `test/unit/sql-batch-guard.test.js` and
  `test/unit/where-clause-guard.test.js` for security test examples
- **Test Patterns**: Follow established patterns for validateQuery testing
- **Security Documentation**: Review `docs/architecture/SECURITY.md` for the threat model, and
  `.github/SECURITY.md` for the reporting policy and supported versions
- **Mock Data**: Use existing mock data and patterns for consistency

## Making Changes

1. **Create a feature branch**

   ```bash
   git checkout -b feature/your-feature-name
   ```

2. **Make your changes (TDD Process)**
   - **STEP 1**: Write comprehensive safety tests FIRST
   - **STEP 2**: Write tests for functionality
   - **STEP 3**: Implement security validation
   - **STEP 4**: Implement core functionality
   - **STEP 5**: Update documentation as needed - new docs go under `docs/user`, `docs/developer`,
     `docs/operations`, `docs/architecture` or `docs/reference` (see [docs/README.md](docs/README.md));
     start from [docs/TEMPLATE.md](docs/TEMPLATE.md)
   - **STEP 6**: Follow the existing code style

3. **Test locally**

   ```bash
   npm run ci  # Run all checks locally
   ```

4. **Commit your changes**

   ```bash
   git add .
   git commit -m "feat: description of your changes"
   ```

   The pre-commit hook will automatically run checks.

   **If the pre-commit hook blocks your commit:**

   ```bash
   # Fix formatting issues automatically
   npm run format

   # Fix linting issues automatically
   npm run lint:fix

   # Fix markdown issues automatically
   npm run markdown:fix

   # Then retry the commit
   git commit -m "your commit message"
   ```

5. **Push and create a Pull Request**
   ```bash
   git push origin feature/your-feature-name
   ```

## Commit Message Format

Follow conventional commits format:

- `feat:` New features
- `fix:` Bug fixes
- `docs:` Documentation changes
- `style:` Code style changes (formatting, etc.)
- `refactor:` Code refactoring
- `perf:` Performance improvements
- `test:` Adding or updating tests
- `build:` Build, packaging or dependency-manifest changes
- `ci:` CI/workflow changes
- `revert:` Reverting an earlier change
- `chore:` Maintenance tasks

### Which subjects the release reads

The release workflow classifies the commit subjects that land on `main`, skipping merge
commits (`git log --no-merges`). Which subjects those are depends on how your PR is merged,
and this repository allows both:

- **Squash-merge** produces one commit named after the **PR title**, so the PR title is what
  drives the release and your branch messages are not read.
- **Merge commit** keeps every commit from your branch and the merge subject itself is
  skipped, so **each of your branch commits** is classified and the PR title is not read at
  all. PRs #1231 and #1233 were merged this way.

So title the PR properly _and_ keep branch subjects conventional — whichever way it is
merged, something you wrote has to carry the type:

- `feat:` / `feature:` → minor release
- `fix:` / `bugfix:`, `docs:`, `chore:`, `perf:`, `refactor:`, `revert:`, `build:`,
  `test:`, `ci:`, `style:` → patch release
- `deps:` / `deps-dev:` (Dependabot writes these; see below) → patch release
- `BREAKING CHANGE` or `!:` anywhere in a classified subject (e.g. `feat!:`) → major release
- anything else → release nothing, and the release run warns that the subject matched no type

Every recognised type releases at least a patch, `test:`, `ci:` and `style:` included - but a
recognised type is no longer sufficient on its own: the workflow also refuses a window that changes
nothing npm packs, whatever its subjects say (#1235). The
prefix you pick is a label, not a promise about which files your PR touched, and plenty of
the published tarball is documentation — `docs/**/*.md`, `README.md` and `CHANGELOG.md` are
all packed, and `ci:`-titled PRs here routinely edit them. Over-releasing costs a patch
version; under-releasing ships your work nowhere and says nothing.

`deps:` and `deps-dev:` are not Conventional Commits types — they are the prefixes
`.github/dependabot.yml` gives Dependabot's PRs, and they are classified so that a release
window of nothing but dependency bumps does not ship nothing (#1232). Both are patch,
`deps-dev:` included: `package.json` is always in the npm tarball and carries
`devDependencies` verbatim, so a dev-dependency bump changes the published bytes too. You
do not need to write these prefixes yourself; use `chore:` or `build:` for a hand-written
dependency change.

A scope is fine everywhere (`feat(cli): …`). The only subject that releases nothing is
one that matches no type at all, so make sure whichever one gets classified carries a
type. The mapping lives in `scripts/lib/release-plan.mjs`; see WARP.md's Release Process
for the full table.

Example:

```text
feat: add new database connection tool

- Add support for custom connection strings
- Include connection pooling options
- Update tests and documentation
```

### Keep doc-only changes in their own commit

When a change touches **only** documentation — `docs/**`, `README.md`, `CONTRIBUTING.md`,
`WARP.md` — give it its own `docs:` commit rather than folding it into a neighbouring code or
infra commit.

This is a convention, not a correctness gate, and it is worth being precise about what it does
and does not buy. It does **not** change the release type: `docs:`, `ci:` and `fix:` all
classify as patch, so a doc edit riding inside a `ci:` commit still releases the same version.
As the section above says, the prefix is a label rather than a promise about which files a PR
touched, and `ci:`-titled PRs here routinely edit documentation.

What it buys is a legible changelog and a reviewable diff. A doc rewrite buried in a `feat:`
commit is filed under Added, where nobody looking for it will find it, and it pads a diff whose
reviewer is there for the code. Splitting costs one extra commit.

Two things this deliberately does not ask for:

- **Not a separate PR.** A PR that changes code and updates the docs describing that code is
  the right shape — the docs should land with the behaviour they describe. Separate _commits_
  inside that PR, not separate PRs.
- **Still not enforced by CI, and it still affects the release type.** #1235 has shipped: the
  release workflow now classifies a window by the paths it touches as well as by subject prefixes,
  and refuses to release one that changes nothing npm packs. But the path gate aggregates paths
  across the **whole window** and never associates a path with the subject of the commit that
  changed it — so it decides _whether_ a release happens, not _which level_. Packed
  documentation (`README.md`, `docs/**/*.md`, `CHANGELOG.md`) still ships, so a `feat:` commit
  containing only a packed doc edit still computes a **minor**, and splitting that edit into its
  own `docs:` commit still makes it a patch. The convention keeps its release-type rationale;
  what #1235 removed is the separate risk of a window that classifies cleanly and ships nothing.

## Getting Help

- Check existing issues: [GitHub Issues](https://github.com/egarcia74/warp-sql-server-mcp/issues)
- Ask questions: [Question Template](https://github.com/egarcia74/warp-sql-server-mcp/issues/new?template=question.yml)
- Read the documentation in `README.md` and `WARP.md`
- Look at the test files for usage examples

Thank you for contributing! 🚀
