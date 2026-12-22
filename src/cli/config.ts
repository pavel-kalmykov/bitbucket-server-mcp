import { homedir } from "node:os";
import { join } from "node:path";
import { mkdir, readFile, writeFile, chmod } from "node:fs/promises";
import { parse, stringify } from "yaml";

/**
 * Per-OS config directory, mirroring gh: XDG_CONFIG_HOME or ~/.config on
 * macOS and Linux (gh stores its hosts.yml there even on macOS), %APPDATA%
 * on Windows. Empty values mean unset, as the XDG spec requires.
 */
export function configDir(): string {
  if (process.platform === "win32") {
    return process.env.APPDATA || join(homedir(), "AppData", "Roaming");
  }
  return process.env.XDG_CONFIG_HOME || join(homedir(), ".config");
}

export interface HostConfig {
  user?: string;
  default_project?: string;
  token_in_file?: boolean;
  /** Only when token_in_file is true; the keyring is unavailable there. */
  token?: string;
}

export interface Hosts {
  active: string;
  hosts: Record<string, HostConfig>;
}

export function hostsFile(): string {
  return join(configDir(), "bbs", "hosts.yml");
}

export async function readHosts(): Promise<Hosts> {
  try {
    const raw = await readFile(hostsFile(), "utf8");
    const parsed = parse(raw) as Partial<Hosts> | null;
    if (
      !parsed ||
      typeof parsed.active !== "string" ||
      !parsed.active ||
      typeof parsed.hosts !== "object" ||
      parsed.hosts === null ||
      Array.isArray(parsed.hosts)
    ) {
      return { active: "", hosts: {} };
    }
    return parsed as Hosts;
  } catch {
    return { active: "", hosts: {} };
  }
}

export async function writeHosts(hosts: Hosts): Promise<void> {
  const file = hostsFile();
  await mkdir(join(file, ".."), { recursive: true });
  await writeFile(file, stringify(hosts), { mode: 0o600 });
  await chmod(file, 0o600);
}
