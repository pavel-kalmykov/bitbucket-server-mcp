import { expect } from "vitest";
import {
  createBitbucketClient,
  type BitbucketClient,
} from "../../../api/client.js";
import { paginate } from "../../../api/http/pagination.js";
import type { StartedBitbucket } from "../bitbucket-container.js";
import { test, describeBitbucket } from "../e2e-suite.js";

function adminClient(bb: StartedBitbucket): BitbucketClient {
  return createBitbucketClient({
    baseUrl: bb.url,
    username: bb.admin.username,
    password: bb.admin.password,
  });
}

describeBitbucket("paginate", () => {
  test("walks every branch of the scenario repo across real pages", async ({
    bb,
    scenario,
  }) => {
    const client = adminClient(bb);
    // Awaiting the ids provisions master and feature before listing.
    await scenario.project.repo.branches.master.firstCommit.id;
    await scenario.project.repo.branches.feature.firstCommit.id;

    const requestedStarts: number[] = [];
    const names = await (async () => {
      const acc: string[] = [];
      for await (const branch of paginate(
        (page) =>
          client.branches
            .list({
              project: scenario.project.key,
              repository: scenario.project.repo.slug,
              ...page,
            })
            .then((r) => {
              requestedStarts.push(page.start);
              return r.branches;
            }),
        { pageSize: 1 },
      )) {
        acc.push(String(branch.displayId));
      }
      return acc;
    })();

    const sorted = [...names].sort((a, b) => a.localeCompare(b));
    expect(sorted).toEqual(["feature", "master"]);
    // pageSize 1 with two branches: the server hands out two real pages and
    // the second request rides on the server's nextPageStart.
    expect(requestedStarts).toEqual([0, 1]);
  });
});
