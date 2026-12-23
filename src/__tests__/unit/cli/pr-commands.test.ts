import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { clientForContext } from "../../../cli/context.js";
import {
  listPullRequests,
  viewPullRequest,
} from "../../../cli/commands/impl/pr.js";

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

const prA = {
  id: 1,
  title: "Add landing page",
  state: "OPEN",
  author: { user: { displayName: "Admin" } },
  fromRef: { displayId: "feature/landing" },
  toRef: { displayId: "master" },
  description: "Demo pull request\n",
};
const prB = {
  id: 42,
  title: "Fix",
  state: "MERGED",
  author: { user: { name: "dev" } },
  fromRef: { displayId: "main" },
};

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

describe("listPullRequests", () => {
  function mockList(values: Record<string, unknown>[]) {
    const list = vi.fn().mockResolvedValue(lastPage(values));
    mockedClientForContext.mockResolvedValue({
      pullRequests: { list },
    } as never);
    return list;
  }

  test("defaults to OPEN and prints TSV when stdout is not a TTY", async () => {
    const list = mockList([prA]);
    setTty(false);

    await listPullRequests({ repo: "DEMO/website" });

    expect(list).toHaveBeenCalledWith({
      project: "DEMO",
      repository: "website",
      state: "OPEN",
      limit: 100,
      start: 0,
    });
    expect(output).toBe("1\tAdd landing page\tfeature/landing\tAdmin\tOPEN\n");
  });

  test("prints a heading and table in a TTY with plural noun", async () => {
    mockList([prA, prB]);
    setTty(true);

    await listPullRequests({ repo: "DEMO/website" });

    expect(output).toBe(
      "Showing 2 open pull requests in DEMO/website\n\n" +
        "ID  TITLE             BRANCH           AUTHOR  STATE\n" +
        " 1  Add landing page  feature/landing  Admin   OPEN\n" +
        "42  Fix               main             dev     MERGED\n",
    );
  });

  test("uses singular noun and selected state in a TTY", async () => {
    mockList([prB]);
    setTty(true);

    await listPullRequests({ repo: "DEMO/website", state: "MERGED" });

    expect(output).toBe(
      "Showing 1 merged pull request in DEMO/website\n\n" +
        "ID  TITLE  BRANCH  AUTHOR  STATE\n" +
        "42  Fix    main    dev     MERGED\n",
    );
  });

  test("prints an empty message with the selected state", async () => {
    mockList([]);
    setTty(false);

    await listPullRequests({ repo: "DEMO/website", state: "DECLINED" });

    expect(output).toBe("No declined pull requests in DEMO/website\n");
  });

  test("stops after the requested limit", async () => {
    const list = vi.fn().mockResolvedValue(morePage([prA, prB], 2));
    mockedClientForContext.mockResolvedValue({
      pullRequests: { list },
    } as never);
    setTty(false);

    await listPullRequests({ repo: "DEMO/website", limit: 1 });

    expect(list).toHaveBeenCalledTimes(1);
    expect(output).toBe("1\tAdd landing page\tfeature/landing\tAdmin\tOPEN\n");
  });

  test("walks all pages", async () => {
    const list = vi
      .fn()
      .mockResolvedValueOnce(morePage([prA], 1))
      .mockResolvedValueOnce(lastPage([prB]));
    mockedClientForContext.mockResolvedValue({
      pullRequests: { list },
    } as never);
    setTty(false);

    await listPullRequests({ repo: "DEMO/website" });

    expect(list).toHaveBeenCalledTimes(2);
    expect(output).toContain("42\tFix\tmain\tdev\tMERGED\n");
  });

  test("prints JSON when --json is set", async () => {
    mockList([prA]);
    setTty(true);

    await listPullRequests({ repo: "DEMO/website", json: true });

    expect(JSON.parse(output)).toEqual([prA]);
  });

  test("rejects a page without values", async () => {
    const list = vi.fn().mockResolvedValue({ values: null, isLastPage: true });
    mockedClientForContext.mockResolvedValue({
      pullRequests: { list },
    } as never);

    await expect(listPullRequests({ repo: "DEMO/website" })).rejects.toThrow(
      "Invalid page from pull requests",
    );
  });
});

describe("viewPullRequest", () => {
  function mockGet(ref: Record<string, unknown>) {
    const get = vi.fn().mockResolvedValue(ref);
    mockedClientForContext.mockResolvedValue({
      pullRequests: { get },
    } as never);
    return get;
  }

  test("prints the TTY view", async () => {
    const get = mockGet(prA);
    setTty(true);

    await viewPullRequest({ id: 1, repo: "DEMO/website" });

    expect(get).toHaveBeenCalledWith({
      project: "DEMO",
      repository: "website",
      prId: 1,
    });
    expect(output).toBe(
      "#1 Add landing page\n" +
        "open  Admin  feature/landing -> master\n" +
        "\n" +
        "Demo pull request\n",
    );
  });

  test("prints key/value lines when stdout is not a TTY", async () => {
    mockGet(prA);
    setTty(false);

    await viewPullRequest({ id: 1, repo: "DEMO/website" });

    expect(output).toBe(
      "id:\t1\n" +
        "title:\tAdd landing page\n" +
        "state:\tOPEN\n" +
        "author:\tAdmin\n" +
        "source_branch:\tfeature/landing\n" +
        "target_branch:\tmaster\n" +
        "--\n" +
        "Demo pull request\n",
    );
  });

  test("prints JSON when --json is set", async () => {
    mockGet(prA);
    setTty(true);

    await viewPullRequest({ id: 1, repo: "DEMO/website", json: true });

    expect(JSON.parse(output)).toEqual(prA);
  });

  test("rejects a malformed --repo", async () => {
    await expect(viewPullRequest({ id: 1, repo: "website" })).rejects.toThrow(
      /expects project\/slug/,
    );
  });
});
