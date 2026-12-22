import * as readline from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { saveToken, loadToken, deleteToken } from "../../keyring.js";
import { readHosts, writeHosts } from "../../config.js";
import type { HostConfig, Hosts } from "../../config.js";

type Write = (text: string) => void;

export interface AuthDeps {
  env?: NodeJS.ProcessEnv;
  stdin?: AsyncIterable<Buffer>;
  readHosts?: () => Promise<Hosts>;
  writeHosts?: (hosts: Hosts) => Promise<void>;
  loadToken?: (host: string) => Promise<string | undefined>;
  saveToken?: (host: string, token: string) => Promise<void>;
  deleteToken?: (host: string) => Promise<void>;
  write?: Write;
}

interface ResolvedAuthDeps {
  env: NodeJS.ProcessEnv;
  readHosts: () => Promise<Hosts>;
  writeHosts: (hosts: Hosts) => Promise<void>;
  loadToken: (host: string) => Promise<string | undefined>;
  saveToken: (host: string, token: string) => Promise<void>;
  deleteToken: (host: string) => Promise<void>;
  write: Write;
}

function defaultWrite(text: string): void {
  stdout.write(text);
}

function resolveDeps(deps: AuthDeps): ResolvedAuthDeps {
  return {
    env: deps.env ?? process.env,
    readHosts: deps.readHosts ?? readHosts,
    writeHosts: deps.writeHosts ?? writeHosts,
    loadToken: deps.loadToken ?? loadToken,
    saveToken: deps.saveToken ?? saveToken,
    deleteToken: deps.deleteToken ?? deleteToken,
    write: deps.write ?? defaultWrite,
  };
}

async function prompt(rl: readline.Interface, label: string): Promise<string> {
  const answer = (await rl.question(label)).trim();
  if (!answer)
    throw new Error(`${label.replace(/:\s*$/, "").trim()} is required.`);
  return answer;
}

async function validateToken(baseUrl: string, token: string): Promise<string> {
  const response = await fetch(`${baseUrl}/rest/api/1.0/projects?limit=1`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (response.status === 401 || response.status === 403) {
    throw new Error(
      `The token was rejected (${response.status}). Check that it is a personal access token with REPO_READ.`,
    );
  }
  if (!response.ok) {
    throw new Error(
      `Unexpected response validating the token: HTTP ${response.status} against ${baseUrl}`,
    );
  }
  const username = response.headers.get("x-ausername") ?? "";
  if (!username) {
    throw new Error(
      "The server accepted the token but did not report the user (no x-ausername header).",
    );
  }
  return username;
}

export async function readStdinToken(
  input: AsyncIterable<Buffer> = stdin,
): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of input) {
    chunks.push(chunk);
  }
  const token = Buffer.concat(chunks).toString("utf8").trim();
  if (!token) {
    throw new Error(
      "No token received on stdin. Pipe it: bbs auth login --stdin < token.txt",
    );
  }
  return token;
}

async function loginInteractive(
  baseUrl: string | undefined,
  deps: AuthDeps,
): Promise<void> {
  const rl = readline.createInterface({ input: stdin, output: stdout });
  try {
    const url = baseUrl
      ? baseUrl
      : await prompt(
          rl,
          "Bitbucket base URL (e.g. https://bitbucket.example.com): ",
        );
    const token = await prompt(rl, "Personal access token: ");
    await loginStore(url, token, false, deps);
  } finally {
    rl.close();
  }
}

/**
 * The normalized URL is the hosts.yml key and the keyring service, so
 * `https://host/` and `https://host` land on the same credential.
 */
export function normalizeBaseUrl(url: string): string {
  let end = url.length;
  while (end > 0 && url[end - 1] === "/") {
    end -= 1;
  }
  return url.slice(0, end);
}

function hostConfigAfterKeyringLogin(
  existing: HostConfig | undefined,
  user: string,
): HostConfig {
  const next: HostConfig = { user };
  if (existing?.default_project) {
    next.default_project = existing.default_project;
  }
  return next;
}

async function loginStore(
  rawUrl: string,
  token: string,
  useConfigFile: boolean,
  deps: AuthDeps,
): Promise<void> {
  const d = resolveDeps(deps);
  const baseUrl = normalizeBaseUrl(rawUrl);
  if (!baseUrl) {
    throw new Error("--url is required.");
  }
  d.write("Validating the token...\n");
  const user = await validateToken(baseUrl, token);
  const hosts = await d.readHosts();
  hosts.active = baseUrl;
  if (useConfigFile) {
    hosts.hosts[baseUrl] = {
      ...hosts.hosts[baseUrl],
      user,
      token_in_file: true,
      token,
    };
  } else {
    await d.saveToken(baseUrl, token);
    hosts.hosts[baseUrl] = hostConfigAfterKeyringLogin(
      hosts.hosts[baseUrl],
      user,
    );
  }
  await d.writeHosts(hosts);
  d.write(`Logged in as ${user} on ${baseUrl}\n`);
  if (useConfigFile) {
    d.write(
      "  Token stored in hosts.yml (0600); anyone reading that file can use it.\n",
    );
  }
}

export interface LoginFlags {
  url?: string;
  token?: string;
  stdin?: boolean;
  configToken?: boolean;
}

export async function authLogin(
  flags: LoginFlags,
  deps: AuthDeps = {},
): Promise<void> {
  const explicit = [flags.token !== undefined, flags.stdin === true].filter(
    (b) => b,
  ).length;
  if (explicit > 1) {
    throw new Error(
      "Pass the token one way: --token, --stdin, or the interactive prompt.",
    );
  }
  if (flags.token !== undefined) {
    if (!flags.url) {
      throw new Error("--url is required when using --token.");
    }
    await loginStore(flags.url, flags.token, flags.configToken === true, deps);
    return;
  }
  if (flags.stdin === true) {
    const token = await readStdinToken(deps.stdin);
    if (!flags.url) {
      throw new Error("--url is required when using --stdin.");
    }
    await loginStore(flags.url, token, flags.configToken === true, deps);
    return;
  }
  await loginInteractive(flags.url, deps);
}

export async function authStatus(deps: AuthDeps = {}): Promise<void> {
  const d = resolveDeps(deps);
  const hosts = await d.readHosts();
  const envUrl = d.env.BITBUCKET_URL;
  const envToken = d.env.BITBUCKET_TOKEN;
  const lines: string[] = [];
  if (envUrl && envToken) {
    lines.push(
      "! BITBUCKET_URL and BITBUCKET_TOKEN are set; stored logins are ignored.",
      "  Run `unset BITBUCKET_URL BITBUCKET_TOKEN` to use the stored login.",
    );
  }
  if (hosts.active) {
    const config = hosts.hosts[hosts.active];
    if (lines.length > 0) lines.push("");
    lines.push(hosts.active);
    if (!config?.user) {
      lines.push("  - Not logged in. Run `bbs auth login`.");
    } else if (config.token_in_file && config.token) {
      lines.push(`  + Logged in as ${config.user} (hosts.yml, 0600)`);
    } else {
      const token = await d.loadToken(hosts.active);
      if (token !== undefined) {
        lines.push(`  + Logged in as ${config.user} (keyring)`);
      } else {
        lines.push(
          `  x No token stored for ${config.user}. Run \`bbs auth login\` again.`,
        );
      }
    }
    d.write(`${lines.join("\n")}\n`);
    return;
  }
  if (lines.length === 0) {
    lines.push("- Not logged in. Run `bbs auth login`.");
  }
  d.write(`${lines.join("\n")}\n`);
}

export async function authLogout(deps: AuthDeps = {}): Promise<void> {
  const d = resolveDeps(deps);
  const hosts = await d.readHosts();
  const active = hosts.active;
  if (!active) {
    d.write("Not logged in.\n");
    return;
  }
  const user = hosts.hosts[active]?.user;
  if (hosts.hosts[active]?.token_in_file) {
    delete hosts.hosts[active];
  } else {
    await d.deleteToken(active);
    delete hosts.hosts[active];
  }
  hosts.active = "";
  await d.writeHosts(hosts);
  const who = user ? ` ${user}` : "";
  d.write(`Logged out${who} from ${active}.\n`);
}
