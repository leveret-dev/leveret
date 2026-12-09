import { describe, expect, it } from "vitest";
import { missingHostCommands } from "../src/exec.js";

describe("host commands", () => {
  it("names the commands that cannot be started and passes the installed ones", async () => {
    expect(await missingHostCommands(["git", "leveret-no-such-command"])).toEqual(["leveret-no-such-command"]);
  });
});
