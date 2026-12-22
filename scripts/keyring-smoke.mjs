import { deleteToken, loadToken, saveToken } from "../build/cli/keyring.js";

const host = `https://ci-smoke.invalid/${process.platform}-${process.pid}`;
const first = "smoke-one";
const second = "smoke-two";

await saveToken(host, first);
try {
  const stored = await loadToken(host);
  if (stored !== first) {
    throw new Error(`Expected ${first} after save, got ${String(stored)}`);
  }
  await saveToken(host, second);
  const replaced = await loadToken(host);
  if (replaced !== second) {
    throw new Error(`Expected ${second} after update, got ${String(replaced)}`);
  }
} finally {
  await deleteToken(host);
}

const afterDelete = await loadToken(host);
if (afterDelete !== undefined) {
  throw new Error(`Expected no token after delete, got ${String(afterDelete)}`);
}
console.log(`Keyring smoke passed on ${process.platform}`);
