#!/usr/bin/env bash
# Run from a checkout of the exact SHA used by all distribution jobs.
set -euo pipefail
mode=${1:?expected reserve or verify}
tag=${RELEASE_TAG:?}
sha=${GITHUB_SHA:?}
[[ "$mode" == reserve || "$mode" == verify ]] || exit 2
git check-ref-format "refs/tags/$tag"
if [[ "$(git rev-parse HEAD)" != "$sha" ]]; then
  echo "::error::El checkout no corresponde al commit de la compilación."
  exit 1
fi

# Peel annotated tags as well as supporting lightweight tags.
ref="refs/tags/$tag"
refs=$(git ls-remote --tags origin "$ref" "$ref^{}")
if [[ -z "$refs" && "$mode" == reserve ]]; then
  # Never force an existing tag, even if another job got here first.
  git push origin "$sha:$ref"
  refs=$(git ls-remote --tags origin "$ref" "$ref^{}")
fi
actual=$(awk -v ref="$ref" '$2 == ref { direct=$1 } $2 == ref "^{}" { peeled=$1 } END { print peeled ? peeled : direct }' <<<"$refs")
if [[ "$actual" != "$sha" ]]; then
  echo "::error::La etiqueta $tag apunta a ${actual:-ningún commit}. Se esperaba $sha. No se publicaron archivos."
  exit 1
fi
echo "Verificado $tag en $sha."
