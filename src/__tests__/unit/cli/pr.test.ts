import { describe, test, expect } from "vitest";
import {
  formatPullRequestTable,
  formatPullRequestView,
} from "../../../cli/commands/impl/pr.js";

const rows = [
  {
    id: 1,
    title: "Add landing page",
    state: "OPEN",
    author: { user: { displayName: "Admin" } },
    fromRef: { displayId: "feature/landing" },
    toRef: { displayId: "master" },
    description: "Demo pull request for the CLI\n",
  },
  {
    id: 42,
    title: "Fix",
    state: "MERGED",
    author: { user: { name: "dev" } },
    fromRef: { displayId: "main" },
  },
];

describe("formatPullRequestTable", () => {
  test("builds a header and aligns columns to the widest values", () => {
    expect(formatPullRequestTable(rows)).toBe(
      "ID  TITLE             BRANCH           AUTHOR  STATE\n" +
        " 1  Add landing page  feature/landing  Admin   OPEN\n" +
        "42  Fix               main             dev     MERGED\n",
    );
  });
});

describe("formatPullRequestTable pipe", () => {
  test("prints TSV rows without a header when stdout is not a TTY", () => {
    expect(formatPullRequestTable(rows, false)).toBe(
      "1\tAdd landing page\tfeature/landing\tAdmin\tOPEN\n" +
        "42\tFix\tmain\tdev\tMERGED\n",
    );
  });
});

describe("formatPullRequestView", () => {
  test("shows id, title, state, author, branches and description", () => {
    expect(formatPullRequestView(rows[0])).toBe(
      "#1 Add landing page\n" +
        "open  Admin  feature/landing -> master\n" +
        "\n" +
        "Demo pull request for the CLI\n",
    );
  });

  test("prints key/value lines with a -- separator when stdout is not a TTY", () => {
    expect(formatPullRequestView(rows[0], false)).toBe(
      "id:\t1\n" +
        "title:\tAdd landing page\n" +
        "state:\tOPEN\n" +
        "author:\tAdmin\n" +
        "source_branch:\tfeature/landing\n" +
        "target_branch:\tmaster\n" +
        "--\n" +
        "Demo pull request for the CLI\n",
    );
  });

  test("omits the description block and marks missing branches", () => {
    expect(
      formatPullRequestView({
        id: 1,
        title: "Fix",
        state: "MERGED",
        author: {},
      }),
    ).toBe("#1 Fix\nmerged  ?  ?\n");
  });
});
