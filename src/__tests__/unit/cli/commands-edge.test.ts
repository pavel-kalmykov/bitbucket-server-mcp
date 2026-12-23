import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { clientForContext } from "../../../cli/context.js";
import {
  formatRepoTable,
  listRepositories,
  toRow,
} from "../../../cli/commands/impl/repo.js";
import {
  formatPullRequestTable,
  formatPullRequestView,
  listPullRequests,
} from "../../../cli/commands/impl/pr.js";
import { listBranches } from "../../../cli/commands/impl/branch.js";

vi.mock("../../../cli/context.js", () => ({
  clientForContext: vi.fn(),
}));

const mockedClientForContext = vi.mocked(clientForContext);
const lastPage = (values: Record<string, unknown>[]) => ({
  values,
  isLastPage: true,
});
const morePage = (
  values: Record<string, unknown>[],
  nextPageStart: number,
) => ({ values, isLastPage: false, nextPageStart });

let output = "";

function setTty(value: boolean): void {
  Object.defineProperty(process.stdout, "isTTY", {
    value,
    configurable: true,
  });
}

beforeEach(() => {
  output = "";
  vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
    output += String(chunk);
    return true;
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
  delete (process.stdout as { isTTY?: boolean }).isTTY;
});

describe("repo edge cases", () => {
  test("toRow fills every missing field with an empty string", () => {
    expect(toRow({})).toEqual({
      key: "",
      slug: "",
      name: "",
      description: "",
      defaultBranch: "",
    });
  });

  test("toRow falls back to the nested project key", () => {
    expect(toRow({ project: { key: "PROJ" } }).key).toBe("PROJ");
  });

  test("the table keeps the header widths when values are shorter", () => {
    const table = formatRepoTable([
      { key: "A", slug: "b", name: "c", description: "d", defaultBranch: "" },
    ]);
    expect(table).toContain("KEY  SLUG  NAME  DESCRIPTION");
    expect(table).toContain("A    b     c     d");
  });

  test("stops at a limit greater than one", async () => {
    const list = vi.fn().mockResolvedValue(
      morePage(
        [
          { key: "A", slug: "a" },
          { key: "B", slug: "b" },
          { key: "C", slug: "c" },
        ],
        3,
      ),
    );
    mockedClientForContext.mockResolvedValue({
      repositories: { list },
    } as never);
    setTty(false);

    await listRepositories({ limit: 2 });

    expect(output).toBe("A\ta\t\t\nB\tb\t\t\n");
  });
});

describe("pull request edge cases", () => {
  const bare = {
    id: 1,
    title: "No author",
    state: "OPEN",
    author: {},
  };

  test("formats rows with missing author and branch", () => {
    expect(formatPullRequestTable([bare], false)).toBe(
      "1\tNo author\t?\t?\tOPEN\n",
    );
    expect(formatPullRequestTable([bare])).toBe(
      "ID  TITLE      BRANCH  AUTHOR  STATE\n 1  No author  ?       ?       OPEN\n",
    );
  });

  test("formats a row without an author object", () => {
    const row = { id: 2, title: "Bare", state: "OPEN" } as never;
    expect(formatPullRequestTable([row], false)).toBe("2\tBare\t?\t?\tOPEN\n");
  });

  test("leaves source and target empty in a pipe view", () => {
    expect(formatPullRequestView(bare, false)).toBe(
      "id:\t1\ntitle:\tNo author\nstate:\tOPEN\nauthor:\t?\nsource_branch:\t\ntarget_branch:\t\n--\n",
    );
  });

  test("uses a placeholder branch in a TTY view when either ref is missing", () => {
    expect(formatPullRequestView(bare, true)).toBe(
      "#1 No author\nopen  ?  ?\n",
    );
  });

  test("stops at a limit greater than one", async () => {
    const rows = [
      { id: 1, title: "a", state: "OPEN", author: {} },
      { id: 2, title: "b", state: "OPEN", author: {} },
      { id: 3, title: "c", state: "OPEN", author: {} },
    ];
    const list = vi.fn().mockResolvedValue(morePage(rows, 3));
    mockedClientForContext.mockResolvedValue({
      pullRequests: { list },
    } as never);
    setTty(false);

    await listPullRequests({ repo: "DEMO/website", limit: 2 });

    expect(output).toBe("1\ta\t?\t?\tOPEN\n2\tb\t?\t?\tOPEN\n");
  });

  test("rejects a null page", async () => {
    const list = vi.fn().mockResolvedValue(null);
    mockedClientForContext.mockResolvedValue({
      pullRequests: { list },
    } as never);
    await expect(listPullRequests({ repo: "DEMO/website" })).rejects.toThrow(
      "Invalid page from pull requests",
    );
  });
});

describe("branch edge cases", () => {
  test("formats a branch without a displayId as an empty name", async () => {
    const list = vi.fn().mockResolvedValue({
      branches: lastPage([{ default: false }]),
      defaultBranch: null,
    });
    mockedClientForContext.mockResolvedValue({
      branches: { list },
    } as never);
    setTty(false);

    await listBranches({ repo: "DEMO/website" });

    expect(output).toBe("\n");
  });

  test("stops at a limit greater than one", async () => {
    const list = vi.fn().mockResolvedValue({
      branches: morePage(
        [
          { displayId: "a", default: false },
          { displayId: "b", default: false },
          { displayId: "c", default: false },
        ],
        3,
      ),
      defaultBranch: null,
    });
    mockedClientForContext.mockResolvedValue({
      branches: { list },
    } as never);
    setTty(false);

    await listBranches({ repo: "DEMO/website", limit: 2 });

    expect(output).toBe("a\nb\n");
  });
});
