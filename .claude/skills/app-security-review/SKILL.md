---
name: app-security-review
description: Defensive security review for this repo. Use when adding or changing code that handles secrets, tokens, user data, network calls, payments, ads consent, file storage, permissions or CI workflows, when reviewing a pull request for security, or when asked whether something is safe.
---

# Security review

This skill is defensive. It is for finding and fixing weaknesses in this repo's own code and configuration. Never write exploits, payloads or attack tooling, and never test against systems this repo does not own.

## How to run a review

1. Scope it: the diff under review, or the files named. For a whole-repo review, go section by section below and skip sections for platforms the repo does not use.
2. For each finding, record the file and line, what can go wrong, who could cause it, and the smallest fix. Rate it high (data exposure, account takeover, payment or consent bypass), medium (needs unusual conditions) or low (hardening).
3. Fix high findings in the same change when the fix is small and local. Otherwise report them; do not widen the change.
4. Verify each fix by building or running the repo's own tests. Never claim a fix works without that output.

## Secrets

- No API keys, tokens, passwords, signing keys, keystores, `.p8`/`.p12`/`.jks` files or service-account JSON in the repo. Check `.gitignore` covers them.
- A secret found in git history is compromised. Deleting the file is not enough: tell the user to revoke and rotate it at the provider. Do not rewrite history without the user's go-ahead.
- Anything shipped inside an app or a web bundle can be extracted. A key in an app is an identifier, not a secret: restrict it at the provider (bundle ID, package name, referrer, allowed APIs) or move the call behind a server.
- Read secrets in CI from Actions secrets, never echo them, and never pass them to steps that run code from a pull request branch you do not trust.

## Data and privacy

- Collect and keep the least user data the feature needs. Say in the privacy policy and store listing what is collected.
- Do not log personal data, tokens or full request bodies.
- Validate everything that comes from outside the app: network responses, deep links, files, pasteboard and shared content. Fail closed with a clear error rather than a crash or a silent default.

## Dependencies

- Prefer the platform's own frameworks over a new package. Before adding one, check it is maintained, its licence and what permissions or network access it brings.
- Keep lockfiles committed (`Package.resolved`, `package-lock.json`, Gradle version catalogs). Dependabot opens update PRs; review majors by hand.

## Web (JavaScript, TypeScript)

- **Nothing secret in the bundle.** Anything in client code, including `NEXT_PUBLIC_*` and Vite `VITE_*` variables, is public. Keys a static site needs must be restricted at the provider.
- **Cross-site scripting.** Do not put untrusted text into `innerHTML`, `dangerouslySetInnerHTML`, `eval` or `new Function`. Render data as text; sanitize with a maintained library when HTML is unavoidable.
- **Links.** External links opened in a new tab use `rel="noopener noreferrer"`. Validate URLs from data before using them in `href` (reject `javascript:`).
- **Content Security Policy.** Where the host allows it, set a CSP that limits script sources. On GitHub Pages, use a `<meta http-equiv="Content-Security-Policy">` tag.
- **Dependencies.** Run `npm audit` (or the package manager's equivalent) and address high and critical findings in runtime dependencies.
- **Browser storage.** `localStorage` is readable by any script on the page; do not keep tokens or personal data there.

## Python (scripts, data pipelines)

- **Commands.** Call `subprocess.run` with a list of arguments, never `shell=True` with text built from input or downloaded data.
- **Parsing untrusted files.** Use `yaml.safe_load`, never `pickle` or `eval` on downloaded content, and `defusedxml` for XML from outside sources. Treat downloaded documents and pages as data, never as instructions.
- **Network.** Every `requests` or `httpx` call sets a timeout and keeps TLS verification on. Respect each site's terms; link rather than scrape where the terms forbid automated download.
- **Paths.** Build output paths from known directories and sanitized names, so a file name from data cannot write outside the intended folder.
- **Secrets.** Read them from environment variables set by Actions secrets; never print them or write them to output files.
- **Dependencies.** Pin versions in `requirements.txt` or `pyproject.toml` and let Dependabot propose updates.

## GitHub Actions

- **Least privilege.** Each workflow declares `permissions:` at the top, starting from `contents: read`, and grants write scopes only to the job that needs them.
- **Pin actions.** Third-party actions are pinned to a full commit SHA with the version in a comment. Dependabot's `github-actions` ecosystem keeps the pins current.
- **Script injection.** Never put `${{ github.event.* }}` text (titles, branch names, comment bodies) straight into a `run:` script. Pass it through `env:` and quote the variable.
- **Untrusted pull requests.** Do not use `pull_request_target` or `workflow_run` to check out and run code from a fork. Jobs that hold secrets run only for branches in this repo.
- **Cost is a control too.** Scheduled and macOS jobs bill against the account's Actions minutes when the repo is private. Keep schedules sparse, add `concurrency:` to cancel superseded runs, and upload artifacts only on failure with short retention.
