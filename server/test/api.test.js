const test = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const archiver = require("archiver");

const REPO = path.resolve(__dirname, "..", "..");
const PASSWORD = "testpass123";

async function startTestServer(t, extraEnv = {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "notenregal-test-data-"));
  const libraryDir = fs.mkdtempSync(path.join(os.tmpdir(), "notenregal-test-lib-"));
  const child = spawn(process.execPath, ["server/index.js"], {
    cwd: REPO,
    env: { ...process.env, PORT: "0", DATA_PATH: dataDir, LIBRARY_PATH: libraryDir, ...extraEnv },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  const ready = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("server did not start within 15s; output: " + output)), 15000);
    child.stdout.on("data", (d) => {
      output += d;
      const m = output.match(/Server running on http:\/\/0\.0\.0\.0:(\d+)/);
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    });
    child.stderr.on("data", (d) => { output += d; });
    child.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error("server exited early code=" + code + "; output: " + output));
    });
  });
  const port = await ready;
  const baseUrl = "http://127.0.0.1:" + port;
  const cleanup = () => {
    for (const dir of [dataDir, libraryDir]) {
      try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
    }
  };
  const stop = () => new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) {
      cleanup();
      return resolve();
    }
    child.once("exit", () => { cleanup(); resolve(); });
    child.kill("SIGTERM");
    setTimeout(() => { child.kill("SIGKILL"); }, 3000);
  });
  t.after(async () => { await stop(); cleanup(); });
  return { baseUrl, dataDir, libraryDir, stop };
}

function jsonHeaders(cookie) {
  const h = { "content-type": "application/json" };
  if (cookie) h.cookie = cookie;
  return h;
}

function sessionCookie(res) {
  const raw = typeof res.headers.getSetCookie === "function"
    ? res.headers.getSetCookie()
    : [res.headers.get("set-cookie")].filter(Boolean);
  const session = raw.map((c) => c.split(";")[0]).find((c) => c && (c.startsWith("notenregal_session=") || c.startsWith("session=")));
  assert.ok(session, "session cookie not set");
  return session;
}

async function setupAndLogin(baseUrl, password = PASSWORD) {
  const setupRes = await fetch(baseUrl + "/api/auth/setup", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ password }),
  });
  assert.equal(setupRes.status, 200);
  const res = await fetch(baseUrl + "/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ password }),
  });
  assert.equal(res.status, 200);
  return sessionCookie(res);
}

test("auth flow", async (t) => {
  const { baseUrl } = await startTestServer(t);

  let res = await fetch(baseUrl + "/api/auth/status");
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { passwordSet: false });

  res = await fetch(baseUrl + "/api/auth/setup", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ password: PASSWORD }),
  });
  assert.equal(res.status, 200);

  res = await fetch(baseUrl + "/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ password: PASSWORD }),
  });
  assert.equal(res.status, 200);
  const session = sessionCookie(res);

  res = await fetch(baseUrl + "/api/auth/check", { headers: { cookie: session } });
  assert.deepEqual(await res.json(), { authenticated: true });

  res = await fetch(baseUrl + "/api/auth/change-password", {
    method: "POST",
    headers: jsonHeaders(session),
    body: JSON.stringify({ currentPassword: PASSWORD, newPassword: "newpass456" }),
  });
  assert.equal(res.status, 200);

  res = await fetch(baseUrl + "/api/auth/logout", { method: "POST", headers: { cookie: session } });
  assert.equal(res.status, 200);

  for (let i = 0; i < 10; i++) {
    res = await fetch(baseUrl + "/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ password: "wrongpass" }),
    });
    assert.equal(res.status, 401);
  }
  res = await fetch(baseUrl + "/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ password: "wrongpass" }),
  });
  assert.equal(res.status, 429);
});

test("upload: pdf accepted, txt rejected with JSON error", async (t) => {
  const { baseUrl } = await startTestServer(t);
  const session = await setupAndLogin(baseUrl);

  const pdfForm = new FormData();
  pdfForm.append("pdf", new Blob(["%PDF-1.4\nfake"], { type: "application/pdf" }), "test.pdf");
  let res = await fetch(baseUrl + "/api/upload", { method: "POST", headers: { cookie: session }, body: pdfForm });
  assert.equal(res.status, 200);

  const txtForm = new FormData();
  txtForm.append("pdf", new Blob(["hello"], { type: "text/plain" }), "notes.txt");
  res = await fetch(baseUrl + "/api/upload", { method: "POST", headers: { cookie: session }, body: txtForm });
  assert.equal(res.status, 400);
  assert.match(res.headers.get("content-type") || "", /application\/json/);
  const body = await res.json();
  assert.ok(body.error);
});

test("library: pdf served, regal rejected", async (t) => {
  const { baseUrl, libraryDir } = await startTestServer(t);
  const session = await setupAndLogin(baseUrl);
  fs.writeFileSync(path.join(libraryDir, "Song.pdf"), "%PDF-1.4\ntest");
  fs.writeFileSync(path.join(libraryDir, "Song.regal"), "fake");

  let res = await fetch(baseUrl + "/library/Song.pdf", { headers: { cookie: session } });
  assert.equal(res.status, 200);

  res = await fetch(baseUrl + "/library/Song.regal", { headers: { cookie: session } });
  assert.equal(res.status, 400);
});

test("download: pdf and regal original.pdf with attachment disposition", async (t) => {
  const { baseUrl, libraryDir } = await startTestServer(t);
  const session = await setupAndLogin(baseUrl);
  fs.writeFileSync(path.join(libraryDir, "Piece.pdf"), "%PDF-1.4\npdf-bytes");
  const regalPath = path.join(libraryDir, "Piece.regal");
  await new Promise((resolve, reject) => {
    const output = fs.createWriteStream(regalPath);
    const archive = archiver("zip", { zlib: { level: 5 } });
    output.on("close", resolve);
    output.on("error", reject);
    archive.on("error", reject);
    archive.pipe(output);
    archive.append(JSON.stringify({ pageCount: 1 }), { name: "manifest.json" });
    archive.append("%PDF-1.4\nregal-test", { name: "original.pdf" });
    archive.finalize();
  });

  let res = await fetch(baseUrl + "/api/files/Piece.pdf/download", { headers: { cookie: session } });
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-disposition") || "", /attachment/);
  assert.equal(await res.text(), "%PDF-1.4\npdf-bytes");

  res = await fetch(baseUrl + "/api/files/Piece.regal/download", { headers: { cookie: session } });
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-disposition") || "", /attachment/);
  assert.equal(await res.text(), "%PDF-1.4\nregal-test");
});

test("paired rename and delete", async (t) => {
  const { baseUrl, libraryDir } = await startTestServer(t);
  const session = await setupAndLogin(baseUrl);
  fs.writeFileSync(path.join(libraryDir, "Piece.pdf"), "%PDF-1.4\npdf");
  fs.writeFileSync(path.join(libraryDir, "Piece.regal"), "regal-bytes");

  let res = await fetch(baseUrl + "/api/shelves", {
    method: "POST",
    headers: jsonHeaders(session),
    body: JSON.stringify({ name: "Shelf" }),
  });
  assert.equal(res.status, 200);
  const shelf = await res.json();

  res = await fetch(baseUrl + "/api/shelves/" + shelf.id + "/files", {
    method: "POST",
    headers: jsonHeaders(session),
    body: JSON.stringify({ fileName: "Piece.pdf" }),
  });
  assert.equal(res.status, 200);
  res = await fetch(baseUrl + "/api/shelves/" + shelf.id + "/files", {
    method: "POST",
    headers: jsonHeaders(session),
    body: JSON.stringify({ fileName: "Piece.regal" }),
  });
  assert.equal(res.status, 200);

  res = await fetch(baseUrl + "/api/favorites", {
    method: "POST",
    headers: jsonHeaders(session),
    body: JSON.stringify({ fileName: "Piece.pdf" }),
  });
  assert.equal(res.status, 200);
  res = await fetch(baseUrl + "/api/favorites", {
    method: "POST",
    headers: jsonHeaders(session),
    body: JSON.stringify({ fileName: "Piece.regal" }),
  });
  assert.equal(res.status, 200);

  res = await fetch(baseUrl + "/api/annotations/Piece.pdf/1", {
    method: "PUT",
    headers: jsonHeaders(session),
    body: JSON.stringify({ strokes: [{ points: [[0, 0], [1, 1]] }] }),
  });
  assert.equal(res.status, 200);
  res = await fetch(baseUrl + "/api/annotations/Piece.regal/1", {
    method: "PUT",
    headers: jsonHeaders(session),
    body: JSON.stringify({ strokes: [{ points: [[0, 0], [2, 2]] }] }),
  });
  assert.equal(res.status, 200);

  res = await fetch(baseUrl + "/api/files/Piece.regal/rename", {
    method: "PUT",
    headers: jsonHeaders(session),
    body: JSON.stringify({ newName: "Renamed", renamePair: true }),
  });
  assert.equal(res.status, 200);
  const renameBody = await res.json();
  assert.equal(renameBody.renamedPair, "Renamed.pdf");

  assert.ok(fs.existsSync(path.join(libraryDir, "Renamed.pdf")));
  assert.ok(fs.existsSync(path.join(libraryDir, "Renamed.regal")));
  assert.ok(!fs.existsSync(path.join(libraryDir, "Piece.pdf")));
  assert.ok(!fs.existsSync(path.join(libraryDir, "Piece.regal")));

  res = await fetch(baseUrl + "/api/shelves", { headers: { cookie: session } });
  const shelves = await res.json();
  const shelfFiles = shelves.find((s) => s.id === shelf.id).files;
  assert.ok(shelfFiles.includes("Renamed.pdf"));
  assert.ok(shelfFiles.includes("Renamed.regal"));

  res = await fetch(baseUrl + "/api/favorites", { headers: { cookie: session } });
  const favs = await res.json();
  assert.ok(favs.includes("Renamed.pdf"));
  assert.ok(favs.includes("Renamed.regal"));

  res = await fetch(baseUrl + "/api/annotations/Renamed.pdf", { headers: { cookie: session } });
  assert.deepEqual(await res.json(), { "1": [{ points: [[0, 0], [1, 1]] }] });

  res = await fetch(baseUrl + "/api/files/Renamed.regal", { method: "DELETE", headers: { cookie: session } });
  assert.equal(res.status, 200);
  assert.ok(!fs.existsSync(path.join(libraryDir, "Renamed.regal")));

  res = await fetch(baseUrl + "/api/shelves", { headers: { cookie: session } });
  const shelves2 = await res.json();
  assert.ok(!shelves2.find((s) => s.id === shelf.id).files.includes("Renamed.regal"));

  res = await fetch(baseUrl + "/api/favorites", { headers: { cookie: session } });
  const favs2 = await res.json();
  assert.ok(!favs2.includes("Renamed.regal"));

  res = await fetch(baseUrl + "/api/annotations/Renamed.regal", { headers: { cookie: session } });
  assert.deepEqual(await res.json(), {});

  res = await fetch(baseUrl + "/api/files/Renamed.regal", { method: "DELETE", headers: { cookie: session } });
  assert.equal(res.status, 404);
});

test("large JSON body accepted", async (t) => {
  const { baseUrl, libraryDir } = await startTestServer(t);
  const session = await setupAndLogin(baseUrl);
  fs.writeFileSync(path.join(libraryDir, "Large.pdf"), "%PDF-1.4\nx");
  const pad = "x".repeat(160 * 1024);
  const body = JSON.stringify({ strokes: [{ points: [[0, 0], [1, 1]], pad }] });
  assert.ok(body.length > 150 * 1024);
  const res = await fetch(baseUrl + "/api/annotations/Large.pdf/1", {
    method: "PUT",
    headers: jsonHeaders(session),
    body,
  });
  assert.equal(res.status, 200);
});

test("TRUST_PROXY=1: rate limit keyed on X-Forwarded-For", async (t) => {
  const { baseUrl } = await startTestServer(t, { TRUST_PROXY: "1" });

  const setupRes = await fetch(baseUrl + "/api/auth/setup", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ password: PASSWORD }),
  });
  assert.equal(setupRes.status, 200);

  const bad = (ip) => fetch(baseUrl + "/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": ip },
    body: JSON.stringify({ password: "nope" }),
  });

  for (let i = 0; i < 10; i++) {
    const res = await bad("10.0.0.1");
    assert.equal(res.status, 401);
  }
  const res11 = await bad("10.0.0.1");
  assert.equal(res11.status, 429);

  const resNew = await bad("10.0.0.2");
  assert.equal(resNew.status, 401);
});


test("metadata: put/get, validation, rename sync, pair-delete retention, and cleanup", async (t) => {
  const { baseUrl, libraryDir } = await startTestServer(t);
  const session = await setupAndLogin(baseUrl);

  let res = await fetch(baseUrl + "/api/metadata", { headers: { cookie: session } });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { metadata: {} });

  res = await fetch(baseUrl + "/api/metadata/bad.txt", {
    method: "PUT",
    headers: jsonHeaders(session),
    body: JSON.stringify({ composer: "X" }),
  });
  assert.equal(res.status, 400);

  res = await fetch(baseUrl + "/api/metadata/Missing.pdf", {
    method: "PUT",
    headers: jsonHeaders(session),
    body: JSON.stringify({ composer: "X" }),
  });
  assert.equal(res.status, 404);

  fs.writeFileSync(path.join(libraryDir, "Sonata.pdf"), "%PDF-1.4\nsonata");
  fs.writeFileSync(path.join(libraryDir, "Sonata.regal"), "fake");

  const comments = "x".repeat(2500);
  res = await fetch(baseUrl + "/api/metadata/Sonata.pdf", {
    method: "PUT",
    headers: jsonHeaders(session),
    body: JSON.stringify({
      composer: "  Beethoven  ",
      year: "1801",
      genre: "Classical",
      instrument: "Piano",
      players: "Solo",
      origin: "Op. 27",
      comments,
    }),
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.success, true);
  assert.equal(body.key, "sonata");
  assert.equal(body.metadata.composer, "Beethoven");
  assert.equal(body.metadata.comments.length, 2000);

  res = await fetch(baseUrl + "/api/metadata", { headers: { cookie: session } });
  let data = await res.json();
  assert.deepEqual(data.metadata.sonata, body.metadata);

  res = await fetch(baseUrl + "/api/files/Sonata.regal/rename", {
    method: "PUT",
    headers: jsonHeaders(session),
    body: JSON.stringify({ newName: "Moonlight", renamePair: true }),
  });
  assert.equal(res.status, 200);

  res = await fetch(baseUrl + "/api/metadata", { headers: { cookie: session } });
  data = await res.json();
  assert.ok(data.metadata.moonlight);
  assert.ok(!data.metadata.sonata);

  res = await fetch(baseUrl + "/api/files/Moonlight.pdf", { method: "DELETE", headers: { cookie: session } });
  assert.equal(res.status, 200);
  res = await fetch(baseUrl + "/api/metadata", { headers: { cookie: session } });
  data = await res.json();
  assert.ok(data.metadata.moonlight);

  res = await fetch(baseUrl + "/api/files/Moonlight.regal", { method: "DELETE", headers: { cookie: session } });
  assert.equal(res.status, 200);
  res = await fetch(baseUrl + "/api/metadata", { headers: { cookie: session } });
  data = await res.json();
  assert.ok(!data.metadata.moonlight);

  fs.writeFileSync(path.join(libraryDir, "ClearMe.pdf"), "%PDF-1.4\nclear");
  res = await fetch(baseUrl + "/api/metadata/ClearMe.pdf", {
    method: "PUT",
    headers: jsonHeaders(session),
    body: JSON.stringify({ composer: "Bach" }),
  });
  assert.equal(res.status, 200);

  res = await fetch(baseUrl + "/api/metadata/ClearMe.pdf", {
    method: "PUT",
    headers: jsonHeaders(session),
    body: JSON.stringify({ composer: "   " }),
  });
  assert.equal(res.status, 200);

  res = await fetch(baseUrl + "/api/metadata", { headers: { cookie: session } });
  data = await res.json();
  assert.ok(!data.metadata.clearme);
});

test("subfolders: recursive scan, organize by composer, nested rename/download, and empty-dir pruning", async (t) => {
  const { baseUrl, libraryDir } = await startTestServer(t);
  const session = await setupAndLogin(baseUrl);

  // 1. Path traversal / hidden segments rejected
  let res = await fetch(baseUrl + "/library/" + encodeURIComponent("../secret.pdf"), { headers: { cookie: session } });
  assert.equal(res.status, 400);
  res = await fetch(baseUrl + "/library/" + encodeURIComponent(".hidden/foo.pdf"), { headers: { cookie: session } });
  assert.equal(res.status, 400);

  // 2. Nested file: recursive scan + nested download with basename disposition
  const chon = path.join(libraryDir, "Chopin");
  fs.mkdirSync(chon, { recursive: true });
  fs.writeFileSync(path.join(chon, "Nocturne.pdf"), "%PDF-1.4\nChopin");

  res = await fetch(baseUrl + "/api/files", { headers: { cookie: session } });
  assert.equal(res.status, 200);
  const files = await res.json();
  const nested = files.find(f => f.name === "Chopin/Nocturne.pdf");
  assert.ok(nested, "expected Chopin/Nocturne.pdf in file list");
  assert.equal(nested.folder, "Chopin");
  assert.equal(nested.type, "pdf");

  res = await fetch(baseUrl + "/api/files/" + encodeURIComponent("Chopin/Nocturne.pdf") + "/download", { headers: { cookie: session } });
  assert.equal(res.status, 200);
  const disposition = res.headers.get("content-disposition") || "";
  assert.ok(disposition.includes("filename=\u0022Nocturne.pdf\u0022"), "disposition: " + disposition);
  assert.ok(!disposition.includes("Chopin"), "disposition must not include the folder: " + disposition);

  // 3. Organize without composer -> 400
  fs.writeFileSync(path.join(libraryDir, "Root.pdf"), "%PDF-1.4\nroot");
  res = await fetch(baseUrl + "/api/files/" + encodeURIComponent("Root.pdf") + "/organize", { method: "POST", headers: jsonHeaders(session) });
  assert.equal(res.status, 400);

  // 4. Organize with composer set
  fs.writeFileSync(path.join(libraryDir, "Root.regal"), "fake-regal");
  res = await fetch(baseUrl + "/api/metadata/" + encodeURIComponent("Root.pdf"), {
    method: "PUT",
    headers: jsonHeaders(session),
    body: JSON.stringify({ composer: "Ludwig van Beethoven" }),
  });
  assert.equal(res.status, 200);

  res = await fetch(baseUrl + "/api/shelves", { method: "POST", headers: jsonHeaders(session), body: JSON.stringify({ name: "Test Shelf" }) });
  assert.equal(res.status, 200);
  const shelf = await res.json();

  res = await fetch(baseUrl + "/api/favorites", { method: "POST", headers: jsonHeaders(session), body: JSON.stringify({ fileName: "Root.regal" }) });
  assert.equal(res.status, 200);

  res = await fetch(baseUrl + "/api/shelves/" + encodeURIComponent(shelf.id) + "/files", { method: "POST", headers: jsonHeaders(session), body: JSON.stringify({ fileName: "Root.regal" }) });
  assert.equal(res.status, 200);

  res = await fetch(baseUrl + "/api/files/" + encodeURIComponent("Root.pdf") + "/organize", { method: "POST", headers: jsonHeaders(session) });
  assert.equal(res.status, 200);
  const org = await res.json();
  assert.equal(org.success, true);
  assert.equal(org.newName, "Ludwig van Beethoven/Root.pdf");
  assert.equal(org.folder, "Ludwig van Beethoven");
  assert.equal(org.movedPair, "Ludwig van Beethoven/Root.regal");

  assert.ok(fs.existsSync(path.join(libraryDir, "Ludwig van Beethoven", "Root.pdf")));
  assert.ok(fs.existsSync(path.join(libraryDir, "Ludwig van Beethoven", "Root.regal")));
  assert.ok(!fs.existsSync(path.join(libraryDir, "Root.pdf")));
  assert.ok(!fs.existsSync(path.join(libraryDir, "Root.regal")));

  res = await fetch(baseUrl + "/api/metadata", { headers: { cookie: session } });
  const meta = await res.json();
  assert.ok(meta.metadata["ludwig van beethoven/root"], "metadata key ludwig van beethoven/root missing");

  res = await fetch(baseUrl + "/api/favorites", { headers: { cookie: session } });
  const favs = await res.json();
  assert.ok(favs.includes("Ludwig van Beethoven/Root.regal"));

  res = await fetch(baseUrl + "/api/shelves", { headers: { cookie: session } });
  const shelves = await res.json();
  assert.ok(shelves.find((s) => s.id === shelf.id).files.includes("Ludwig van Beethoven/Root.regal"));

  // Re-organize is a no-op
  res = await fetch(baseUrl + "/api/files/" + encodeURIComponent("Ludwig van Beethoven/Root.pdf") + "/organize", { method: "POST", headers: jsonHeaders(session) });
  assert.equal(res.status, 200);
  const org2 = await res.json();
  assert.equal(org2.unchanged, true);

  // 5. Subfolder rename: reject slashes, then rename pair inside subfolder
  res = await fetch(baseUrl + "/api/files/" + encodeURIComponent("Ludwig van Beethoven/Root.pdf") + "/rename", {
    method: "PUT",
    headers: jsonHeaders(session),
    body: JSON.stringify({ newName: "Bad/Name" }),
  });
  assert.equal(res.status, 400);

  res = await fetch(baseUrl + "/api/files/" + encodeURIComponent("Ludwig van Beethoven/Root.pdf") + "/rename", {
    method: "PUT",
    headers: jsonHeaders(session),
    body: JSON.stringify({ newName: "Sonata", renamePair: true }),
  });
  assert.equal(res.status, 200);
  const ren = await res.json();
  assert.equal(ren.newName, "Ludwig van Beethoven/Sonata.pdf");
  assert.equal(ren.renamedPair, "Ludwig van Beethoven/Sonata.regal");
  assert.ok(fs.existsSync(path.join(libraryDir, "Ludwig van Beethoven", "Sonata.pdf")));
  assert.ok(fs.existsSync(path.join(libraryDir, "Ludwig van Beethoven", "Sonata.regal")));
  assert.ok(!fs.existsSync(path.join(libraryDir, "Ludwig van Beethoven", "Root.pdf")));
  assert.ok(!fs.existsSync(path.join(libraryDir, "Ludwig van Beethoven", "Root.regal")));

  // 6. Empty-folder pruning
  res = await fetch(baseUrl + "/api/files/" + encodeURIComponent("Ludwig van Beethoven/Sonata.pdf"), { method: "DELETE", headers: { cookie: session } });
  assert.equal(res.status, 200);
  res = await fetch(baseUrl + "/api/files/" + encodeURIComponent("Ludwig van Beethoven/Sonata.regal"), { method: "DELETE", headers: { cookie: session } });
  assert.equal(res.status, 200);
  assert.ok(!fs.existsSync(path.join(libraryDir, "Ludwig van Beethoven")), "empty subfolder should be pruned");
  assert.ok(fs.existsSync(libraryDir), "library root must remain");
});
