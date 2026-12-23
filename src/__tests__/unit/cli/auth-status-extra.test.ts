import { describe, test, expect, vi } from "vitest";
import { authLogout, authStatus } from "../../../cli/commands/impl/auth.js";
import type { AuthDeps } from "../../../cli/commands/impl/auth.js";
import type { Hosts } from "../../../cli/config.js";

function depsFor(
  hosts: Hosts,
  overrides: AuthDeps = {},
): { deps: AuthDeps; out: string[]; deleteToken: ReturnType<typeof vi.fn> } {
  const out: string[] = [];
  const deleteToken = vi.fn(async () => undefined);
  return {
    deps: {
      env: {},
      readHosts: async () => structuredClone(hosts),
      writeHosts: async () => undefined,
      loadToken: async () => undefined,
      deleteToken,
      write: (text) => {
        out.push(text);
      },
      ...overrides,
    },
    out,
    deleteToken,
  };
}

describe("authStatus edge cases", () => {
  test("does not warn when only BITBUCKET_URL is set", async () => {
    const { deps, out } = depsFor(
      { active: "", hosts: {} },
      { env: { BITBUCKET_URL: "https://env.example.com" } },
    );
    await authStatus(deps);
    expect(out.join("")).toBe("- Not logged in. Run `bbs auth login`.\n");
  });

  test("prints only the env warning when both env vars are set and no host is active", async () => {
    const { deps, out } = depsFor(
      { active: "", hosts: {} },
      {
        env: {
          BITBUCKET_URL: "https://env.example.com",
          BITBUCKET_TOKEN: "env-token",
        },
      },
    );
    await authStatus(deps);
    expect(out.join("")).toBe(
      "! BITBUCKET_URL and BITBUCKET_TOKEN are set; stored logins are ignored.\n" +
        "  Run `unset BITBUCKET_URL BITBUCKET_TOKEN` to use the stored login.\n",
    );
  });

  test("reports an active host that has no config entry", async () => {
    const { deps, out } = depsFor({
      active: "https://host",
      hosts: {},
    });
    await authStatus(deps);
    expect(out.join("")).toBe(
      "https://host\n  - Not logged in. Run `bbs auth login`.\n",
    );
  });

  test("does not treat a config-file entry without a token as logged in", async () => {
    const { deps, out } = depsFor({
      active: "https://host",
      hosts: {
        "https://host": { user: "pavel", token_in_file: true },
      },
    });
    await authStatus(deps);
    expect(out.join("")).toBe(
      "https://host\n  x No token stored for pavel. Run `bbs auth login` again.\n",
    );
  });

  test("reports a keyring token for the active host", async () => {
    const { deps, out } = depsFor(
      {
        active: "https://host",
        hosts: { "https://host": { user: "pavel" } },
      },
      { loadToken: async () => "keyring-token" },
    );
    await authStatus(deps);
    expect(out.join("")).toBe(
      "https://host\n  + Logged in as pavel (keyring)\n",
    );
  });
});

describe("authLogout edge cases", () => {
  test("handles an active host with no config entry", async () => {
    const { deps, out, deleteToken } = depsFor({
      active: "https://host",
      hosts: {},
    });
    await authLogout(deps);
    expect(deleteToken).toHaveBeenCalledWith("https://host");
    expect(out.join("")).toBe("Logged out from https://host.\n");
  });
});
