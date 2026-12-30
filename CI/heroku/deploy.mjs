import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { tmpdir } from "node:os";
import { appendFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
export async function deploy({
  run = spawnSync,
  request = fetch,
  env = process.env,
} = {}) {
  const token = env.HEROKU_API_KEY;
  if (
    env.GITHUB_EVENT_NAME === "push" &&
    env.GITHUB_REF === "refs/heads/main"
  ) {
    const head = run("git", ["ls-remote", "origin", "refs/heads/main"], {
      encoding: "utf8",
    });
    if (head.status !== 0 || !head.stdout.trim())
      throw new Error("Cannot verify current main");
    if (head.stdout.trim().split(/\s+/)[0] !== env.GITHUB_SHA) {
      if (env.GITHUB_STEP_SUMMARY)
        appendFileSync(
          env.GITHUB_STEP_SUMMARY,
          "Skipped stale main deployment.\n",
        );
      return;
    }
  }
  const names = ["BACKEND", "FRONTEND", "TIKA"];
  for (const name of [
    "HEROKU_API_KEY",
    "TIKA_API_TOKEN",
    ...names.flatMap((n) => [`HEROKU_${n}_APP`, `${n}_ORIGIN`]),
  ])
    if (!env[name]) throw new Error(`Missing ${name}`);
  const apps = names.map((n) => env[`HEROKU_${n}_APP`]);
  if (new Set(apps).size !== 3 || apps.some((n) => !/^[a-z0-9-]+$/.test(n)))
    throw new Error("Invalid app names");
  for (const n of names) {
    const origin = new URL(env[`${n}_ORIGIN`]);
    if (
      origin.protocol !== "https:" ||
      origin.username ||
      origin.password ||
      origin.pathname !== "/" ||
      origin.search ||
      origin.hash
    )
      throw new Error("HTTPS service origin required");
    env[`${n}_ORIGIN`] = origin.origin;
  }
  function summary(message) {
    if (env.GITHUB_STEP_SUMMARY)
      appendFileSync(env.GITHUB_STEP_SUMMARY, message + "\n");
  }
  async function api(path, method = "GET", body) {
    const response = await request(`https://api.heroku.com${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.heroku+json; version=3.docker-releases",
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok)
      throw new Error(`Heroku API ${method} failed (${response.status})`);
    return response.json();
  }
  async function poll(check) {
    const deadline = Date.now() + 300000;
    while (Date.now() < deadline) {
      if (await check()) return;
      await delay(5000);
    }
    throw new Error("Readiness deadline exceeded");
  }
  async function smoke(origin, tika = false) {
    await poll(async () => {
      try {
        const response = await request(origin + (tika ? "/tika" : "/health"), {
          method: tika ? "PUT" : "GET",
          headers: tika
            ? { Authorization: `Bearer ${env.TIKA_API_TOKEN}` }
            : {},
          body: tika ? "Deployment extraction check." : undefined,
          signal: AbortSignal.timeout(10000),
          redirect: "error",
        });
        const text = await response.text();
        return (
          response.ok &&
          (tika
            ? text.includes("Deployment extraction check.")
            : JSON.parse(text).status === "ok")
        );
      } catch {
        return false;
      }
    });
  }
  const previous = {};
  for (const app of apps) {
    const info = await api(`/apps/${app}`);
    if (info.stack.name !== "container")
      throw new Error(`${app} must use container stack`);
    const formation = await api(`/apps/${app}/formation`);
    if (!formation.some((item) => item.type === "web" && item.quantity > 0))
      throw new Error(`${app} needs an allocated web dyno`);
    previous[app] = (await api(`/apps/${app}/releases`)).find(
      (r) => r.current,
    )?.version;
    summary(`Previous ${app}: ${previous[app] ? `v${previous[app]}` : "none"}`);
  }
  const matrix = [
    ["tika", "CI/heroku/tika.Dockerfile", "runtime", apps[2], "web"],
    ["backend", "CI/heroku/backend.Dockerfile", "runtime", apps[0], "web"],
    ["migrations", "CI/heroku/backend.Dockerfile", "migrate", apps[0], "release"],
    ["frontend", "CI/frontend.Dockerfile", "runtime", apps[1], "web"],
  ];
  const ids = {};
  const metadataDir = mkdtempSync(resolve(tmpdir(), "heroku-build-"));
  try {
    for (const [image, file, target, app, type] of matrix) {
      const metadataFile = resolve(metadataDir, `${image}.json`);
      summary(`Building and uploading ${image} to ${app}/${type} as Docker Schema 2`);
      const uploaded = run("docker", [
        "buildx", "build", "--platform", "linux/amd64",
        "--provenance=false", "--sbom=false",
        "--file", file, "--target", target,
        "--tag", `registry.heroku.com/${app}/${type}`,
        "--output=type=registry,oci-mediatypes=false,compression=gzip",
        "--metadata-file", metadataFile, ".",
      ], { stdio: "inherit" });
      if (uploaded.status !== 0)
        throw new Error(`Docker operation failed: Buildx upload for ${image}`);
      const metadata = JSON.parse(readFileSync(metadataFile, "utf8"));
      if (metadata["containerimage.descriptor"]?.mediaType !==
          "application/vnd.docker.distribution.manifest.v2+json")
        throw new Error(`Unsupported exported manifest for ${image}`);
      const id = metadata["containerimage.config.digest"];
      if (!/^sha256:[a-f0-9]{64}$/.test(id ?? ""))
        throw new Error(`Missing image config digest for ${image}`);
      ids[`${app}/${type}`] = id;
      summary(`${image}: ${id}`);
    }
  } finally {
    rmSync(metadataDir, { recursive: true, force: true });
  }
  async function release(app, types) {
    summary(`Starting release: ${app}`);
    const before = new Set(
      (await api(`/apps/${app}/releases`)).map((r) => r.id),
    );
    await api(`/apps/${app}/formation`, "PATCH", {
      updates: types.map((type) => ({
        type,
        docker_image: ids[`${app}/${type}`],
      })),
    });
    let release;
    await poll(async () => {
      const fresh = (await api(`/apps/${app}/releases`)).filter(
        (r) => !before.has(r.id),
      );
      if (fresh.length > 1) throw new Error("Ambiguous concurrent releases");
      release = fresh[0];
      return !!release;
    });
    summary(
      `${app}: v${release.version}; ${previous[app] ? `manual recovery: heroku rollback v${previous[app]} --app ${app}` : "no previous release available"}`,
    );
    await poll(async () => {
      const current = await api(`/apps/${app}/releases/${release.id}`);
      if (current.status === "failed") throw new Error("Release failed");
      return current.status === "succeeded";
    });
    await poll(async () => {
      const dynos = (await api(`/apps/${app}/dynos`)).filter(
        (d) => d.type === "web",
      );
      return (
        dynos.length > 0 &&
        dynos.every(
          (d) => d.state === "up" && d.release.version === release.version,
        )
      );
    });
  }
  summary(`Deploying commit ${env.GITHUB_SHA}`);
  await release(apps[2], ["web"]);
  await smoke(env.TIKA_ORIGIN, true);
  const unauth = await request(env.TIKA_ORIGIN + "/tika", {
    method: "PUT",
    signal: AbortSignal.timeout(10000),
  });
  if (unauth.status !== 401)
    throw new Error("Tika authentication check failed");
  // Verify that this dyno can run the sandboxed converter before switching the backend.
  const preview = await request(env.TIKA_ORIGIN + "/pptx", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.TIKA_API_TOKEN}`,
      "Content-Type": "application/octet-stream",
    },
    body: readFileSync(new URL("../../Backend/test/fixtures/office.pptx", import.meta.url)),
    redirect: "error",
    signal: AbortSignal.timeout(25000),
  });
  const pdf = Buffer.from(await preview.arrayBuffer());
  if (!preview.ok || pdf.subarray(0, 5).toString() !== "%PDF-" ||
      Number(preview.headers.get("content-length")) !== pdf.length)
    throw new Error("Office preview check failed");
  await release(apps[0], ["web", "release"]);
  await smoke(env.BACKEND_ORIGIN);
  await release(apps[1], ["web"]);
  await poll(async () => {
    try {
      const frontend = await request(env.FRONTEND_ORIGIN, { signal: AbortSignal.timeout(10000) });
      return frontend.ok && (await frontend.text()).includes("<app-root");
    } catch { return false; }
  });
  await smoke(env.FRONTEND_ORIGIN + "/api");
  summary(
    "All releases and smoke checks succeeded. No paid inference performed.",
  );
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  try {
    await deploy();
  } catch (error) {
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `Deployment failed: ${error.message}. No automatic rollback performed.\n`);
    console.error(
      `Deployment failed: ${error.message}. No automatic rollback was performed.`,
    );
    process.exitCode = 1;
  }
}
