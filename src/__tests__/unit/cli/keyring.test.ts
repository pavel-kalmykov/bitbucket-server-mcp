import { describe, test, expect, vi, beforeEach } from "vitest";
import {
  keyringService,
  KeyringError,
  saveToken,
  loadToken,
  deleteToken,
} from "../../../cli/keyring.js";

const mock = vi.hoisted(() => {
  const entry = {
    setPassword: vi.fn<(password: string) => Promise<void>>(),
    getPassword: vi.fn<() => Promise<string | undefined>>(),
    deletePassword: vi.fn<() => Promise<void>>(),
  };
  const created: Array<{ service: string; account: string }> = [];
  return { entry, created };
});

vi.mock("@napi-rs/keyring", () => ({
  AsyncEntry: function AsyncEntry(service: string, account: string) {
    mock.created.push({ service, account });
    return mock.entry;
  },
}));

const HOST = "https://git.example.com";

describe("keyring adapter", () => {
  beforeEach(() => {
    mock.created.length = 0;
    mock.entry.setPassword.mockReset().mockResolvedValue(undefined);
    mock.entry.getPassword.mockReset().mockResolvedValue(undefined);
    mock.entry.deletePassword.mockReset().mockResolvedValue(undefined);
  });

  test("builds the service from the host and keeps a fixed account", () => {
    expect(keyringService(HOST)).toBe(`bbs:${HOST}`);
  });

  test("saveToken stores the password under the host service and the token account", async () => {
    await saveToken(HOST, "secret");
    expect(mock.created).toEqual([
      { service: `bbs:${HOST}`, account: "token" },
    ]);
    expect(mock.entry.setPassword).toHaveBeenCalledWith("secret");
  });

  test("loadToken returns the stored password", async () => {
    mock.entry.getPassword.mockResolvedValue("secret");
    expect(await loadToken(HOST)).toBe("secret");
    expect(mock.created).toEqual([
      { service: `bbs:${HOST}`, account: "token" },
    ]);
  });

  test("loadToken returns undefined when the keyring has no entry", async () => {
    expect(await loadToken(HOST)).toBeUndefined();
  });

  test("deleteToken removes the password", async () => {
    await deleteToken(HOST);
    expect(mock.entry.deletePassword).toHaveBeenCalledTimes(1);
  });

  test("loadToken wraps a store failure in KeyringError naming the host", async () => {
    mock.entry.getPassword.mockRejectedValue(new Error("store down"));
    await expect(loadToken(HOST)).rejects.toThrow(
      /Reading the token failed for https:\/\/git\.example\.com: .*store down/,
    );
  });

  test("saveToken wraps a store failure in KeyringError", async () => {
    mock.entry.setPassword.mockRejectedValue(new Error("store locked"));
    await expect(saveToken(HOST, "secret")).rejects.toThrow(
      /Saving the token failed for https:\/\/git\.example\.com: .*store locked/,
    );
  });

  test("deleteToken wraps a store failure in KeyringError", async () => {
    mock.entry.deletePassword.mockRejectedValue(new Error("store denied"));
    await expect(deleteToken(HOST)).rejects.toThrow(
      /Deleting the token failed for https:\/\/git\.example\.com: .*store denied/,
    );
  });

  test("wrap keeps a non-Error cause as its string form", async () => {
    mock.entry.getPassword.mockRejectedValue("store offline");
    await expect(loadToken(HOST)).rejects.toThrow("store offline");
  });

  test("KeyringError has its own name and preserves the cause", () => {
    const cause = new Error("cause");
    const error = new KeyringError("message", { cause });
    expect(error.name).toBe("KeyringError");
    expect(error.cause).toBe(cause);
  });
});
