import { describe, test, expect, vi, afterEach } from "vitest";
import { Readable } from "node:stream";
import { authLogin } from "../../../cli/commands/impl/auth.js";
import type { AuthDeps } from "../../../cli/commands/impl/auth.js";

function okFetch() {
  const fetchMock = vi.fn().mockResolvedValue({
    status: 200,
    ok: true,
    headers: { get: () => "pavel" },
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function captureDeps(overrides: AuthDeps = {}) {
  const writes: string[] = [];
  const saveToken = vi.fn(async () => undefined);
  const deps: AuthDeps = {
    env: {},
    readHosts: async () => ({ active: "", hosts: {} }),
    writeHosts: async () => undefined,
    saveToken,
    write: (text) => {
      writes.push(text);
    },
    ...overrides,
  };
  return { deps, writes, saveToken };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("authLogin output and request", () => {
  test("validates with a bearer header and stores the token in the keyring by default", async () => {
    const fetchMock = okFetch();
    const { deps, writes, saveToken } = captureDeps();

    await authLogin(
      { url: "https://host/", token: "pat", configToken: false },
      deps,
    );

    expect(fetchMock).toHaveBeenCalledWith(
      "https://host/rest/api/1.0/projects?limit=1",
      { headers: { Authorization: "Bearer pat" } },
    );
    expect(saveToken).toHaveBeenCalledWith("https://host", "pat");
    expect(writes.join("")).toBe(
      "Validating the token...\nLogged in as pavel on https://host\n",
    );
  });

  test("warns when storing the token in hosts.yml", async () => {
    okFetch();
    const { deps, writes, saveToken } = captureDeps();

    await authLogin(
      { url: "https://host", token: "pat", configToken: true },
      deps,
    );

    expect(saveToken).not.toHaveBeenCalled();
    expect(writes.join("")).toContain("Token stored in hosts.yml (0600)");
  });

  test("stdin login stores the token in the keyring by default", async () => {
    okFetch();
    const { deps, saveToken } = captureDeps({
      stdin: Readable.from([Buffer.from("pat\n")]),
    });

    await authLogin(
      { url: "https://host", stdin: true, configToken: false },
      deps,
    );

    expect(saveToken).toHaveBeenCalledWith("https://host", "pat");
  });
});
