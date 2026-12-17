#!/usr/bin/env bash
#
# build.sh — build dsh-workplan release artifacts from the latest source
# ============================================================================
# What it does: wraps "latest source → reusable build artifacts" into one command.
#   1. Verify node >= 22 (the package.json engines.node requirement)
#   2. Verify the JavaScript source and required entry points (building needs no dependency install)
#   3. npm run build (check lib/*.js and sync the client entry client.js)
#   4. npm pack (produce a distributable tgz)
#   5. Verify every artifact actually exists and print each artifact's absolute path to stdout
#
# Usage (runs from any directory; the script locates the repo root plugins/dsh-workplan/ automatically):
#   scripts/build.sh
#
# Outputs (all under the repo root plugins/dsh-workplan/):
#   lib/*.js                     all rewritten host JavaScript source
#   client.js                    client entry copied from lib/client.js
#   dsh-workplan-<version>.tgz   npm pack distribution (reusable release artifact)
#
# Known environment pitfalls (handled internally; no manual action needed):
#   - The host's ~/.npm cache may contain root-owned files, so npm pack/install fails with EPERM;
#     this script uses a separate temporary cache directory cleaned up with the process,
#     independent of ~/.npm state.
#
# Boundaries:
#   - Only builds and packs; no commit / tag / push / GitHub Release / npm publish;
#   - Does not restart any service; writes nowhere outside the repo directory and the system temp directory.
# ============================================================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "${REPO_DIR}"

log()  { printf '[build] %s\n' "$*"; }
die()  { printf '[build][error] %s\n' "$*" >&2; exit 1; }

# npm isolated writable cache: avoids EPERM when the host ~/.npm contains root-owned files (reproduced locally)
NPM_CACHE="$(mktemp -d)"
export npm_config_cache="${NPM_CACHE}"
trap 'rm -rf "${NPM_CACHE}"' EXIT
log "npm cache uses temp directory ${NPM_CACHE}"

# ---------- ① Verify node version >= 22 ----------
command -v node >/dev/null 2>&1 || die "node not found"
command -v npm  >/dev/null 2>&1 || die "npm not found"
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
[[ "${NODE_MAJOR}" =~ ^[0-9]+$ ]] || die "cannot parse node major version"
if [[ "${NODE_MAJOR}" -lt 22 ]]; then
  die "node version ${NODE_MAJOR} < 22 (package.json engines.node requires >=22)"
fi
log "node $(node -v) satisfies >=22"

# ---------- ② JavaScript source and required entry points ----------
[[ -f lib/host.js && -f lib/runtime.js && -f lib/client.js ]] \
  || die "lib/host.js, lib/runtime.js, or lib/client.js is missing"
log "JavaScript source entry points present; no build dependencies to install"

# ---------- ③ Build (syntax check → sync client.js) ----------
log "running npm run build"
npm run build

# ---------- ④ Pack ----------
VERSION="$(node -p "require('./package.json').version")"
log "running npm pack (expected output dsh-workplan-${VERSION}.tgz)"
PACK_OUT="$(npm pack 2>&1)"
printf '%s\n' "${PACK_OUT}" | tail -n 8 | sed 's/^/[build] /'
PACKED_NAME="$(printf '%s\n' "${PACK_OUT}" | grep -Eo '[A-Za-z0-9._-]+\.tgz' | tail -n 1 || true)"
if [[ -z "${PACKED_NAME}" ]]; then
  die "npm pack did not produce a .tgz filename (see output above)"
fi

# ---------- ⑤ Verify each artifact actually exists and print absolute paths ----------
TGZ_ABS="${REPO_DIR}/${PACKED_NAME}"
ARTIFACTS=("${TGZ_ABS}" "${REPO_DIR}/lib" "${REPO_DIR}/client.js")
for a in "${ARTIFACTS[@]}"; do
  [[ -e "${a}" ]] || die "missing artifact: ${a}"
done
[[ -f "${REPO_DIR}/lib/host.js" && -f "${REPO_DIR}/lib/runtime.js" ]] \
  || die "lib/host.js or lib/runtime.js is missing; the build did not sync lib artifacts"

SHA256="$({ command -v sha256sum >/dev/null 2>&1 && sha256sum "${TGZ_ABS}" || shasum -a 256 "${TGZ_ABS}"; } | awk '{print $1}')"

log "── build artifacts (absolute paths) ──"
log "tgz artifact:  ${TGZ_ABS}"
log "lib directory:  ${REPO_DIR}/lib"
log "client.js: ${REPO_DIR}/client.js"
log "artifact sha256: ${SHA256}"
log "build complete; artifacts are reusable"
