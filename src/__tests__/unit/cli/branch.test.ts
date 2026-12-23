import { describe, test, expect } from "vitest";
import { formatBranchList } from "../../../cli/commands/impl/branch.js";

const rows = [
  { displayId: "feature/landing", default: false },
  { displayId: "master", default: true },
];

describe("formatBranchList", () => {
  test("marks the default branch in a TTY", () => {
    expect(formatBranchList(rows)).toBe("  feature/landing\n* master\n");
  });

  test("prints plain branch names when stdout is not a TTY", () => {
    expect(formatBranchList(rows, false)).toBe("feature/landing\nmaster\n");
  });
});
