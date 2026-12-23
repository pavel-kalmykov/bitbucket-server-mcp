import { describe, test, expect, beforeEach, afterEach } from "vitest";
import { chmod, mkdir, mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { homedir, tmpdir } from "node:os";
import {
  configDir,
  hostsFile,
  readHosts,
  writeHosts,
} from "../../../cli/config.js";

const savedEnv = { ...process.env };
const platformDescriptor = Object.getOwnPropertyDescriptor(
  process,
  "platform",
) as PropertyDescriptor;

function setPlatform(platform: NodeJS.Platform): void {
  Object.defineProperty(process, "platform", {
    value: platform,
    configurable: true,
  });
}

describe("configDir (platform x environment)", () => {
  beforeEach(() => {
    process.env = { ...savedEnv };
    delete process.env.APPDATA;
    delete process.env.XDG_CONFIG_HOME;
    Object.defineProperty(process, "platform", platformDescriptor);
  });

  afterEach(() => {
    process.env = { ...savedEnv };
    Object.defineProperty(process, "platform", platformDescriptor);
  });

  test.each<{
    name: string;
    platform: NodeJS.Platform;
    env: Record<string, string>;
    expected: string;
  }>([
    {
      name: "win32 without APPDATA uses the roaming profile",
      platform: "win32",
      env: {},
      expected: join(homedir(), "AppData", "Roaming"),
    },
    {
      name: "win32 with APPDATA uses it",
      platform: "win32",
      env: { APPDATA: "/custom/appdata" },
      expected: "/custom/appdata",
    },
    {
      name: "win32 with empty APPDATA falls back to the roaming profile",
      platform: "win32",
      env: { APPDATA: "" },
      expected: join(homedir(), "AppData", "Roaming"),
    },
    {
      name: "darwin without XDG_CONFIG_HOME uses ~/.config",
      platform: "darwin",
      env: {},
      expected: join(homedir(), ".config"),
    },
    {
      name: "darwin with XDG_CONFIG_HOME uses it",
      platform: "darwin",
      env: { XDG_CONFIG_HOME: "/custom/xdg" },
      expected: "/custom/xdg",
    },
    {
      name: "darwin with empty XDG_CONFIG_HOME falls back to ~/.config",
      platform: "darwin",
      env: { XDG_CONFIG_HOME: "" },
      expected: join(homedir(), ".config"),
    },
    {
      name: "linux without XDG_CONFIG_HOME uses ~/.config",
      platform: "linux",
      env: {},
      expected: join(homedir(), ".config"),
    },
    {
      name: "linux with XDG_CONFIG_HOME uses it",
      platform: "linux",
      env: { XDG_CONFIG_HOME: "/custom/xdg" },
      expected: "/custom/xdg",
    },
    {
      name: "linux with empty XDG_CONFIG_HOME falls back to ~/.config",
      platform: "linux",
      env: { XDG_CONFIG_HOME: "" },
      expected: join(homedir(), ".config"),
    },
  ])("$name", ({ platform, env, expected }) => {
    setPlatform(platform);
    Object.assign(process.env, env);
    expect(configDir()).toBe(expected);
  });
});

describe("hosts.yml storage", () => {
  let dir = "";

  beforeEach(async () => {
    process.env = { ...savedEnv };
    Object.defineProperty(process, "platform", platformDescriptor);
    delete process.env.APPDATA;
    delete process.env.XDG_CONFIG_HOME;
    dir = await mkdtemp(join(tmpdir(), "bbs-cli-config-"));
    process.env.XDG_CONFIG_HOME = dir;
    process.env.APPDATA = dir;
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
    process.env = { ...savedEnv };
    Object.defineProperty(process, "platform", platformDescriptor);
  });

  test("round-trips the active host and per-host settings", async () => {
    const hosts = {
      active: "https://git.example.com",
      hosts: {
        "https://git.example.com": {
          user: "pavel",
          default_project: "PROJ",
          token_in_file: true,
          token: "secret",
        },
      },
    };
    await writeHosts(hosts);
    expect(await readHosts()).toEqual(hosts);
  });

  test("writes hosts.yml under the config directory with mode 0600", async () => {
    await writeHosts({ active: "", hosts: {} });
    expect(hostsFile()).toBe(join(dir, "bbs", "hosts.yml"));
    const info = await stat(hostsFile());
    expect(info.mode & 0o777).toBe(0o600);
  });

  test("tightens permissions to 0600 when overwriting a file with looser mode", async () => {
    await mkdir(join(dir, "bbs"), { recursive: true });
    await writeFile(hostsFile(), "active: ''\nhosts: {}\n");
    await chmod(hostsFile(), 0o644);
    await writeHosts({ active: "", hosts: {} });
    const info = await stat(hostsFile());
    expect(info.mode & 0o777).toBe(0o600);
  });

  test("returns an empty state when hosts.yml does not exist", async () => {
    expect(await readHosts()).toEqual({ active: "", hosts: {} });
  });

  test.each([
    { name: "invalid YAML", content: "hosts: [unclosed" },
    { name: "an empty file", content: "" },
    { name: "no active host", content: "hosts: {}" },
    { name: "no hosts map", content: "active: https://git.example.com" },
    {
      name: "a null hosts map",
      content: "active: https://git.example.com\nhosts: null",
    },
    {
      name: "an array hosts map",
      content: "active: https://git.example.com\nhosts: []",
    },
    {
      name: "a string hosts map",
      content: "active: https://git.example.com\nhosts: nope",
    },
  ])("returns an empty state for $name", async ({ content }) => {
    await mkdir(join(dir, "bbs"), { recursive: true });
    await writeFile(hostsFile(), content);
    expect(await readHosts()).toEqual({ active: "", hosts: {} });
  });
});
