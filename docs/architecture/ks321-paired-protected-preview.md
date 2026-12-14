# Read one PAN-confirmed preview in the KS process tab

The optional local `createH02PairedPreviewIngressV1` serves the existing tenant-prefixed `/t/<tenant>/process-view`. Invitations point to that same tab; its read uses `POST /t/<tenant>/api/process-view`. There is no separate preview page or API. It does not replace the default H02 host or change its predecessor dependency. The PAN V2 workspace and KS ingress must share one trusted, in-process receiver owner; a matching subject, tenant, cookie or caller-supplied digest is not a grant.

## Install and test the release pair

On Linux with Node 24 (at least 24.14.1), npm 11 (at least 11.11.0), curl, Git, GNU tar/coreutils, OpenSSL and NSS certutil, run from the KS root:

```sh
sh scripts/paired-qualification/install-pan-release.sh
dependencies/pan-ks321-33d1ff8afbbfa91565e1cb237c072277f343a55e/node_modules/.bin/playwright install --with-deps chromium
# Use a private, short path (Chromium creates Unix sockets beneath it).
(
  scratch=$(mktemp -d "${TMPDIR:-/tmp}/ks.XXXXXX") || exit 1
  trap 'rm -rf -- "$scratch"' EXIT
  TMPDIR="$scratch" sh scripts/paired-qualification/test-release.sh
)
```

The installer downloads the public JoFe2/PANSPHAIRA tag `v0.3.0-bound-receipt-preview.1` anonymously, verifies archive SHA-256 `0f024be0db789e921d87329f5c34ec3377c3d177980d65c3c5e6663437c2b94a` and embedded commit `33d1ff8afbbfa91565e1cb237c072277f343a55e` (Git tree `4476163deda562277737743b018cd8f9b4c098ea`), then installs from the included npm lock and builds TypeScript and browser assets. A previously downloaded archive may be passed as its only argument: the checks are identical. It refuses to overwrite an existing target. No local PAN checkout, symlink, network fetch on server startup or inference is required. The local installation must remain operator-controlled. These are source identity checks, not remote runtime attestation.

## Paired behavior and limits

The synthetic native fixture supplies an existing receipt and stages the invitation for the selected sequence. In Chromium the invited KS process tab displays `202` and its invitation reference; the original authenticated PAN workspace tab selects the historical sequence, inspects the exact receipt and receiver reference, and explicitly confirms. On refresh the invited KS tab receives the exact owner metrics (`200`). A distinct session for the same subject receives `403`. After revocation in the original PAN tab, a refresh in the still-open KS tab receives `403` and clears the content. Revocation is checked at read time; no asynchronous screen clearing is claimed.

The release test also covers local inbox reopen/duplicate, reader expiry, live source authority and refusal of foreign confirmation offers. UNKNOWN values are not inferred. This is the opt-in single-preview slice of #321, not a deployed service, a generic history grant, an authenticated external transport, or delivery of later process/object/grant/human mappings. The paired browser job is registered in CI; local success does not establish hosted CI or review.
