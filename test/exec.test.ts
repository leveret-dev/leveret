import { expect, it } from "vitest";
import { mustRun } from "../src/exec.js";

it("names a failed command's cause without the credentials in its output", async () => {
  const stderr = "Cloning https://x-access-token:hunter2@github.com/o/r\nfatal: write error: No space left on device\n";
  const error = await mustRun("sh", ["-c", `printf '%s' "$1" >&2; exit 128`, "sh", stderr], "/").catch(String);
  expect(error).toContain("sh -c failed with exit 128: ");
  expect(error).toMatch(/fatal: write error: No space left on device$/);
  expect(error).not.toContain("hunter2");
  await expect(mustRun("true", [], "/")).resolves.toBeUndefined();
});
