#!/usr/bin/env bash
set -euo pipefail
tag=${RELEASE_TAG:?}
repo=${GH_REPO:?}
branch=${DEFAULT_BRANCH:?}
case "$RELEASE_TYPE" in
  published|prerelease) bash scripts/release-tag.sh verify ;;
  draft) ;;
  *) echo "::error::Tipo de publicación desconocido"; exit 1 ;;
esac

mapfile -t files < <(find dist-release -maxdepth 1 -type f | sort)
if (( ${#files[@]} == 0 )); then
  echo "::error::No se encontraron artefactos en dist-release/"
  exit 1
fi

# The verified tag pins the binaries. Passing a historical SHA as
# target_commitish can require workflows:write even when the tag exists.
# Use the default branch for the release metadata, including older drafts.
if draft=$(gh release view "$tag" -R "$repo" --json isDraft --jq .isDraft 2>"$RUNNER_TEMP/release-view.err"); then
  if [[ "$draft" != true ]]; then
    echo "::error::Versión pública inmutable. Usa una etiqueta nueva."
    exit 1
  fi
else
  if ! grep -qi 'release not found' "$RUNNER_TEMP/release-view.err"; then
    cat "$RUNNER_TEMP/release-view.err" >&2
    exit 1
  fi
  args=(release create "$tag" -R "$repo" --target "$branch" --draft
        --title "AstroSSH $tag" --notes-file "$RUNNER_TEMP/release_header.md" --generate-notes)
  if [[ "$RELEASE_TYPE" != draft ]]; then args+=(--verify-tag); fi
  gh "${args[@]}"
fi

gh release upload "$tag" -R "$repo" --clobber "${files[@]}"
draft=false
preview=false
case "$RELEASE_TYPE" in
  draft) draft=true ;;
  prerelease) preview=true ;;
esac
if [[ "$draft" == false ]]; then bash scripts/release-tag.sh verify; fi
gh release edit "$tag" -R "$repo" --target "$branch" --draft="$draft" --prerelease="$preview"
url=$(gh release view "$tag" -R "$repo" --json url --jq .url)
echo "release_url=$url" >> "$GITHUB_OUTPUT"
