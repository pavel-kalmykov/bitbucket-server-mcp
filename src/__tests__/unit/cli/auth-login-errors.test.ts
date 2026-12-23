import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { Readable } from "node:stream";
import { authLogin, readStdinToken } from "../../../cli/commands/impl/auth.js";
import type { AuthDeps } from "../../../cli/commands/impl/auth.js";
import type { Hosts } from "../../../cli/config.js";

const createInterface = vi.hoisted(() => vi.fn());

vi.mock("node:readline/promises", () => ({
  createInterface,
}));

function depsWith(overrides: AuthDeps = {}) {
  let stored: Hosts = { active: "", hosts: {} };
  const saveToken = vi.fn<(host: string, token: string) => Promise<void>>(
    async () => undefined,
  );
  const writeHosts = vi.fn<(hosts: Hosts) => Promise<void>>(async (next) => {
    stored = structuredClone(next);
  });
  const deps: AuthDeps = {
    readHosts: async () => structuredClone(stored),
    writeHosts,
    saveToken,
    write: () => undefined,
    ...overrides,
  };
  return { deps, saveToken, writeHosts, getStored: () => stored };
}

function stubFetch(response: Record<string, unknown>): void {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
}

function okResponse(user: string) {
  return {
    status: 200,
    ok: true,
    headers: { get: () => user },
  };
}

beforeEach(() => {
  createInterface.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("authLogin validation", () => {
  test("rejects passing both a token flag and stdin", async () => {
    await expect(
      authLogin({ token: "pat", stdin: true, url: "https://host" }),
    ).rejects.toThrow("Pass the token one way");
  });

  test("rejects a token without a URL", async () => {
    await expect(authLogin({ token: "pat" })).rejects.toThrow(
      "--url is required when using --token.",
    );
  });

  test("rejects a URL that only contains slashes", async () => {
    await expect(authLogin({ url: "///", token: "pat" })).rejects.toThrow(
      "--url is required.",
    );
  });

  test("reads the token from stdin and rejects a missing URL", async () => {
    const { deps } = depsWith({
      stdin: Readable.from([Buffer.from("pat\n")]),
    });
    await expect(authLogin({ stdin: true }, deps)).rejects.toThrow(
      "--url is required when using --stdin.",
    );
  });

  test("reads the token from stdin and logs in", async () => {
    stubFetch(okResponse("pavel"));
    const { deps, saveToken } = depsWith({
      stdin: Readable.from([Buffer.from("pat\n")]),
    });
    await authLogin(
      { stdin: true, url: "https://host", configToken: true },
      deps,
    );
    expect(saveToken).not.toHaveBeenCalled();
  });

  test("rejects empty stdin", async () => {
    await expect(
      readStdinToken(Readable.from([Buffer.from("  \n")])),
    ).rejects.toThrow("No token received on stdin");
  });

  test("trims the token read from stdin", async () => {
    expect(await readStdinToken(Readable.from([Buffer.from("  pat\n")]))).toBe(
      "pat",
    );
  });
});

describe("validateToken errors", () => {
  test.each([401, 403])("rejects HTTP %s", async (status) => {
    stubFetch({
      status,
      ok: false,
      headers: { get: () => "pavel" },
    });
    const { deps } = depsWith();
    await expect(
      authLogin({ url: "https://host", token: "pat" }, deps),
    ).rejects.toThrow(`The token was rejected (${status})`);
  });

  test("rejects an unexpected HTTP status", async () => {
    stubFetch({
      status: 500,
      ok: false,
      headers: { get: () => "pavel" },
    });
    const { deps } = depsWith();
    await expect(
      authLogin({ url: "https://host", token: "pat" }, deps),
    ).rejects.toThrow(
      "Unexpected response validating the token: HTTP 500 against https://host",
    );
  });

  test("rejects a response without x-ausername", async () => {
    stubFetch({
      status: 200,
      ok: true,
      headers: { get: () => null },
    });
    const { deps } = depsWith();
    await expect(
      authLogin({ url: "https://host", token: "pat" }, deps),
    ).rejects.toThrow("did not report the user");
  });
});

describe("authLogin interactive", () => {
  test("prompts for URL and token when no flags are given", async () => {
    stubFetch(okResponse("pavel"));
    const question = vi
      .fn()
      .mockResolvedValueOnce("https://host/")
      .mockResolvedValueOnce("pat");
    const close = vi.fn();
    createInterface.mockReturnValue({ question, close });
    const { deps, saveToken } = depsWith();

    await authLogin({}, deps);

    expect(question).toHaveBeenNthCalledWith(
      1,
      "Bitbucket base URL (e.g. https://bitbucket.example.com): ",
    );
    expect(question).toHaveBeenNthCalledWith(2, "Personal access token: ");
    expect(saveToken).toHaveBeenCalledWith("https://host", "pat");
    expect(close).toHaveBeenCalledTimes(1);
  });

  test("closes the prompt and rejects an empty token answer", async () => {
    const question = vi.fn().mockResolvedValueOnce("   ");
    const close = vi.fn();
    createInterface.mockReturnValue({ question, close });
    const { deps } = depsWith();

    await expect(authLogin({ url: "https://host" }, deps)).rejects.toThrow(
      "Personal access token is required.",
    );
    expect(close).toHaveBeenCalledTimes(1);
  });

  test("rejects an empty URL answer", async () => {
    const question = vi.fn().mockResolvedValueOnce("");
    const close = vi.fn();
    createInterface.mockReturnValue({ question, close });
    const { deps } = depsWith();

    await expect(authLogin({}, deps)).rejects.toThrow(
      "Bitbucket base URL (e.g. https://bitbucket.example.com) is required.",
    );
    expect(close).toHaveBeenCalledTimes(1);
  });
});
