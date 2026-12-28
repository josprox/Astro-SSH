#!/usr/bin/env bash
# Local Git remotes and a fake gh CLI keep this test independent of credentials.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
cd "$tmp"
git init --bare -q --object-format=sha256 remote.git
git init -q -b main --object-format=sha256 project
cd project
git config user.name Tests
git config user.email tests@example.invalid
git remote add origin ../remote.git
git commit --allow-empty -qm initial
git push -q origin main
export GITHUB_SHA=$(git rev-parse HEAD)
export RELEASE_TAG=v1.2.3 DEFAULT_BRANCH=main GH_REPO=test/astro
export GITHUB_OUTPUT="$tmp/output" RUNNER_TEMP="$tmp"
mkdir scripts dist-release
cp "$root/scripts/release-tag.sh" "$root/scripts/publish-release.sh" scripts/
echo artifact > dist-release/asset
echo notes > "$RUNNER_TEMP/release_header.md"

bash scripts/release-tag.sh reserve
bash scripts/release-tag.sh reserve
git tag -a v1.2.4 -m annotated
git push -q origin refs/tags/v1.2.4
RELEASE_TAG=v1.2.4 bash scripts/release-tag.sh verify
git commit --allow-empty -qm 'main advanced'
git push -q origin main HEAD:refs/tags/v2.0.0
git checkout -q --detach "$GITHUB_SHA"
if RELEASE_TAG=v2.0.0 bash scripts/release-tag.sh reserve >"$tmp/conflict"; then exit 1; fi
grep -q 'Se esperaba' "$tmp/conflict"
if RELEASE_TAG=v3.0.0 bash scripts/release-tag.sh verify >"$tmp/missing"; then exit 1; fi
grep -q 'ningún commit' "$tmp/missing"

cat > "$tmp/gh" <<'FAKE'
#!/usr/bin/env bash
set -eu
echo "$*" >> "$RUNNER_TEMP/calls"
case "$1 $2" in
  'release view')
    if [[ "$*" == *'--json url'* ]]; then echo "https://example.invalid/$3"; exit; fi
    case "$STATE" in
      absent) echo 'release not found' >&2; exit 1 ;;
      denied) echo 'HTTP 403' >&2; exit 1 ;;
      draft) echo true ;;
      public) echo false ;;
    esac ;;
  'release create'|'release edit'|'release upload') ;;
  *) exit 2 ;;
esac
FAKE
chmod +x "$tmp/gh"
export PATH="$tmp:$PATH"
for state in absent draft; do
  for type in published prerelease draft; do
    : > "$tmp/calls"
    STATE=$state RELEASE_TYPE=$type bash scripts/publish-release.sh
    grep -q '^release upload' "$tmp/calls"
    grep -q '^release edit .*--target main' "$tmp/calls"
    if grep -q "$GITHUB_SHA" "$tmp/calls"; then exit 1; fi
    if [[ "$state" == absent && "$type" != draft ]]; then
      grep -q '^release create .*--verify-tag' "$tmp/calls"
    fi
    case "$type" in
      published) grep -q -- '--draft=false --prerelease=false' "$tmp/calls" ;;
      prerelease) grep -q -- '--draft=false --prerelease=true' "$tmp/calls" ;;
      draft) grep -q -- '--draft=true --prerelease=false' "$tmp/calls" ;;
    esac
  done
done
for state in public denied; do
  : > "$tmp/calls"
  if STATE=$state RELEASE_TYPE=published bash scripts/publish-release.sh >"$tmp/refused" 2>&1; then exit 1; fi
  if grep -Eq '^release (create|edit|upload)' "$tmp/calls"; then exit 1; fi
done
echo "Release tests passed"
