import { clientForContext } from "../../context.js";
import { paginate } from "../../../api/http/pagination.js";
import type { RestBranch } from "../../../generated/types.js";
import { splitRepo } from "../../repo-ref.js";

export function formatBranchList(
  rows: { displayId: string; default: boolean }[],
  tty = true,
): string {
  if (!tty) {
    return `${rows.map((b) => b.displayId).join("\n")}\n`;
  }
  return rows.map((b) => `${b.default ? "*" : " "} ${b.displayId}\n`).join("");
}

export async function listBranches(flags: {
  repo?: string;
  filter?: string;
  limit?: number;
  json?: boolean;
}): Promise<void> {
  const client = await clientForContext();
  if (!flags.repo) {
    throw new Error(
      "--repo org/slug is required (or auth login default project)",
    );
  }
  const { project, slug } = splitRepo(flags.repo);
  const rows: { displayId: string; default: boolean }[] = [];
  for await (const b of paginate<RestBranch>(
    (page) =>
      client.branches
        .list({
          project,
          repository: slug,
          filterText: flags.filter,
          ...page,
        })
        .then((r) => r.branches),
    { pageSize: 100 },
  )) {
    rows.push({
      displayId: String(b.displayId ?? ""),
      default: Boolean(b.default),
    });
    if (flags.limit && rows.length >= flags.limit) break;
  }
  if (flags.json) {
    process.stdout.write(`${JSON.stringify(rows, null, 2)}\n`);
    return;
  }
  if (rows.length === 0) {
    process.stdout.write("No branches found\n");
    return;
  }
  process.stdout.write(formatBranchList(rows, process.stdout.isTTY === true));
}
