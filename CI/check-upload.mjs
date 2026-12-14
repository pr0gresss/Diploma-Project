function pdf(text, large) {
  const stream = `BT /F1 12 Tf 72 720 Td (${text}) Tj ET\n`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}endstream`,
  ];
  let value = "%PDF-1.4\n";
  if (large) value += ("% padding\n").repeat(1048400);
  const offsets = [0];
  for (const [i, object] of objects.entries()) {
    offsets.push(Buffer.byteLength(value));
    value += `${i + 1} 0 obj\n${object}\nendobj\n`;
  }
  const xref = Buffer.byteLength(value);
  value += `xref\n0 6\n0000000000 65535 f \n${offsets
    .slice(1)
    .map((n) => `${String(n).padStart(10, "0")} 00000 n \n`)
    .join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(value);
}
const base = "http://frontend:8080/api";
async function prepare(large) {
let token;
async function request(path, body) {
  const headers = token ? { Authorization: "Bearer " + token } : {};
  if (body && !(body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(body);
  }
  const response = await fetch(base + path, {
    method: body ? "POST" : "GET",
    body,
    headers,
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw Error(path + " HTTP " + response.status);
  return response.json();
}
const credentials = {
  email: "check-" + crypto.randomUUID() + "@example.com",
  password: crypto.randomUUID(),
};
token = (await request("/auth/register", credentials)).accessToken;
const workspace = await request("/workspaces", { name: "Compose smoke" });
return async () => {
const form = new FormData();
form.append(
  "file",
  new Blob([pdf("Container extraction smoke test", large)], {
    type: "application/pdf",
  }),
  "sample.pdf",
);
form.append("displayName", "Smoke");
const material = await request(
  "/workspaces/" + workspace.id + "/materials",
  form,
);
for (let i = 0; i < 90; i++) {
  const { processingStatus } = await request("/materials/" + material.id);
  if (processingStatus === "READY") {
    console.log("PDF READY");
    break;
  }
  if (processingStatus === "FAILED" || i === 89) throw Error(processingStatus);
  await new Promise((resolve) => setTimeout(resolve, 1000));
}

};
}
const load = process.env.LOAD_TEST === '1';
const users = [];
for (let i=0; i<(load ? 10 : 1); i++) {
  if(i===5) await new Promise(resolve=>setTimeout(resolve,61000));
  users.push(await prepare(load && i===0));
}
console.log('Starting uploads',users.length);
const start = Date.now();
await Promise.all(users.map(run=>run()));
console.log('Batch to READY (ms)',Date.now()-start);
