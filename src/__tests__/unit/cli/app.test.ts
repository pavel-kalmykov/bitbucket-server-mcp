import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { Writable } from "node:stream";
import { errorMessage, runCli } from "../../../cli/app.js";
import { clientForContext } from "../../../cli/context.js";
import { readHosts, writeHosts } from "../../../cli/config.js";
import { loadToken, saveToken, deleteToken } from "../../../cli/keyring.js";

vi.mock("../../../cli/context.js", () => ({
  clientForContext: vi.fn(),
}));
vi.mock("../../../cli/config.js", () => ({
  readHosts: vi.fn(),
  writeHosts: vi.fn(),
}));
vi.mock("../../../cli/keyring.js", () => ({
  KeyringError: class KeyringError extends Error {},
  loadToken: vi.fn(),
  saveToken: vi.fn(),
  deleteToken: vi.fn(),
}));

const mockedClientForContext = vi.mocked(clientForContext);
const mockedReadHosts = vi.mocked(readHosts);
const mockedWriteHosts = vi.mocked(writeHosts);
const mockedLoadToken = vi.mocked(loadToken);
const mockedSaveToken = vi.mocked(saveToken);
const mockedDeleteToken = vi.mocked(deleteToken);

const lastPage = (values: Record<string, unknown>[]) => ({
  values,
  isLastPage: true,
});

const repo = {
  key: "DEMO",
  slug: "website",
  name: "Website",
  description: "Demo repo",
  defaultBranch: { displayId: "master" },
};
const branch = { displayId: "master", default: true };
const pr = {
  id: 1,
  title: "Add landing page",
  state: "OPEN",
  author: { user: { displayName: "Admin" } },
  fromRef: { displayId: "feature/landing" },
  toRef: { displayId: "master" },
};

let cliOutput = "";

function fakeProcess() {
  const out = { stdout: "", stderr: "" };
  const stdout = new Writable({
    write(chunk, _encoding, callback) {
      out.stdout += String(chunk);
      callback();
    },
  });
  const stderr = new Writable({
    write(chunk, _encoding, callback) {
      out.stderr += String(chunk);
      callback();
    },
  });
  const proc = {
    stdout,
    stderr,
    env: {},
    exitCode: undefined as number | string | null | undefined,
  };
  return { proc: proc as unknown as NodeJS.Process, out };
}

function fakeClient(partial: Record<string, unknown>): void {
  mockedClientForContext.mockResolvedValue(partial as never);
}

beforeEach(() => {
  vi.stubEnv("BITBUCKET_URL", "");
  vi.stubEnv("BITBUCKET_TOKEN", "");
  cliOutput = "";
  vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
    cliOutput += String(chunk);
    return true;
  });
  Object.defineProperty(process.stdout, "isTTY", {
    value: false,
    configurable: true,
  });
  mockedReadHosts.mockResolvedValue({ active: "", hosts: {} });
  mockedWriteHosts.mockResolvedValue(undefined);
  mockedLoadToken.mockResolvedValue(undefined);
  mockedSaveToken.mockResolvedValue(undefined);
  mockedDeleteToken.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
  delete (process.stdout as { isTTY?: boolean }).isTTY;
});

describe("errorMessage", () => {
  test("uses the message of an Error", () => {
    expect(errorMessage(new Error("boom"))).toBe("boom");
  });

  test("stringifies a non-Error value", () => {
    expect(errorMessage("boom")).toBe("boom");
  });
});

describe("runCli", () => {
  test("prints the root help", async () => {
    const { proc, out } = fakeProcess();

    await runCli(["--help"], proc);

    expect(out.stdout).toContain("Bitbucket Server from the terminal");
    expect(out.stdout).toContain("bbs pr list|view ...");
    expect(out.stdout).toContain("bbs auth login|status|logout ...");
  });

  test("prints subcommand help", async () => {
    const { proc, out } = fakeProcess();

    await runCli(["auth", "login", "--help"], proc);

    expect(out.stdout).toContain("Log in to a Bitbucket Server instance");
    expect(out.stdout).toContain("--config-token");
  });

  test("prints an argument error with exit code 2", async () => {
    const { proc, out } = fakeProcess();

    await runCli(["pr", "list", "--state", "BOGUS"], proc);

    expect(out.stderr).toContain("BOGUS");
    expect(proc.exitCode).toBe(2);
  });

  test("prints a runtime error with exit code 1", async () => {
    const { proc, out } = fakeProcess();

    await runCli(["auth", "login", "--token", "pat"], proc);

    expect(out.stderr).toContain(
      "Error: --url is required when using --token.",
    );
    expect(proc.exitCode).toBe(1);
  });

  test("runs repo list and repo view", async () => {
    const list = vi.fn().mockResolvedValue(lastPage([repo]));
    const get = vi.fn().mockReturnValue({
      json: vi.fn().mockResolvedValue(repo),
    });
    const getDefault = vi.fn().mockResolvedValue({ displayId: "master" });
    fakeClient({
      repositories: { list },
      http: { api: { get } },
      branches: { getDefault },
    });

    await runCli(["repo", "list", "--project", "DEMO"], fakeProcess().proc);
    expect(list).toHaveBeenCalledWith({
      project: "DEMO",
      limit: 100,
      start: 0,
    });
    expect(cliOutput).toContain("DEMO\twebsite\tWebsite\tDemo repo");

    await runCli(["repo", "view", "DEMO/website"], fakeProcess().proc);
    expect(cliOutput).toContain("key:\tDEMO");
  });

  test("runs branch list", async () => {
    const list = vi
      .fn()
      .mockResolvedValue({ branches: lastPage([branch]), defaultBranch: null });
    fakeClient({ branches: { list } });

    await runCli(
      ["branch", "list", "--repo", "DEMO/website"],
      fakeProcess().proc,
    );

    expect(cliOutput).toBe("master\n");
  });

  test("runs pr list with flags and pr view", async () => {
    const list = vi.fn().mockResolvedValue(lastPage([pr]));
    const get = vi.fn().mockResolvedValue(pr);
    fakeClient({ pullRequests: { list, get } });

    await runCli(
      [
        "pr",
        "list",
        "--repo",
        "DEMO/website",
        "--state",
        "MERGED",
        "--limit",
        "2",
        "--json",
      ],
      fakeProcess().proc,
    );
    expect(list).toHaveBeenCalledWith({
      project: "DEMO",
      repository: "website",
      state: "MERGED",
      limit: 2,
      start: 0,
    });

    await runCli(
      ["pr", "view", "1", "--repo", "DEMO/website", "--json"],
      fakeProcess().proc,
    );
    expect(get).toHaveBeenCalledWith({
      project: "DEMO",
      repository: "website",
      prId: 1,
    });
  });

  test("runs auth status and auth logout", async () => {
    await runCli(["auth", "status"], fakeProcess().proc);
    expect(cliOutput).toContain("Not logged in");

    cliOutput = "";
    await runCli(["auth", "logout"], fakeProcess().proc);
    expect(cliOutput).toBe("Not logged in.\n");
  });

  test("runs auth login with --config-token", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        status: 200,
        ok: true,
        headers: { get: () => "pavel" },
      }),
    );
    let stored = { active: "", hosts: {} };
    mockedWriteHosts.mockImplementation(async (next) => {
      stored = structuredClone(next);
    });

    await runCli(
      [
        "auth",
        "login",
        "--url",
        "https://host/",
        "--token",
        "pat",
        "--config-token",
      ],
      fakeProcess().proc,
    );

    expect(stored).toEqual({
      active: "https://host",
      hosts: {
        "https://host": {
          user: "pavel",
          token_in_file: true,
          token: "pat",
        },
      },
    });
    expect(mockedSaveToken).not.toHaveBeenCalled();
  });
});
