#!/bin/sh
set -eu
ks=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd -P)
pan="$ks/dependencies/pan-ks321-33d1ff8afbbfa91565e1cb237c072277f343a55e"
[ -d "$pan" ] && [ ! -L "$pan" ] || { printf '%s\n' 'Install the pinned PAN release directory first' >&2; exit 1; }
cd "$pan"
KS321_PLAYWRIGHT="$pan/node_modules/playwright-core/index.mjs"
KS321_CERTUTIL=${KS321_CERTUTIL:-$(command -v certutil)}
KS321_BROWSER=$(node --input-type=module -e "import {chromium} from 'playwright'; console.log(chromium.executablePath())")
export KS321_PLAYWRIGHT KS321_CERTUTIL KS321_BROWSER
export PAN527_BROWSER_MODULE="$KS321_PLAYWRIGHT" PAN527_CERTUTIL="$KS321_CERTUTIL" PAN546_BROWSER_EVIDENCE=1
exec node --test --test-concurrency=1 --test-reporter=tap "$ks"/scripts/paired-qualification/ks321-*.mjs tests/pan607/ks321-local-preview.test.mjs tests/pan607/ks321-receiver-bind.test.mjs
