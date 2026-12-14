// Installed by the trusted local pair only; never resolve a request-selected source.
import {createKs321ReceiverOwnerV1} from '../../../../dependencies/pan-ks321-33d1ff8afbbfa91565e1cb237c072277f343a55e/src/pan548/ks321-receiver-owner-v1.mjs';
export {validateHostedOriginV1 as validateOrigin} from '../../../../dependencies/pan-ks321-33d1ff8afbbfa91565e1cb237c072277f343a55e/src/pan527/origin-session-adapter.mjs';

export function createPreview(options) {
  const owner=createKs321ReceiverOwnerV1(options);
  return {sessions:owner.sessions,invite:owner.invite,read:owner.readInvited};
}
