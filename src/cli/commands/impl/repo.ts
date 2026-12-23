import { clientForContext } from "../../context.js";
import { paginate } from "../../../api/http/pagination.js";
import type { RestRepository } from "../../../generated/types.js";
import { splitRepo } from "../../repo-ref.js";

export interface RepoRow {
  key: string;
  slug: string;
  name: string;
  description: string;
  defaultBranch: string;
}

export function toRow(r: Record<string, unknown>): RepoRow {
  const project = r.project as Record<string, unknown> | undefined;
  return {
    key: String(r.key ?? project?.key ?? ""),
    slug: String(r.slug ?? ""),
    name: String(r.name ?? ""),
    description: String(r.description ?? ""),
    defaultBranch: String(
      (r.defaultBranch as Record<string, unknown> | undefined)?.displayId ?? "",
    ),
  };
}

function maxWidth(header: string, values: string[]): number {
  return Math.max(header.length, ...values.map((value) => value.length));
}

export function formatRepoTable(rows: RepoRow[], tty = true): string {
  if (!tty) {
    return `${rows
      .map((r) => [r.key, r.slug, r.name, r.description].join("\t"))
      .join("\n")}\n`;
  }
  const keyWidth = maxWidth(
    "KEY",
    rows.map((r) => r.key),
  );
  const slugWidth = maxWidth(
    "SLUG",
    rows.map((r) => r.slug),
  );
  const nameWidth = maxWidth(
    "NAME",
    rows.map((r) => r.name),
  );
  const lines = [
    `${"KEY".padEnd(keyWidth)}  ${"SLUG".padEnd(slugWidth)}  ${"NAME".padEnd(nameWidth)}  DESCRIPTION`,
  ];
  for (const r of rows) {
    const line = `${r.key.padEnd(keyWidth)}  ${r.slug.padEnd(slugWidth)}  ${r.name.padEnd(nameWidth)}  ${r.description}`;
    lines.push(line.trimEnd());
  }
  return `${lines.join("\n")}\n`;
}

export async function listRepositories(flags: {
  project?: string;
  limit?: number;
  json?: boolean;
}): Promise<void> {
  const client = await clientForContext();
  const rows: RepoRow[] = [];
  for await (const r of paginate<RestRepository>(
    (page) => client.repositories.list({ project: flags.project, ...page }),
    { pageSize: 100 },
  )) {
    rows.push(toRow(r));
    if (flags.limit && rows.length >= flags.limit) break;
  }
  if (flags.json) {
    process.stdout.write(`${JSON.stringify(rows, null, 2)}\n`);
    return;
  }
  if (rows.length === 0) {
    process.stdout.write("No repositories found\n");
    return;
  }
  const tty = process.stdout.isTTY === true;
  if (!tty) {
    process.stdout.write(formatRepoTable(rows, false));
    return;
  }
  const noun = rows.length === 1 ? "repository" : "repositories";
  const scope = flags.project ? ` in ${flags.project}` : "";
  process.stdout.write(
    `Showing ${rows.length} ${noun}${scope}\n\n${formatRepoTable(rows)}`,
  );
}

export function formatRepositoryView(
  row: RepoRow,
  defaultBranch: string,
  tty = true,
): string {
  if (!tty) {
    return (
      [
        `key:\t${row.key}`,
        `slug:\t${row.slug}`,
        `name:\t${row.name}`,
        `description:\t${row.description}`,
        `default_branch:\t${defaultBranch}`,
      ].join("\n") + "\n"
    );
  }
  const lines = [`${row.key}/${row.slug} (${row.name})`];
  if (row.description) {
    lines.push(`  description: ${row.description}`);
  }
  lines.push(`  default branch: ${defaultBranch}`);
  return `${lines.join("\n")}\n`;
}

export async function viewRepository(flags: {
  repo: string;
  json?: boolean;
}): Promise<void> {
  const client = await clientForContext();
  const { project, slug } = splitRepo(flags.repo);
  const ref = (await client.http.api
    .get(`projects/${project}/repos/${slug}`)
    .json()) as RestRepository;
  if (flags.json) {
    process.stdout.write(`${JSON.stringify(ref, null, 2)}\n`);
    return;
  }
  const row = toRow(ref);
  const defaultBranch = await client.branches.getDefault({
    project,
    repository: slug,
  });
  process.stdout.write(
    formatRepositoryView(
      row,
      String((defaultBranch as { displayId?: string }).displayId ?? ""),
      process.stdout.isTTY === true,
    ),
  );
}
