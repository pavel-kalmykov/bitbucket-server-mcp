import { AsyncEntry } from "@napi-rs/keyring";

/**
 * One credential per host with a fixed account. The host (normalized) is
 * the only lookup key, so `logout` can delete the entry without reading
 * hosts.yml first and a re-login replaces the previous one with no
 * orphans. Multi-account per host is future work (gh-style account list
 * plus `--user`); this schema upgrades to it without changing service
 * names.
 */
export function keyringService(host: string): string {
  return `bbs:${host}`;
}

const TOKEN_ACCOUNT = "token";

export class KeyringError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "KeyringError";
  }
}

function wrap(operation: string, host: string, e: unknown): KeyringError {
  return new KeyringError(
    `${operation} failed for ${host}: the OS credential store is unreachable or denied access (${e instanceof Error ? e.message : String(e)}). Install/unlock your system keyring, or log in again with --config-token.`,
    { cause: e },
  );
}

export async function saveToken(host: string, token: string): Promise<void> {
  try {
    await new AsyncEntry(keyringService(host), TOKEN_ACCOUNT).setPassword(
      token,
    );
  } catch (e) {
    throw wrap("Saving the token", host, e);
  }
}

/**
 * `undefined` means the keyring answered and holds no entry for this
 * host; a throw means the store itself failed, so callers can
 * distinguish "not logged in" from "cannot check".
 */
export async function loadToken(host: string): Promise<string | undefined> {
  try {
    const token = await new AsyncEntry(
      keyringService(host),
      TOKEN_ACCOUNT,
    ).getPassword();
    return token || undefined;
  } catch (e) {
    throw wrap("Reading the token", host, e);
  }
}

export async function deleteToken(host: string): Promise<void> {
  try {
    await new AsyncEntry(keyringService(host), TOKEN_ACCOUNT).deletePassword();
  } catch (e) {
    throw wrap("Deleting the token", host, e);
  }
}
