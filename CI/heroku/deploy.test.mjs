import assert from "node:assert/strict";
import { test } from "node:test";
import { deploy } from "./deploy.mjs";

function fixture(failure) {
  const env = {
    HEROKU_API_KEY: "synthetic",
    TIKA_API_TOKEN: "synthetic",
    GITHUB_SHA: "test",
  };
  for (const n of ["BACKEND", "FRONTEND", "TIKA"]) {
    env[`HEROKU_${n}_APP`] = n.toLowerCase();
    env[`${n}_ORIGIN`] = `https://${n.toLowerCase()}.example`;
  }
  const releases = {},
    order = [];
  const request = async (url, options = {}) => {
    const u = new URL(url);
    if (u.hostname === "api.heroku.com") {
      const [, , app, resource, id] = u.pathname.split("/");
      let data;
      if (!resource) data = { stack: { name: "container" } };
      if (resource === "releases")
        data = id
          ? { status: app === failure ? "failed" : "succeeded" }
          : releases[app]
            ? [releases[app]]
            : [];
      if (resource === "formation") {
        if (options.method === "PATCH") {
          order.push(app);
          releases[app] = { id: app, version: 1 };
          data = [];
        } else data = [{ type: "web", quantity: 1 }];
      }
      if (resource === "dynos")
        data = [{ type: "web", state: "up", release: { version: 1 } }];
      return Response.json(data);
    }
    if (u.pathname === "/tika")
      return new Response(
        options.headers?.Authorization ? "Deployment extraction check." : "",
        { status: options.headers?.Authorization ? 200 : 401 },
      );
    if (u.pathname.endsWith("/health")) return Response.json({ status: "ok" });
    return new Response("<app-root></app-root>");
  };
  const run = (_command, args) => ({
    status: failure === "push" && args[0] === "push" ? 1 : 0,
    stdout:
      args[0] === "manifest"
        ? JSON.stringify({
            mediaType: "application/vnd.docker.distribution.manifest.v2+json",
          })
        : "sha256:example",
  });
  return { env, request, run, order };
}
test("releases Tika, backend and frontend in dependency order", async () => {
  const f = fixture();
  await deploy(f);
  assert.deepEqual(f.order, ["tika", "backend", "frontend"]);
});
test("failed backend release prevents frontend rollout", async () => {
  const f = fixture("backend");
  await assert.rejects(deploy(f), /Release failed/);
  assert.deepEqual(f.order, ["tika", "backend"]);
});
test("push failure does not release any app", async () => {
  const f = fixture("push");
  await assert.rejects(deploy(f), /Docker operation/);
  assert.deepEqual(f.order, []);
});
test("missing config fails before external work", async () => {
  await assert.rejects(deploy({ env: {} }), /Missing/);
});

test('stale main commit skips all remote app changes', async () => {
  const f = fixture();
  Object.assign(f.env, { GITHUB_EVENT_NAME: 'push', GITHUB_REF: 'refs/heads/main' });
  f.run = () => ({ status: 0, stdout: 'newer-commit refs/heads/main' });
  f.request = () => { throw new Error('Must not contact apps'); };
  await deploy(f);
  assert.deepEqual(f.order, []);
});

test('failed Tika release prevents backend rollout', async () => {
  const f = fixture('tika');
  await assert.rejects(deploy(f), /Release failed/);
  assert.deepEqual(f.order, ['tika']);
});
