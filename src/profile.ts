import { readFile } from "node:fs/promises";
import { parse } from "yaml";

export interface ReviewConfig {
  /** false = Leveret stays out of this repository's PRs, silently; it beats `auto` and the review command */
  enabled: boolean;
  /** false = no review on PR events; only a writer's `@<app> review` or `@<app> full review` comment, or an
   * operator's retry, starts one */
  auto: boolean;
  /** regex; a matching PR title opts that PR out */
  skipTitle?: string;
  /** `off` turns every agent's web access off; validated by the runner (`narrowWeb`), which only narrows. */
  web?: unknown;
  /** Per agent (`verifier: off`), as `web`. */
  webAgents?: unknown;
}

export interface Profile {
  review: ReviewConfig;
}

const EMPTY: Profile = { review: { enabled: true, auto: true } };

export async function loadProfile(path: string): Promise<Profile> {
  let raw: string;
  try {
    raw = await readFile(path, "utf8");
  } catch {
    return EMPTY;
  }
  return parseProfile(raw);
}

/** A `.leveret.yml` document's profile. */
export function parseProfile(raw: string): Profile {
  const doc = (parse(raw) ?? {}) as {
    review?: { enabled?: boolean; auto?: boolean; skipTitle?: string; web?: unknown; webAgents?: unknown };
  };
  return {
    review: {
      enabled: doc.review?.enabled !== false,
      auto: doc.review?.auto !== false,
      skipTitle: doc.review?.skipTitle,
      ...(doc.review?.web !== undefined ? { web: doc.review.web } : {}),
      ...(doc.review?.webAgents !== undefined ? { webAgents: doc.review.webAgents } : {}),
    },
  };
}
