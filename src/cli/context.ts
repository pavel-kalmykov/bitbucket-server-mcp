import { createBitbucketClient } from "../api/client.js";
import { loadToken } from "./keyring.js";
import { readHosts } from "./config.js";
import type { Hosts } from "./config.js";

/**
 * Token resolution order: CI environment (BITBUCKET_TOKEN + BITBUCKET_URL)
 * first so pipelines need no login, then the active host in hosts.yml with
 * its keyring token (or the file fallback when the store is unavailable).
 */
export interface ResolvedContext {
  baseUrl: string;
  token: string;
  source: "env" | "keyring" | "file";
  defaultProject?: string;
}

export interface ResolveContextDeps {
  env?: NodeJS.ProcessEnv;
  readHosts?: () => Promise<Hosts>;
  loadToken?: (host: string) => Promise<string | undefined>;
}

export async function resolveContext(
  deps: ResolveContextDeps = {},
): Promise<ResolvedContext> {
  const env = deps.env ?? process.env;
  const readStored = deps.readHosts ?? readHosts;
  const readKeyring = deps.loadToken ?? loadToken;

  const envUrl = env.BITBUCKET_URL;
  const envToken = env.BITBUCKET_TOKEN;
  if (envUrl && envToken) {
    return { baseUrl: envUrl, token: envToken, source: "env" };
  }

  const stored = await readStored();
  const active = stored.active;
  const config = active ? stored.hosts[active] : undefined;
  if (active && config?.user) {
    if (config.token_in_file && config.token) {
      return {
        baseUrl: active,
        token: config.token,
        source: "file",
        defaultProject: config.default_project,
      };
    }
    const fromKeyring = await readKeyring(active);
    if (fromKeyring) {
      return {
        baseUrl: active,
        token: fromKeyring,
        source: "keyring",
        defaultProject: config.default_project,
      };
    }
    throw new Error(
      `No stored token for ${config.user} on ${active}. Run \`bbs auth login\` again.`,
    );
  }

  throw new Error(
    "Not logged in. Run `bbs auth login`, or set BITBUCKET_URL and BITBUCKET_TOKEN for CI.",
  );
}

export async function clientForContext() {
  const ctx = await resolveContext();
  return createBitbucketClient({
    baseUrl: ctx.baseUrl,
    token: ctx.token,
    defaultProject: ctx.defaultProject,
  });
}
