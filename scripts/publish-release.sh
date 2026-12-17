#!/usr/bin/env bash
#
# publish-release.sh — idempotent release orchestration script for dsh-workplan (T4 deliverable)
# ============================================================================
# What it does: one repeatable command covering both "push source + tag to GitHub" and "publish to the index source
# (the official npm registry)". The default release channel is the repo's own CI pipeline
# .github/workflows/release.yml (pushing a tag automatically runs build→test→GitHub Release→
# npm publish; if the Release already exists, --clobber overwrites it, so it is naturally idempotent); this script handles the local
# orchestration: sync the version in four places → check/test → commit, tag, push → poll CI and both endpoints
# until results are verifiable. Only with --local does it fall back to direct local publishing (the full release.sh chain).
#
# Why CI by default instead of direct local publish: the local release.sh chain also runs gh release
# create + npm publish itself; if a tag is also pushed, CI's release job publishes again,
# npm errors on the existing version, and CI turns red. There can be only one publisher; CI's
# credentials (GITHUB_TOKEN / NPM_TOKEN secrets and npm --provenance) are already configured
# in the repo (verified in T2), so CI is the default publisher.
#
# Usage (run from the plugins/dsh-workplan/ repository root):
#   ./scripts/publish-release.sh --version 3.0.5 --summary "one-line summary" --yes
#   ./scripts/publish-release.sh --version 3.0.5 --dry-run        # dry run
#   ./scripts/publish-release.sh --version 3.0.5 --local --dry-run # local direct-publish mode dry run
#   ./scripts/publish-release.sh --version 3.0.5 --phase verify   # post-verification only
#
# Idempotency (safe to repeat, A2):
#   - version already matches target → skip version sync;
#   - after committing, the worktree is clean and the tag exists on the remote → skip commit/tag/push;
#   - GitHub Release already exists → do not create it again (CI's --clobber overwrites assets);
#   - the version already exists on npm and dist-tags.latest points to it → verification passes and exits 0.
#
# Credentials (quality requirement 1: never hardcode any key/token):
#   This script never reads or prints any token. Push uses git/SSH (ssh-agent or the system keychain),
#   GitHub queries use the gh CLI login state, npm verification uses the npm CLI login state;
#   NPM_TOKEN/GITHUB_TOKEN for CI are injected by GitHub Secrets; this script only references
#   environment variable names without assigning them. Optional env vars: GH_TOKEN (non-interactive gh),
#   NODE_AUTH_TOKEN (needed by npm publish in --local mode).
#
# Error handling (quality requirement 2): set -euo pipefail + explicit checks at each step; any failure exits
# non-zero immediately and prints the failing step, never continuing with half-done work.
# ============================================================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
GH_REPO="abbaababa/dsh-workplan"
NPM_PKG="dsh-workplan"

VERSION=""
SUMMARY=""
DRY_RUN=0
ASSUME_YES=0
LOCAL_MODE=0
PHASE="all"
CI_TIMEOUT_MINUTES="${CI_TIMEOUT_MINUTES:-15}"

log()  { printf '[publish] %s\n' "$*"; }
warn() { printf '[publish][warning] %s\n' "$*" >&2; }
die()  { printf '[publish][error] %s\n' "$*" >&2; exit 1; }

usage() { sed -n '2,40p' "$0" | sed 's/^# \{0,1\}//'; }

# Unified execution entry: dry-run only prints
run() {
  if [[ $DRY_RUN -eq 1 ]]; then
    log "[dry-run] would run: $*"
  else
    log "Running: $*"
    "$@"
  fi
}

# ---------- Argument parsing ----------
while [[ $# -gt 0 ]]; do
  case "$1" in
    --version)  [[ $# -ge 2 ]] || die "--version requires an argument"; VERSION="$2"; shift 2 ;;
    --summary)  [[ $# -ge 2 ]] || die "--summary requires an argument"; SUMMARY="$2"; shift 2 ;;
    --dry-run)  DRY_RUN=1; shift ;;
    --yes|-y)   ASSUME_YES=1; shift ;;
    --local)    LOCAL_MODE=1; shift ;;
    --phase)    [[ $# -ge 2 ]] || die "--phase requires an argument"; PHASE="$2"; shift 2 ;;
    --help|-h)  usage; exit 0 ;;
    *)          die "Unknown argument: $1 (see --help for usage)" ;;
  esac
done

[[ -n $VERSION ]] || die "Missing --version. Example: ./scripts/publish-release.sh --version 3.0.5 --dry-run"
[[ $VERSION =~ ^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$ ]] || die "Invalid version format: '$VERSION'"
case "$PHASE" in all|prepare|push|verify) ;; *) die "--phase must be one of all|prepare|push|verify" ;; esac

TAG="v$VERSION"
SUMMARY="${SUMMARY:-release $TAG}"
cd "$REPO_ROOT"
git rev-parse --show-toplevel >/dev/null 2>&1 || die "Must be run from inside the dsh-workplan repository root"

BRANCH="$(git rev-parse --abbrev-ref HEAD)"
log "Repository: $REPO_ROOT  Branch: $BRANCH  Target version: $VERSION  Mode: $( [[ $DRY_RUN -eq 1 ]] && echo dry-run || echo release )  Channel: $( [[ $LOCAL_MODE -eq 1 ]] && echo 'local direct (release.sh)' || echo 'CI (release.yml)' )"

# ---------- Shared helpers ----------
tool_ok() { command -v "$1" >/dev/null 2>&1; }

# Does the remote already have this tag? (idempotency guard)
remote_has_tag() {
  git ls-remote --tags origin "$TAG" 2>/dev/null | grep -q "refs/tags/$TAG"
}

# Has this version been published to npm and is it latest? (idempotency guard)
npm_done() {
  tool_ok npm || return 1
  local v
  v="$(npm view "$NPM_PKG@latest" version 2>/dev/null)" || return 1
  [[ $v == "$VERSION" ]]
}

# Does a GitHub Release already exist? (idempotency guard)
gh_release_done() {
  tool_ok gh || return 1
  gh release view "$TAG" --repo "$GH_REPO" >/dev/null 2>&1
}

# ---------- Preflight ----------
preflight() {
  log "── Preflight ──"
  for c in git node npm; do tool_ok "$c" || die "Command not found: $c"; done
  if [[ $LOCAL_MODE -eq 0 ]]; then
    if [[ $DRY_RUN -eq 0 ]]; then tool_ok gh || die "CI mode requires the gh CLI for release verification"; fi
  fi
  [[ $DRY_RUN -eq 1 ]] || gh auth status >/dev/null 2>&1 || die "gh is not logged in (gh auth login)"
  # For sensitive operations, only check whether credentials exist / login state; never read or print secrets (quality requirement 1)
  if [[ $DRY_RUN -eq 0 ]]; then
    npm whoami >/dev/null 2>&1 || warn "npm is not logged in: the verify phase cannot verify locally (CI is unaffected)"
  fi
  # Target version must not duplicate an already published version (unless both endpoints already published = idempotent fast path)
  if [[ $DRY_RUN -eq 0 ]] && npm_done && gh_release_done; then
    log "npm latest and GitHub Release are both already ${VERSION}: release already completed, idempotent exit ✓"
    exit 0
  fi
  if [[ $DRY_RUN -eq 0 ]] && tool_ok npm && [[ -n $(npm view "$NPM_PKG@$VERSION" version 2>/dev/null) ]]; then
    if ! npm_done; then
      die "$VERSION already exists on npm but is not latest: version conflict, choose a new unused version number"
    fi
  fi
  log "Preflight passed ✓"
}

# ---------- prepare: sync version in four places + check/test + commit (idempotent) ----------
do_prepare() {
  log "── prepare: version sync and local checks ──"
  local cur
  cur="$(node -p "require('./package.json').version")"
  if [[ $cur == "$VERSION" ]]; then
    log "package.json is already ${VERSION}, skipping version sync (idempotent)"
  else
    # Version sync logic stays in step with release.sh step ② (including the single-line check in src/host.ts to prevent accidental edits)
    if [[ $DRY_RUN -eq 1 ]]; then
      log "[dry-run] would run: npm version $VERSION --no-git-tag-version"
      log "[dry-run] would run: sed to update src/host.ts meta.version → $VERSION"
      log "[dry-run] would insert at the top of CHANGELOG.md: ## $VERSION — $(date +%F)"
      log "[dry-run] would sync the trilingual README badges and tests/fixtures/tool-surface.json → $VERSION"
      log "[dry-run] would run: version sync (npm version/sed/CHANGELOG/README/tool-surface)"
    else
      npm version "$VERSION" --no-git-tag-version
      local cnt
      cnt="$(grep -cE "^[[:space:]]*version: '[^']*',[[:space:]]*$" src/host.ts || true)"
      [[ $cnt == 1 ]] || die "src/host.ts has $cnt version lines (expected 1), aborting"
      if sed --version >/dev/null 2>&1; then
        sed -i -E "s/^([[:space:]]*)version: '[^']*',[[:space:]]*$/\1version: '$VERSION',/" src/host.ts
      else
        sed -i '' -E "s/^([[:space:]]*)version: '[^']*',[[:space:]]*$/\1version: '$VERSION',/" src/host.ts
      fi
      grep -qE "^[[:space:]]*version: '$VERSION'," src/host.ts || die "src/host.ts version write verification failed"
      local cur_esc tmp
      cur_esc="$(printf '%s' "$cur" | sed 's/\./\\./g')"
      if sed --version >/dev/null 2>&1; then
        sed -i -E "s/version-$cur_esc-blue\.svg/version-$VERSION-blue.svg/g; s|releases/tag/v$cur_esc|releases/tag/v$VERSION|g; s/dsh-workplan@$cur_esc/dsh-workplan@$VERSION/g" README.md README.en.md README.zh.md
        sed -i -E "s/\"version\": \"$cur_esc\"/\"version\": \"$VERSION\"/" tests/fixtures/tool-surface.json
      else
        sed -i '' -E "s/version-$cur_esc-blue\.svg/version-$VERSION-blue.svg/g; s|releases/tag/v$cur_esc|releases/tag/v$VERSION|g; s/dsh-workplan@$cur_esc/dsh-workplan@$VERSION/g" README.md README.en.md README.zh.md
        sed -i '' -E "s/\"version\": \"$cur_esc\"/\"version\": \"$VERSION\"/" tests/fixtures/tool-surface.json
      fi
      tmp="$(mktemp)"
      { printf '## %s — %s\n\n- %s\n\n' "$VERSION" "$(date +%F)" "$SUMMARY"; cat CHANGELOG.md; } > "$tmp"
      mv "$tmp" CHANGELOG.md
      head -1 CHANGELOG.md | grep -qF "## $VERSION" || die "CHANGELOG.md insertion verification failed"
      printf '# %s\n\n%s\n\n- tag: %s\n- date: %s\n- npm: https://www.npmjs.com/package/%s/v/%s\n' \
        "$TAG" "$SUMMARY" "$TAG" "$(date +%F)" "$NPM_PKG" "$VERSION" > "docs/release-notes-$VERSION.md"
      log "Version sync in four places complete ✓ (includes trilingual READMEs and tool-surface.json, avoiding CI red on #399/#400)"
    fi
  fi
  # Checks and build: every path (including the idempotent version-sync skip) must run in full—3.0.9 once skipped
  # local tests on the idempotent path, letting tests with hardcoded old versions slip through and fail only in CI.
  if [[ $DRY_RUN -eq 1 ]]; then
    log "[dry-run] would run: npm run check && npm test && npm run build (regardless of whether the version was already synced)"
  else
    npm run check && npm test && npm run build
    log "check/test/build all green ✓"
  fi
  # Commit (idempotent: skip when there are no changes)
  if [[ $DRY_RUN -eq 1 ]]; then
    log "[dry-run] would run: git add -A && git commit (commit only if there are changes)"
  elif [[ -n $(git status --porcelain) ]]; then
    git add -A
    git commit -m "Release $VERSION: $SUMMARY"
    log "Commit complete ✓"
  else
    log "Worktree is clean, no new commit (idempotent skip)"
  fi
  # Build artifact reproducibility check (after commit): the freshly rebuilt lib/ and client.js must match the committed content,
  # preventing publishing stale build artifacts. Done after commit so a dirty worktree is not misjudged.
  if [[ $DRY_RUN -eq 1 ]]; then
    log "[dry-run] would run: git diff --exit-code HEAD -- lib client.js (post-commit check that build artifacts are reproducible)"
  else
    git diff --exit-code HEAD -- lib client.js || die "Build artifacts are not reproducible (committed lib/client.js differs from the rebuild), refusing to publish"
    log "Build artifacts reproducible ✓"
  fi
}

# ---------- push: tag and push (idempotent), triggering CI publish ----------
do_push() {
  log "── push: tag and push ──"
  if [[ $DRY_RUN -eq 1 ]]; then
    log "[dry-run] would run: git tag -a $TAG -m '$TAG $SUMMARY' (when the tag does not exist locally)"
    log "[dry-run] would run: git push origin $BRANCH && git push origin $TAG"
    if [[ $LOCAL_MODE -eq 0 ]]; then
      log "[dry-run] after push, CI (release.yml) will automatically: verify version consistency → build → test → create GitHub Release (with tgz) → npm publish --provenance"
    fi
    return 0
  fi
  if remote_has_tag; then
    log "Remote already has ${TAG}; skipping tag/push (idempotent); switching release status to verify for re-checking"
  else
    git rev-parse -q --verify "refs/tags/$TAG" >/dev/null 2>&1 || git tag -a "$TAG" -m "$TAG $SUMMARY"
    git push origin "$BRANCH"
    git push origin "$TAG"
    log "tag $TAG pushed ✓"
  fi
  if [[ $LOCAL_MODE -eq 1 ]]; then
    log "Local direct mode: invoking the release.sh publish chain (steps ⑤→⑧)"
    ./release.sh --version "$VERSION" --summary "$SUMMARY" --yes
  fi
}

# ---------- verify: poll CI and both endpoints until verifiable or timeout ----------
do_verify() {
  log "── verify: release result verification ──"
  if [[ $DRY_RUN -eq 1 ]]; then
    log "[dry-run] would run: gh run list --repo ${GH_REPO} --workflow release.yml (observe the tag-triggered run)"
    log "[dry-run] would run: gh release view ${TAG} --repo ${GH_REPO} (Release exists and includes tgz assets)"
    log "[dry-run] would run: curl -sIL to verify the artifact download URL returns HTTP 200"
    log "[dry-run] would run: npm view ${NPM_PKG}@${VERSION} version and npm view ${NPM_PKG}@latest version (should equal ${VERSION})"
    return 0
  fi
  if [[ $LOCAL_MODE -eq 0 ]] && remote_has_tag && ! gh_release_done; then
    log "Waiting for CI to finish (up to $CI_TIMEOUT_MINUTES minutes)…"
    gh run watch "$(gh run list --repo "$GH_REPO" --workflow release.yml --limit 1 --json databaseId --jq '.[0].databaseId')" \
      --repo "$GH_REPO" --exit-status --interval 30 || die "CI run failed or timed out; check GitHub Actions"
  fi
  gh release view "$TAG" --repo "$GH_REPO" >/dev/null 2>&1 || die "GitHub Release $TAG does not exist"
  local assets
  assets="$(gh release view "$TAG" --repo "$GH_REPO" --json assets --jq '.assets | length')"
  [[ $assets -ge 1 ]] || die "Release $TAG has no tgz assets (the index source would 404; see RELEASING.md §3)"
  local code
  code="$(curl -sIL -o /dev/null -w '%{http_code}' \
    "https://github.com/$GH_REPO/releases/download/$TAG/dsh-workplan-$VERSION.tgz" || true)"
  [[ $code == 200 ]] || die "Release artifact download verification failed (HTTP ${code})"
  log "GitHub Release ✓ ($assets assets, download HTTP 200)"
  npm_done || die "npm latest does not point to $VERSION yet"
  npm view "$NPM_PKG@$VERSION" version dist.tarball
  log "npm latest=$VERSION ✓"
}

# ---------- Main flow ----------
preflight
case "$PHASE" in
  prepare) do_prepare ;;
  push)    do_push ;;
  verify)  do_verify ;;
  all)
    do_prepare
    if [[ $DRY_RUN -eq 0 && $ASSUME_YES -eq 0 && -t 0 ]]; then
      printf '[publish] About to push %s to trigger the official release. Type y to confirm: ' "$TAG"
      read -r REPLY
      [[ $REPLY == y || $REPLY == Y ]] || die "Cancelled as requested by the user"
    elif [[ $DRY_RUN -eq 0 && $ASSUME_YES -eq 0 && ! -t 0 ]]; then
      die "Non-interactive environment requires --yes"
    fi
    do_push
    do_verify
    ;;
esac

log "──────────────────────────────────────────────"
log "✅ $VERSION orchestration complete (channel: $( [[ $LOCAL_MODE -eq 1 ]] && echo local || echo CI ))"
log "GitHub: https://github.com/$GH_REPO/releases/tag/$TAG"
log "npm:    https://www.npmjs.com/package/$NPM_PKG/v/$VERSION"
warn "Manual follow-up (not done by this script; RELEASING.md §5/§6): index-source dsh-plugin-catalog entry PR + docs/release-record release record"
