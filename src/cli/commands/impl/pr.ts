import { clientForContext } from "../../context.js";
import { paginate } from "../../../api/http/pagination.js";
import type { Paginated } from "../../../api/http/pagination.js";
import { splitRepo } from "../../repo-ref.js";

type PrRow = {
  id: number;
  title: string;
  state: string;
  author: { user?: { displayName?: string; name?: string } };
  fromRef?: { displayId?: string };
  toRef?: { displayId?: string };
  description?: string;
};

function authorOf(row: PrRow): string {
  return row.author?.user?.displayName ?? row.author?.user?.name ?? "?";
}

function maxWidth(header: string, values: string[]): number {
  return Math.max(header.length, ...values.map((value) => value.length));
}

export function formatPullRequestTable(rows: PrRow[], tty = true): string {
  const ids = rows.map((r) => String(r.id));
  const titles = rows.map((r) => r.title);
  const branches = rows.map((r) => r.fromRef?.displayId ?? "?");
  const authors = rows.map(authorOf);
  if (!tty) {
    return `${rows
      .map((r, index) =>
        [ids[index], r.title, branches[index], authors[index], r.state].join(
          "\t",
        ),
      )
      .join("\n")}\n`;
  }
  const idWidth = maxWidth("ID", ids);
  const titleWidth = maxWidth("TITLE", titles);
  const branchWidth = maxWidth("BRANCH", branches);
  const authorWidth = maxWidth("AUTHOR", authors);
  const lines = [
    `${"ID".padStart(idWidth)}  ${"TITLE".padEnd(titleWidth)}  ${"BRANCH".padEnd(branchWidth)}  ${"AUTHOR".padEnd(authorWidth)}  STATE`,
  ];
  for (const [index, row] of rows.entries()) {
    const line = `${ids[index].padStart(idWidth)}  ${titles[index].padEnd(titleWidth)}  ${branches[index].padEnd(branchWidth)}  ${authors[index].padEnd(authorWidth)}  ${row.state}`;
    lines.push(line.trimEnd());
  }
  return `${lines.join("\n")}\n`;
}

export async function listPullRequests(flags: {
  repo?: string;
  project?: string;
  state?: "OPEN" | "ALL" | "MERGED" | "DECLINED";
  limit?: number;
  json?: boolean;
}): Promise<void> {
  const client = await clientForContext();
  const { project, slug } = splitRepo(flags.repo);
  const state = flags.state ?? "OPEN";
  const rows: PrRow[] = [];
  for await (const row of paginate<PrRow>(
    (page) =>
      client.pullRequests
        .list({ project, repository: slug, state, ...page })
        .then((r) => validatePage<PrRow>(r, "pull requests")),
    { pageSize: flags.limit ?? 100 },
  )) {
    rows.push(row);
    if (flags.limit && rows.length >= flags.limit) break;
  }
  if (flags.json) {
    process.stdout.write(`${JSON.stringify(rows, null, 2)}\n`);
    return;
  }
  if (rows.length === 0) {
    process.stdout.write(
      `No ${state.toLowerCase()} pull requests in ${project}/${slug}\n`,
    );
    return;
  }
  const tty = process.stdout.isTTY === true;
  if (!tty) {
    process.stdout.write(formatPullRequestTable(rows, false));
    return;
  }
  const noun = rows.length === 1 ? "pull request" : "pull requests";
  process.stdout.write(
    `Showing ${rows.length} ${state.toLowerCase()} ${noun} in ${project}/${slug}\n\n${formatPullRequestTable(rows)}`,
  );
}

export function formatPullRequestView(ref: PrRow, tty = true): string {
  if (!tty) {
    const fields = [
      `id:\t${ref.id}`,
      `title:\t${ref.title}`,
      `state:\t${ref.state}`,
      `author:\t${authorOf(ref)}`,
      `source_branch:\t${ref.fromRef?.displayId ?? ""}`,
      `target_branch:\t${ref.toRef?.displayId ?? ""}`,
      "--",
    ];
    if (ref.description) fields.push(ref.description.trim());
    return `${fields.join("\n")}\n`;
  }
  const branch =
    ref.fromRef?.displayId && ref.toRef?.displayId
      ? `${ref.fromRef.displayId} -> ${ref.toRef.displayId}`
      : "?";
  const lines = [
    `#${ref.id} ${ref.title}`,
    `${ref.state.toLowerCase()}  ${authorOf(ref)}  ${branch}`,
  ];
  if (ref.description) {
    lines.push("", ref.description.trim());
  }
  return `${lines.join("\n")}\n`;
}

export async function viewPullRequest(flags: {
  id: number;
  repo?: string;
  json?: boolean;
}): Promise<void> {
  const client = await clientForContext();
  const target = { ...withProject(flags), prId: flags.id };
  const ref = await client.pullRequests.get(target);
  if (flags.json) {
    process.stdout.write(`${JSON.stringify(ref, null, 2)}\n`);
    return;
  }
  process.stdout.write(
    formatPullRequestView(ref as PrRow, process.stdout.isTTY === true),
  );
}

function withProject(flags: { repo?: string }) {
  const { project, slug } = splitRepo(flags.repo);
  return { project, repository: slug };
}

function validatePage<T>(data: unknown, context: string): Paginated<T> {
  const page = data as Paginated<T>;
  if (!Array.isArray(page?.values)) {
    throw new Error(`Invalid page from ${context}`);
  }
  return page;
}
