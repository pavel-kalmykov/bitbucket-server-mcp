import { describe, test, expect, vi } from "vitest";
import { resolveContext } from "../../../cli/context.js";
import { KeyringError } from "../../../cli/keyring.js";
import type { HostConfig, Hosts } from "../../../cli/config.js";

const HOST = "https://git.example.com";

function storedHosts(config: HostConfig): Hosts {
  return { active: HOST, hosts: { [HOST]: config } };
}

describe("resolveContext (decision table: environment x stored login)", () => {
  test("prefers the environment credentials over a stored login", async () => {
    const loadToken = vi.fn(async () => "keyring-token");
    const ctx = await resolveContext({
      env: {
        BITBUCKET_URL: "https://env.example.com",
        BITBUCKET_TOKEN: "env-token",
      },
      readHosts: async () => storedHosts({ user: "pavel" }),
      loadToken,
    });
    expect(ctx).toEqual({
      baseUrl: "https://env.example.com",
      token: "env-token",
      source: "env",
    });
    expect(loadToken).not.toHaveBeenCalled();
  });

  test.each<{ name: string; env: NodeJS.ProcessEnv }>([
    { name: "URL only", env: { BITBUCKET_URL: "https://env.example.com" } },
    { name: "token only", env: { BITBUCKET_TOKEN: "env-token" } },
    {
      name: "empty token",
      env: {
        BITBUCKET_URL: "https://env.example.com",
        BITBUCKET_TOKEN: "",
      },
    },
    {
      name: "empty URL",
      env: { BITBUCKET_URL: "", BITBUCKET_TOKEN: "env-token" },
    },
  ])(
    "incomplete environment ($name) falls back to the stored login",
    async ({ env }) => {
      const ctx = await resolveContext({
        env,
        readHosts: async () =>
          storedHosts({ user: "pavel", default_project: "PROJ" }),
        loadToken: async () => "keyring-token",
      });
      expect(ctx).toEqual({
        baseUrl: HOST,
        token: "keyring-token",
        source: "keyring",
        defaultProject: "PROJ",
      });
    },
  );

  test("uses the keyring token and carries default_project", async () => {
    const ctx = await resolveContext({
      env: {},
      readHosts: async () =>
        storedHosts({ user: "pavel", default_project: "PROJ" }),
      loadToken: async () => "keyring-token",
    });
    expect(ctx).toEqual({
      baseUrl: HOST,
      token: "keyring-token",
      source: "keyring",
      defaultProject: "PROJ",
    });
  });

  test("uses the file token when token_in_file is set, without touching the keyring", async () => {
    const loadToken = vi.fn(async (): Promise<string | undefined> => {
      throw new KeyringError("keyring down");
    });
    const ctx = await resolveContext({
      env: {},
      readHosts: async () =>
        storedHosts({
          user: "pavel",
          default_project: "PROJ",
          token_in_file: true,
          token: "file-token",
        }),
      loadToken,
    });
    expect(ctx).toEqual({
      baseUrl: HOST,
      token: "file-token",
      source: "file",
      defaultProject: "PROJ",
    });
    expect(loadToken).not.toHaveBeenCalled();
  });

  test("fails with a re-login message when the keyring has no token", async () => {
    await expect(
      resolveContext({
        env: {},
        readHosts: async () => storedHosts({ user: "pavel" }),
        loadToken: async () => undefined,
      }),
    ).rejects.toThrow(
      /No stored token for pavel on https:\/\/git\.example\.com\. Run `bbs auth login` again\./,
    );
  });

  test("propagates a keyring failure instead of treating it as a missing token", async () => {
    const failure = new KeyringError(
      "Reading the token failed for https://git.example.com: store down",
    );
    await expect(
      resolveContext({
        env: {},
        readHosts: async () => storedHosts({ user: "pavel" }),
        loadToken: async () => {
          throw failure;
        },
      }),
    ).rejects.toBe(failure);
  });

  test("fails when neither environment nor a stored login exist", async () => {
    await expect(
      resolveContext({
        env: {},
        readHosts: async () => ({ active: "", hosts: {} }),
        loadToken: async () => undefined,
      }),
    ).rejects.toThrow(/Not logged in\. Run `bbs auth login`/);
  });

  test("treats an active host without a user as not logged in", async () => {
    const loadToken = vi.fn(async () => "unused");
    await expect(
      resolveContext({
        env: {},
        readHosts: async () => ({ active: HOST, hosts: { [HOST]: {} } }),
        loadToken,
      }),
    ).rejects.toThrow(/Not logged in/);
    expect(loadToken).not.toHaveBeenCalled();
  });
});
