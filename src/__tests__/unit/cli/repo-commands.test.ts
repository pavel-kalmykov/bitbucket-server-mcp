import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { clientForContext } from "../../../cli/context.js";
import {
  listRepositories,
  viewRepository,
} from "../../../cli/commands/impl/repo.js";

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

const repoA = {
  key: "DEMO",
  slug: "website",
  name: "Website",
  description: "Demo repo",
  defaultBranch: { displayId: "master" },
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

describe("listRepositories", () => {
  test("prints TSV rows when stdout is not a TTY", async () => {
    const list = vi.fn().mockResolvedValue(lastPage([repoA]));
    mockedClientForContext.mockResolvedValue({
      repositories: { list },
    } as never);
    setTty(false);

    await listRepositories({ project: "DEMO" });

    expect(list).toHaveBeenCalledWith({
      project: "DEMO",
      limit: 100,
      start: 0,
    });
    expect(output).toBe("DEMO\twebsite\tWebsite\tDemo repo\n");
  });

  test("prints a heading, singular noun and table in a TTY", async () => {
    const list = vi.fn().mockResolvedValue(lastPage([repoA]));
    mockedClientForContext.mockResolvedValue({
      repositories: { list },
    } as never);
    setTty(true);

    await listRepositories({ project: "DEMO" });

    expect(output).toBe(
      "Showing 1 repository in DEMO\n\n" +
        "KEY   SLUG     NAME     DESCRIPTION\n" +
        "DEMO  website  Website  Demo repo\n",
    );
  });

  test("uses plural noun and no scope when there are several rows without a project", async () => {
    const repoB = {
      ...repoA,
      slug: "api",
      name: "API",
      description: "",
    };
    const list = vi.fn().mockResolvedValue(lastPage([repoA, repoB]));
    mockedClientForContext.mockResolvedValue({
      repositories: { list },
    } as never);
    setTty(true);

    await listRepositories({});

    expect(output).toBe(
      "Showing 2 repositories\n\n" +
        "KEY   SLUG     NAME     DESCRIPTION\n" +
        "DEMO  website  Website  Demo repo\n" +
        "DEMO  api      API\n",
    );
  });

  test("stops after the requested limit", async () => {
    const repoB = {
      ...repoA,
      slug: "api",
      name: "API",
      description: "",
    };
    const list = vi.fn().mockResolvedValue(morePage([repoA, repoB], 2));
    mockedClientForContext.mockResolvedValue({
      repositories: { list },
    } as never);
    setTty(false);

    await listRepositories({ limit: 1 });

    expect(list).toHaveBeenCalledTimes(1);
    expect(output).toBe("DEMO\twebsite\tWebsite\tDemo repo\n");
  });

  test("reads every page until isLastPage", async () => {
    const repoB = {
      ...repoA,
      slug: "api",
      name: "API",
      description: "",
    };
    const list = vi
      .fn()
      .mockResolvedValueOnce(morePage([repoA], 1))
      .mockResolvedValueOnce(lastPage([repoB]));
    mockedClientForContext.mockResolvedValue({
      repositories: { list },
    } as never);
    setTty(false);

    await listRepositories({});

    expect(list).toHaveBeenCalledTimes(2);
    expect(list).toHaveBeenNthCalledWith(1, {
      project: undefined,
      limit: 100,
      start: 0,
    });
    expect(list).toHaveBeenNthCalledWith(2, {
      project: undefined,
      limit: 100,
      start: 1,
    });
    expect(output).toContain("api\tAPI\t\n");
  });

  test("prints an empty message", async () => {
    const list = vi.fn().mockResolvedValue(lastPage([]));
    mockedClientForContext.mockResolvedValue({
      repositories: { list },
    } as never);
    setTty(false);

    await listRepositories({});

    expect(output).toBe("No repositories found\n");
  });

  test("prints JSON when --json is set", async () => {
    const list = vi.fn().mockResolvedValue(lastPage([repoA]));
    mockedClientForContext.mockResolvedValue({
      repositories: { list },
    } as never);
    setTty(true);

    await listRepositories({ json: true });

    expect(JSON.parse(output)).toEqual([
      {
        key: "DEMO",
        slug: "website",
        name: "Website",
        description: "Demo repo",
        defaultBranch: "master",
      },
    ]);
  });
});

describe("viewRepository", () => {
  function mockViewClient(
    ref: Record<string, unknown>,
    defaultBranch: Record<string, unknown> = { displayId: "master" },
  ) {
    const get = vi.fn().mockReturnValue({
      json: vi.fn().mockResolvedValue(ref),
    });
    const getDefault = vi.fn().mockResolvedValue(defaultBranch);
    mockedClientForContext.mockResolvedValue({
      http: { api: { get } },
      branches: { getDefault },
    } as never);
    return { get, getDefault };
  }

  test("prints the TTY view with key, slug, name and default branch", async () => {
    const { get, getDefault } = mockViewClient({
      key: "DEMO",
      slug: "website",
      name: "Website",
      description: "Demo repo",
    });
    setTty(true);

    await viewRepository({ repo: "DEMO/website" });

    expect(get).toHaveBeenCalledWith("projects/DEMO/repos/website");
    expect(getDefault).toHaveBeenCalledWith({
      project: "DEMO",
      repository: "website",
    });
    expect(output).toBe(
      "DEMO/website (Website)\n" +
        "  description: Demo repo\n" +
        "  default branch: master\n",
    );
  });

  test("omits an empty description in the TTY view", async () => {
    mockViewClient({ key: "DEMO", slug: "website", name: "Website" });
    setTty(true);

    await viewRepository({ repo: "DEMO/website" });

    expect(output).toBe("DEMO/website (Website)\n  default branch: master\n");
  });

  test("prints key/value lines when stdout is not a TTY", async () => {
    mockViewClient(
      {
        key: "DEMO",
        slug: "website",
        name: "Website",
        description: "Demo repo",
      },
      {},
    );
    setTty(false);

    await viewRepository({ repo: "DEMO/website" });

    expect(output).toBe(
      "key:\tDEMO\n" +
        "slug:\twebsite\n" +
        "name:\tWebsite\n" +
        "description:\tDemo repo\n" +
        "default_branch:\t\n",
    );
  });

  test("prints raw JSON when --json is set and skips the default-branch lookup", async () => {
    const ref = { key: "DEMO", slug: "website", name: "Website" };
    const { getDefault } = mockViewClient(ref);
    setTty(true);

    await viewRepository({ repo: "DEMO/website", json: true });

    expect(JSON.parse(output)).toEqual(ref);
    expect(getDefault).not.toHaveBeenCalled();
  });

  test("rejects a malformed --repo before calling the API", async () => {
    await expect(viewRepository({ repo: "website" })).rejects.toThrow(
      /expects project\/slug/,
    );
  });
});
