import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { clientForContext } from "../../../cli/context.js";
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

const branchA = { displayId: "feature/landing", default: false };
const branchB = { displayId: "master", default: true };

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

describe("listBranches", () => {
  function mockList(values: Record<string, unknown>[]) {
    const list = vi
      .fn()
      .mockResolvedValue({ branches: lastPage(values), defaultBranch: null });
    mockedClientForContext.mockResolvedValue({
      branches: { list },
    } as never);
    return list;
  }

  test("prints the marked list in a TTY", async () => {
    const list = mockList([branchA, branchB]);
    setTty(true);

    await listBranches({ repo: "DEMO/website", filter: "feature" });

    expect(list).toHaveBeenCalledWith({
      project: "DEMO",
      repository: "website",
      filterText: "feature",
      limit: 100,
      start: 0,
    });
    expect(output).toBe("  feature/landing\n* master\n");
  });

  test("prints plain names when stdout is not a TTY", async () => {
    mockList([branchA, branchB]);
    setTty(false);

    await listBranches({ repo: "DEMO/website" });

    expect(output).toBe("feature/landing\nmaster\n");
  });

  test("stops after the requested limit", async () => {
    const list = vi.fn().mockResolvedValue({
      branches: morePage([branchA, branchB], 2),
      defaultBranch: null,
    });
    mockedClientForContext.mockResolvedValue({
      branches: { list },
    } as never);
    setTty(false);

    await listBranches({ repo: "DEMO/website", limit: 1 });

    expect(list).toHaveBeenCalledTimes(1);
    expect(output).toBe("feature/landing\n");
  });

  test("walks all pages", async () => {
    const list = vi
      .fn()
      .mockResolvedValueOnce({
        branches: morePage([branchA], 1),
        defaultBranch: null,
      })
      .mockResolvedValueOnce({
        branches: lastPage([branchB]),
        defaultBranch: null,
      });
    mockedClientForContext.mockResolvedValue({
      branches: { list },
    } as never);
    setTty(false);

    await listBranches({ repo: "DEMO/website" });

    expect(list).toHaveBeenCalledTimes(2);
    expect(output).toBe("feature/landing\nmaster\n");
  });

  test("prints an empty message", async () => {
    mockList([]);
    setTty(false);

    await listBranches({ repo: "DEMO/website" });

    expect(output).toBe("No branches found\n");
  });

  test("prints JSON when --json is set", async () => {
    mockList([branchA]);
    setTty(true);

    await listBranches({ repo: "DEMO/website", json: true });

    expect(JSON.parse(output)).toEqual([branchA]);
  });

  test("rejects a missing --repo", async () => {
    await expect(listBranches({})).rejects.toThrow(
      "--repo org/slug is required",
    );
  });
});
