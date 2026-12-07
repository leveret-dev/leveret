import { it } from "vitest";
import { engineVersions } from "../src/engines/sandbox.js";

/** The scan engines run from the tools volume; without it (a CI runner, a fresh host) their tests are skipped. */
export const enginesReady = Object.keys(await engineVersions()).length > 0;
if (!enginesReady) console.warn("no scan engines on the tools volume (run `leveret-serena install`): engine tests skipped");

export const engineIt = it.skipIf(!enginesReady);
