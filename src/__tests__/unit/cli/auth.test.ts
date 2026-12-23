import { describe, test, expect, vi } from "vitest";
import { http, HttpResponse } from "msw";
import {
  authLogin,
  authLogout,
  authStatus,
  normalizeBaseUrl,
} from "../../../cli/commands/impl/auth.js";
import type { AuthDeps } from "../../../cli/commands/impl/auth.js";
import { KeyringError } from "../../../cli/keyring.js";
import type { HostConfig, Hosts } from "../../../cli/config.js";
import { setupHttpCapture } from "../../fixtures/http-test-utils.js";

const { server } = setupHttpCapture();
const HOST = "https://git.example.com";

function hostsWith(config: HostConfig): Hosts {
  return { active: HOST, hosts: { [HOST]: config } };
}

function serveLoginAs(user: string, urls: string[]): void {
  server.use(
    http.get("https://host/rest/api/1.0/projects", ({ request }) => {
      urls.push(request.url);
      return HttpResponse.json({}, { headers: { "x-ausername": user } });
    }),
  );
}

describe("normalizeBaseUrl", () => {
  test.each([
    ["https://host", "https://host"],
    ["https://host/", "https://host"],
    ["https://host//", "https://host"],
    ["https://host/bitbucket/", "https://host/bitbucket"],
    ["", ""],
    ["///", ""],
  ])("normalizes '%s' to '%s'", (input, expected) => {
    expect(normalizeBaseUrl(input)).toBe(expected);
  });
});

describe("authLogin", () => {
  test.each(["", "/", "//"])(
    "normalizes a trailing-slash URL variant '%s' to the same credential",
    async (suffix) => {
      const urls: string[] = [];
      serveLoginAs("pavel", urls);
      let stored: Hosts = { active: "", hosts: {} };
      const saveToken = vi.fn<(host: string, token: string) => Promise<void>>(
        async () => undefined,
      );
      const deps: AuthDeps = {
        readHosts: async () => structuredClone(stored),
        writeHosts: async (next) => {
          stored = structuredClone(next);
        },
        saveToken,
        write: () => undefined,
      };

      await authLogin({ url: `https://host${suffix}`, token: "pat" }, deps);

      expect(urls).toEqual(["https://host/rest/api/1.0/projects?limit=1"]);
      expect(saveToken).toHaveBeenCalledWith("https://host", "pat");
      expect(stored).toEqual({
        active: "https://host",
        hosts: { "https://host": { user: "pavel" } },
      });
    },
  );

  test("stores the token in hosts.yml under the normalized host with --config-token", async () => {
    const urls: string[] = [];
    serveLoginAs("pavel", urls);
    let stored: Hosts = { active: "", hosts: {} };
    const saveToken = vi.fn<(host: string, token: string) => Promise<void>>(
      async () => undefined,
    );
    const deps: AuthDeps = {
      readHosts: async () => structuredClone(stored),
      writeHosts: async (next) => {
        stored = structuredClone(next);
      },
      saveToken,
      write: () => undefined,
    };

    await authLogin(
      { url: "https://host//", token: "pat", configToken: true },
      deps,
    );

    expect(saveToken).not.toHaveBeenCalled();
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
  });

  test("clears a previous token kept in hosts.yml when logging in to the keyring", async () => {
    const urls: string[] = [];
    serveLoginAs("pavel", urls);
    let stored: Hosts = {
      active: "https://host",
      hosts: {
        "https://host": {
          user: "pavel",
          default_project: "PROJ",
          token_in_file: true,
          token: "old",
        },
      },
    };
    const saveToken = vi.fn<(host: string, token: string) => Promise<void>>(
      async () => undefined,
    );
    const deps: AuthDeps = {
      readHosts: async () => structuredClone(stored),
      writeHosts: async (next) => {
        stored = structuredClone(next);
      },
      saveToken,
      write: () => undefined,
    };

    await authLogin({ url: "https://host", token: "new" }, deps);

    expect(saveToken).toHaveBeenCalledWith("https://host", "new");
    expect(stored.hosts["https://host"]).toEqual({
      user: "pavel",
      default_project: "PROJ",
    });
  });
});

describe("authStatus", () => {
  test("reports environment variables and the stored login together", async () => {
    const out: string[] = [];
    await authStatus({
      env: {
        BITBUCKET_URL: "https://env.example.com",
        BITBUCKET_TOKEN: "env-token",
      },
      readHosts: async () => hostsWith({ user: "pavel" }),
      loadToken: async () => "keyring-token",
      write: (text) => {
        out.push(text);
      },
    });
    expect(out.join("")).toBe(
      "! BITBUCKET_URL and BITBUCKET_TOKEN are set; stored logins are ignored.\n" +
        "  Run `unset BITBUCKET_URL BITBUCKET_TOKEN` to use the stored login.\n" +
        `\n${HOST}\n` +
        "  + Logged in as pavel (keyring)\n",
    );
  });

  test("reports a keyring login without environment variables", async () => {
    const out: string[] = [];
    await authStatus({
      env: {},
      readHosts: async () => hostsWith({ user: "pavel" }),
      loadToken: async () => "keyring-token",
      write: (text) => {
        out.push(text);
      },
    });
    expect(out.join("")).toBe(
      `${HOST}\n` + "  + Logged in as pavel (keyring)\n",
    );
  });

  test("reports a file-stored token without touching the keyring", async () => {
    const out: string[] = [];
    const loadToken = vi.fn(async (): Promise<string | undefined> => {
      throw new KeyringError("keyring down");
    });
    await authStatus({
      env: {},
      readHosts: async () =>
        hostsWith({ user: "pavel", token_in_file: true, token: "file-token" }),
      loadToken,
      write: (text) => {
        out.push(text);
      },
    });
    expect(out.join("")).toBe(
      `${HOST}\n` + "  + Logged in as pavel (hosts.yml, 0600)\n",
    );
    expect(loadToken).not.toHaveBeenCalled();
  });

  test("surfaces a keyring failure instead of reporting a missing token", async () => {
    const failure = new KeyringError(
      "Reading the token failed for https://git.example.com: store down",
    );
    await expect(
      authStatus({
        env: {},
        readHosts: async () => hostsWith({ user: "pavel" }),
        loadToken: async () => {
          throw failure;
        },
        write: () => undefined,
      }),
    ).rejects.toBe(failure);
  });

  test("reports a missing token when the keyring has no entry", async () => {
    const out: string[] = [];
    await authStatus({
      env: {},
      readHosts: async () => hostsWith({ user: "pavel" }),
      loadToken: async () => undefined,
      write: (text) => {
        out.push(text);
      },
    });
    expect(out.join("")).toBe(
      `${HOST}\n` +
        "  x No token stored for pavel. Run `bbs auth login` again.\n",
    );
  });

  test("reports not logged in when there is no environment or stored login", async () => {
    const out: string[] = [];
    await authStatus({
      env: {},
      readHosts: async () => ({ active: "", hosts: {} }),
      loadToken: async () => undefined,
      write: (text) => {
        out.push(text);
      },
    });
    expect(out.join("")).toBe("- Not logged in. Run `bbs auth login`.\n");
  });

  test("reports an active host without a user as missing login", async () => {
    const out: string[] = [];
    const loadToken = vi.fn(async () => "unused");
    await authStatus({
      env: {},
      readHosts: async () => ({ active: HOST, hosts: { [HOST]: {} } }),
      loadToken,
      write: (text) => {
        out.push(text);
      },
    });
    expect(out.join("")).toBe(
      `${HOST}\n` + "  - Not logged in. Run `bbs auth login`.\n",
    );
    expect(loadToken).not.toHaveBeenCalled();
  });
});

describe("authLogout", () => {
  test("removes the keyring token and the hosts.yml entry for the active host", async () => {
    let stored = hostsWith({ user: "pavel" });
    const deleteToken = vi.fn<(host: string) => Promise<void>>(
      async () => undefined,
    );
    const writeHosts = vi.fn<(hosts: Hosts) => Promise<void>>(async (next) => {
      stored = structuredClone(next);
    });
    const out: string[] = [];

    await authLogout({
      readHosts: async () => structuredClone(stored),
      writeHosts,
      deleteToken,
      write: (text) => {
        out.push(text);
      },
    });

    expect(deleteToken).toHaveBeenCalledWith(HOST);
    expect(writeHosts).toHaveBeenCalledWith({ active: "", hosts: {} });
    expect(stored).toEqual({ active: "", hosts: {} });
    expect(out.join("")).toBe(`Logged out pavel from ${HOST}.\n`);
  });

  test("deletes the keyring token even when hosts.yml no longer carries the user", async () => {
    let stored = hostsWith({});
    const deleteToken = vi.fn<(host: string) => Promise<void>>(
      async () => undefined,
    );
    const writeHosts = vi.fn<(hosts: Hosts) => Promise<void>>(async (next) => {
      stored = structuredClone(next);
    });
    const out: string[] = [];

    await authLogout({
      readHosts: async () => structuredClone(stored),
      writeHosts,
      deleteToken,
      write: (text) => {
        out.push(text);
      },
    });

    expect(deleteToken).toHaveBeenCalledWith(HOST);
    expect(writeHosts).toHaveBeenCalledWith({ active: "", hosts: {} });
    expect(stored).toEqual({ active: "", hosts: {} });
    expect(out.join("")).toBe(`Logged out from ${HOST}.\n`);
  });

  test("does not touch the keyring when the token lives in hosts.yml", async () => {
    let stored = hostsWith({
      user: "pavel",
      token_in_file: true,
      token: "file-token",
    });
    const deleteToken = vi.fn<(host: string) => Promise<void>>(
      async () => undefined,
    );
    const writeHosts = vi.fn<(hosts: Hosts) => Promise<void>>(async (next) => {
      stored = structuredClone(next);
    });
    const out: string[] = [];

    await authLogout({
      readHosts: async () => structuredClone(stored),
      writeHosts,
      deleteToken,
      write: (text) => {
        out.push(text);
      },
    });

    expect(deleteToken).not.toHaveBeenCalled();
    expect(writeHosts).toHaveBeenCalledWith({ active: "", hosts: {} });
    expect(stored).toEqual({ active: "", hosts: {} });
    expect(out.join("")).toBe(`Logged out pavel from ${HOST}.\n`);
  });

  test("reports not logged in without touching the store when there is no active host", async () => {
    const deleteToken = vi.fn<(host: string) => Promise<void>>(
      async () => undefined,
    );
    const writeHosts = vi.fn<(hosts: Hosts) => Promise<void>>(
      async () => undefined,
    );
    const out: string[] = [];

    await authLogout({
      readHosts: async () => ({ active: "", hosts: {} }),
      writeHosts,
      deleteToken,
      write: (text) => {
        out.push(text);
      },
    });

    expect(deleteToken).not.toHaveBeenCalled();
    expect(writeHosts).not.toHaveBeenCalled();
    expect(out.join("")).toBe("Not logged in.\n");
  });
});
