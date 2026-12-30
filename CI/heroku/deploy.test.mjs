import assert from "node:assert/strict";
import { test } from "node:test";
import { writeFileSync } from "node:fs";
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
    if (u.pathname === "/pptx") {
      assert.equal(options.method, "POST");
      assert.equal(options.headers.Authorization, "Bearer synthetic");
      assert.equal(options.body.subarray(0, 2).toString(), "PK");
      if (failure === "preview") return new Response(null, { status: 502 });
      return new Response("%PDF-1.7", { headers: { "content-length": "8" } });
    }
    if (u.pathname === "/tika")
      return new Response(
        options.headers?.Authorization ? "Deployment extraction check." : "",
        { status: options.headers?.Authorization ? 200 : 401 },
      );
    if (u.pathname.endsWith("/health")) return Response.json({ status: "ok" });
    return new Response("<app-root></app-root>");
  };
  const run = (command, args) => {
    if (command === "docker" && args[0] === "buildx") {
      if (failure === "push") return { status: 1 };
      writeFileSync(args[args.indexOf("--metadata-file") + 1], JSON.stringify({
        "containerimage.descriptor": {
          mediaType: failure === "manifest"
            ? "application/vnd.oci.image.index.v1+json"
            : "application/vnd.docker.distribution.manifest.v2+json",
        },
        "containerimage.config.digest": `sha256:${"a".repeat(64)}`,
      }));
    }
    return { status: 0, stdout: "" };
  };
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

test("uploads directly using Buildx and Docker Schema 2", async () => {
  const f = fixture();
  const calls = [];
  const original = f.run;
  f.run = (command, args, options) => {
    calls.push([command, args]);
    return original(command, args, options);
  };
  await deploy(f);
  const builds = calls.filter(([command, args]) => command === "docker" && args[0] === "buildx");
  assert.equal(builds.length, 4);
  assert.deepEqual(builds.map(([, args]) => args[args.indexOf("--tag") + 1]), [
    "registry.heroku.com/tika/web", "registry.heroku.com/backend/web",
    "registry.heroku.com/backend/release", "registry.heroku.com/frontend/web",
  ]);
  for (const [, args] of builds) {
    assert.ok(args.includes("linux/amd64"));
    assert.ok(args.includes("--provenance=false"));
    assert.ok(args.includes("--sbom=false"));
    assert.ok(args.includes("--output=type=registry,oci-mediatypes=false,compression=gzip"));
    assert.ok(!args.some(value => value.includes(f.env.HEROKU_API_KEY)));
  }
});

test("unexpected manifest prevents all releases", async () => {
  const f = fixture("manifest");
  await assert.rejects(deploy(f), /Unsupported exported manifest/);
  assert.deepEqual(f.order, []);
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

test('failed Office conversion stops rollout before backend migrations', async () => {
  const f = fixture('preview');
  await assert.rejects(deploy(f), /Office preview check failed/);
  assert.deepEqual(f.order, ['tika']);
});
