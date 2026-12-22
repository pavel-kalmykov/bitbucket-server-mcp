import { describe, test, expect } from "vitest";
import { splitRepo } from "../../../cli/repo-ref.js";

describe("splitRepo", () => {
  test.each([
    ["org/website", "org", "website"],
    ["~pavel.kalmykov/repo.js", "~pavel.kalmykov", "repo.js"],
  ])("splits '%s' into project '%s' and slug '%s'", (ref, project, slug) => {
    expect(splitRepo(ref)).toEqual({ project, slug });
  });

  test.each([["website"], ["a/b/c"], [""], ["/slug"], ["org/"]])(
    "rejects '%s'",
    (ref) => {
      expect(() => splitRepo(ref)).toThrow(/expects project\/slug/);
    },
  );
});
