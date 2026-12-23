import { describe, test, expect } from "vitest";
import {
  formatRepositoryView,
  formatRepoTable,
  toRow,
} from "../../../cli/commands/impl/repo.js";

describe("toRow", () => {
  test("reads the repository key from the list response shape", () => {
    const row = toRow({
      key: "DBI",
      slug: "aa_build-tools",
      name: "Build Tools",
      description: "Tooling",
      defaultBranch: { displayId: "master" },
    });
    expect(row).toEqual({
      key: "DBI",
      slug: "aa_build-tools",
      name: "Build Tools",
      description: "Tooling",
      defaultBranch: "master",
    });
  });

  test("reads the repository key from project.key on the single-repository shape", () => {
    const row = toRow({
      slug: "aa_build-tools",
      name: "Build Tools",
      description: "Tooling",
      project: { key: "DBI" },
    });
    expect(row).toEqual({
      key: "DBI",
      slug: "aa_build-tools",
      name: "Build Tools",
      description: "Tooling",
      defaultBranch: "",
    });
  });
});

describe("formatRepoTable", () => {
  test("aligns columns and includes DESCRIPTION", () => {
    const table = formatRepoTable([
      {
        key: "DBI",
        slug: "aa_build-tools",
        name: "Build Tools",
        description: "Tooling",
        defaultBranch: "",
      },
    ]);
    expect(table).toBe(
      "KEY  SLUG            NAME         DESCRIPTION\n" +
        "DBI  aa_build-tools  Build Tools  Tooling\n",
    );
  });

  test("prints TSV rows without a header when stdout is not a TTY", () => {
    const table = formatRepoTable(
      [
        {
          key: "DEMO",
          slug: "website",
          name: "Website",
          description: "Demo repo",
          defaultBranch: "master",
        },
        {
          key: "DEMO",
          slug: "api",
          name: "API",
          description: "",
          defaultBranch: "master",
        },
      ],
      false,
    );
    expect(table).toBe("DEMO\twebsite\tWebsite\tDemo repo\nDEMO\tapi\tAPI\t\n");
  });

  test("aligns every column to the widest value and trims empty descriptions", () => {
    const table = formatRepoTable([
      {
        key: "A",
        slug: "r",
        name: "Short",
        description: "",
        defaultBranch: "",
      },
      {
        key: "LONGKEY",
        slug: "very-long-slug",
        name: "Long",
        description: "",
        defaultBranch: "",
      },
    ]);
    expect(table).toBe(
      "KEY      SLUG            NAME   DESCRIPTION\n" +
        "A        r               Short\n" +
        "LONGKEY  very-long-slug  Long\n",
    );
  });
});

describe("formatRepositoryView", () => {
  test("prints description and default branch", () => {
    expect(
      formatRepositoryView(
        {
          key: "DEMO",
          slug: "website",
          name: "Website",
          description: "Demo repo",
          defaultBranch: "master",
        },
        "master",
      ),
    ).toBe(
      "DEMO/website (Website)\n" +
        "  description: Demo repo\n" +
        "  default branch: master\n",
    );
  });

  test("prints key/value lines when stdout is not a TTY", () => {
    expect(
      formatRepositoryView(
        {
          key: "DEMO",
          slug: "website",
          name: "Website",
          description: "Demo repo",
          defaultBranch: "master",
        },
        "master",
        false,
      ),
    ).toBe(
      "key:\tDEMO\n" +
        "slug:\twebsite\n" +
        "name:\tWebsite\n" +
        "description:\tDemo repo\n" +
        "default_branch:\tmaster\n",
    );
  });

  test("omits the description line when it is empty", () => {
    expect(
      formatRepositoryView(
        {
          key: "DEMO",
          slug: "website",
          name: "Website",
          description: "",
          defaultBranch: "master",
        },
        "master",
      ),
    ).toBe("DEMO/website (Website)\n  default branch: master\n");
  });
});
