#!/bin/sh
# Provision the optional KS321 source dependency; never called by the server.
set -eu
umask 077
tag=v0.3.0-bound-receipt-preview.1
commit=33d1ff8afbbfa91565e1cb237c072277f343a55e
sha=0f024be0db789e921d87329f5c34ec3377c3d177980d65c3c5e6663437c2b94a
base=$(CDPATH= cd -- "$(dirname -- "$0")/../../dependencies" && pwd -P)
target="$base/pan-ks321-$commit"
[ "$#" -le 1 ] || exit 2
[ ! -e "$target" ] && [ ! -L "$target" ] || { printf '%s\n' 'Refusing existing target' >&2; exit 1; }
stage=$(mktemp -d "$base/.ks321-stage.XXXXXXXX")
trap 'rm -rf -- "$stage"' EXIT
if [ "$#" -eq 1 ]; then cp -- "$1" "$stage/source.tar.gz"; else
  curl -q --fail --silent --show-error --location --proto '=https' --proto-redir '=https' "https://codeload.github.com/JoFe2/PANSPHAIRA/tar.gz/refs/tags/$tag" -o "$stage/source.tar.gz"
fi
(cd "$stage" && printf '%s  source.tar.gz\n' "$sha" | sha256sum --check --strict -)
[ "$(gzip -dc "$stage/source.tar.gz" | git get-tar-commit-id)" = "$commit" ]
mkdir "$stage/source"
tar -xzf "$stage/source.tar.gz" -C "$stage/source" --strip-components=1 --no-same-owner
(cd "$stage/source" && npm ci --ignore-scripts --no-audit --no-fund && npm run build && node scripts/build-pan541-browser.mjs)
# Refuse to land a provision that lacks the pinned KS321 owner exports:
# tarball SHA + commit id above do not prove the owner file is present.
node "$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd -P)/scripts/paired-qualification/verify-pan-ks321-install.mjs" "$stage/source"
mv -nT -- "$stage/source" "$target"
[ ! -e "$stage/source" ]
node "$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd -P)/scripts/paired-qualification/verify-pan-ks321-install.mjs" "$target" "$commit"
printf 'Installed PAN %s (%s)\n' "$tag" "$commit"
