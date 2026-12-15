[Home](../README.md) · [Português brasileiro](setup.pt-BR.md)

# Install and use Ultra Tester QA with Codex or Claude Code

Start with a local browser run. Add the project skill for guided QA. Enable model calls only when you want planning or a review. You can use either assistant or both.

## 1. Install v0.6.0 in your project

Use Node.js 24, npm and a trusted working directory on Windows or Linux. macOS is experimental. Run the commands in PowerShell or Bash. If you already built this repository using the README, skip installation and skill copying. Use `node dist/cli.js` instead of `npx --no-install ultra-qa` below.

Open the directory containing your own package.json. For a non-Node project, create a separate QA directory and run `npm init -y` there. If your app already pins a different Playwright version, use that separate directory to avoid changing it.

```sh
node --version
npm --version
node -e "require('node:fs').accessSync('package.json');console.log(process.cwd())"
```

Download the [release archive](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/releases/download/v0.6.0/ultra-tester-qa-0.6.0.tgz) into that directory. Use the command below to verify the archive before installing. Also save [SHA256SUMS](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/releases/download/v0.6.0/SHA256SUMS) in the same directory.

```sh
node -e "const f=require('node:fs'),h=require('node:crypto').createHash('sha256').update(f.readFileSync('ultra-tester-qa-0.6.0.tgz')).digest('hex');if(h!==f.readFileSync('SHA256SUMS','utf8').match(/^([a-fA-F0-9]{64})\s+\*?ultra-tester-qa-0\.6\.0\.tgz\s*$/m)?.[1]?.toLowerCase())throw Error('SHA-256 mismatch');console.log('SHA-256 OK')"
```

```sh
npm install --prefix . -D ./ultra-tester-qa-0.6.0.tgz @playwright/test@1.66.0
npx --no-install playwright install chromium --only-shell
npx --no-install ultra-qa doctor
npx --no-install ultra-qa test --project node_modules/ultra-tester-qa/example --mode ultra
```

Expect `executable: true` and a PASSED report covering 3/3 signup checks. The file dependency needs the archive at the same relative path for future clean installs. Download and verify it before npm ci in CI. Keep .ultra-qa/ in .gitignore and outside public web roots.

## 2. Connect a project skill

Open your assistant in the directory where you copy the skill. Review SKILL.md first. The copy commands refuse to overwrite existing files. Restart the session after copying. When using a separate QA directory, open it as the workspace and pass the app path or URL.

### Codex

For the ten skills, use the plugin installation in the [v0.6.0 guide](v0.6-development.md). The instructions below install only the legacy skill.

Install and sign in to [Codex](https://developers.openai.com/codex/cli/). Copy the [project skill](https://developers.openai.com/codex/skills/).

```sh
node -e "const fs=require('node:fs'),p='.agents/skills/ultra-tester-qa';fs.mkdirSync(p,{recursive:true});fs.copyFileSync('node_modules/ultra-tester-qa/'+p+'/SKILL.md',p+'/SKILL.md',fs.constants.COPYFILE_EXCL)"
```

Paste this in the assistant, outside the terminal shell.

```text
$ultra-tester-qa Scan my trusted app at http://127.0.0.1:5173/ and run Standard with at most 3 pages. Report coverage, evidence IDs and blockers. No edits or external screenshot review.
```

Optional live check for the underlying CLI. This contacts your configured model and may incur charges.

```sh
codex --version
npx --no-install ultra-qa doctor --agents codex
```

### Claude Code

For the ten skills, load the plugin using the [v0.6.0 guide](v0.6-development.md). The instructions below install only the legacy skill.

Install and sign in to [Claude Code](https://code.claude.com/docs/en/setup). Copy the [project skill](https://code.claude.com/docs/en/skills).

```sh
node -e "const fs=require('node:fs'),p='.claude/skills/ultra-tester-qa';fs.mkdirSync(p,{recursive:true});fs.copyFileSync('node_modules/ultra-tester-qa/'+p+'/SKILL.md',p+'/SKILL.md',fs.constants.COPYFILE_EXCL)"
```

Paste this in the assistant, outside the terminal shell.

```text
/ultra-tester-qa Scan my trusted app at http://127.0.0.1:5173/ and run Standard with at most 3 pages. Report coverage, evidence IDs and blockers. No edits or external screenshot review.
```

Optional live check for the underlying CLI. This contacts your configured model and may incur charges.

```sh
claude --version
npx --no-install ultra-qa doctor --agents claude
```

Replace the sample URL with your running app before sending the prompt. A skill guides the parent assistant, which can receive context and tool output. The CLI starts additional model sessions only with explicit provider flags. Keep credentials in the provider’s own authentication flow.

## 3. Choose a target and run a baseline

**Running app.** Start the development server yourself. Use a trusted local HTTP URL with an explicit port, synthetic data and safe GET routes. Page scripts run even during URL discovery. Replace the example port throughout.

```sh
npx --no-install ultra-qa scan --url http://127.0.0.1:5173/ --max-pages 3
npx --no-install ultra-qa test --url http://127.0.0.1:5173/ --max-pages 3 --mode standard
npx --no-install ultra-qa test --url http://127.0.0.1:5173/ --max-pages 3 --mode ultra --visual local
```

**Static HTML.** Replace ./site with the directory containing your HTML. No test files are required. Standard runs the functional round. Ultra adds edge cases and verification. Local visual mode saves 1280×800 and 375×812 captures in Ultra.

```sh
npx --no-install ultra-qa scan --project ./site
npx --no-install ultra-qa test --project ./site --auto --mode ultra --visual local
```

**Existing Playwright suites.** Review the [sample configuration](../example/ultra-qa.config.json) and its three suite files. Map flow IDs to your own assertions, then run `npx --no-install ultra-qa test --project ./site --mode ultra`. Only execute reviewed code. `--auto` selects discovery instead of configured suites.

## 4. Add planning and visual review

Pick one line. Start with one worker. Increase to two or three to distribute eligible flows. Planners receive numeric counts and hashed identifiers. Ultra adds a separate review of structured evidence. A failed provider check never switches accounts automatically.

```sh
npx --no-install ultra-qa test --project ./site --auto --mode ultra --workers 1 --agents codex --visual local
npx --no-install ultra-qa test --project ./site --auto --mode ultra --workers 1 --agents claude --visual local
```

For a running app replace `--project ./site` with `--url http://127.0.0.1:5173/`. Only after approval to transmit every visible element, replace `--visual local` with `--visual codex` or `--visual claude`. Mask sensitive elements with `data-qa-private`. Avoid real personal data.

## 5. Read the evidence

Replace UUID with the test ID. Run from the original directory. For configured suites add `--project ./site` pointing to the suite root. For automatic runs use the caller directory.

```sh
npx --no-install ultra-qa report --run UUID --format markdown
npx --no-install ultra-qa report --run UUID --format json
```

Read .ultra-qa/runs/UUID/report.md and report.json. For tests, exit 0 means the measured checks passed, 1 indicates an observed failure and 2 indicates incomplete coverage or an operational error. Check tested/total, failed evidence IDs, skipped checks and reviewer limitations. Verify gameplay, permissions and persistence separately.

## 6. Audit, approve and retest

Use a trusted source directory and an optional authorized notes folder. Omit --vault if the documentation lives in the project. Without --url the runtime remains unverified. Read audit.md and audit.json. Confirm the role and actual outcome before requesting a change.

```sh
npx --no-install ultra-qa audit --project ./app --vault ./notes --focus marketplace --url http://127.0.0.1:5173/
```

After owner approval, repeat the same command with `--run UUID --approve-gap AREA_ID` to generate plan.md. Use the original audit ID and area ID. After implementation repeat with `--run UUID` alone and compare the original outcomes. If scope changes, re-audit and confirm again.

For clipped labels or oversized containers in static HTML, preview in memory on a disposable copy. Inspect comparison.md and the screenshots.

```sh
npx --no-install ultra-qa improve --project ./site --preview
```

Only after a PREVIEW_READY result and explicit permission to write, use the preview ID below. Keep the original directory and source unchanged until resume. Inspect the diff and original.html.bak before deployment.

```sh
npx --no-install ultra-qa resume --project ./site --run UUID --apply
npx --no-install ultra-qa test --project ./site --auto --mode ultra --visual local
```

## 7. Troubleshooting and removal

- **Skill missing** — Check the project root, the copied SKILL.md and the session restart. EEXIST protects an earlier copy. Compare versions before replacing it.
- **Browser blocked** — Repeat the Chromium install and doctor in the same account.
- **Agent unavailable** — Check PATH, login, quota and model access. For Claude Code, see [model selection and Windows permissions](claude-code.md). Browser checks work without --agents.
- **Remove** — Remove only your copied skill folders, run `npm uninstall --prefix . ultra-tester-qa` and restart the assistant. Retain shared Playwright dependencies. Review local reports before sharing or deleting them.

[CLI](guide.md) · [Security](../SECURITY.md) · [Gallery](gallery/README.md)
