import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { presets } from "../../web/lib/theme";

const cli = fileURLToPath(new URL("../dist/themespace.mjs", import.meta.url));

/**
 * A stand-in for the website's sign-in routes, whose real behaviour is tested
 * in web/scripts/test-api.ts. `answers` are what each poll gets, in order.
 */
async function start(t: TestContext, answers: string[], page?: string) {
  const home = await mkdtemp(join(tmpdir(), "themespace-test-"));
  const live = new Set<string>();
  let issued = 0;
  const server = createServer(async (request, response) => {
    const reply = (status: number, body: unknown) => {
      response.writeHead(status, { "Content-Type": "application/json" });
      response.end(JSON.stringify(body));
    };
    const token = request.headers.authorization?.slice(7) ?? "";
    if (request.url === "/api/auth/device/code")
      return reply(200, {
        device_code: "d",
        user_code: "ABCDEFGH",
        verification_uri_complete: `${page ?? origin}/device?user_code=ABCDEFGH`,
        expires_in: 60,
        interval: 0.01,
      });
    if (request.url === "/api/auth/device/token") {
      const answer = answers.shift() ?? "authorization_pending";
      if (answer === "drop") return void request.socket.destroy();
      if (answer !== "approve") return reply(400, { error: answer });
      const secret = `secret-token-${++issued}`;
      live.add(secret);
      return reply(200, { access_token: secret });
    }
    if (request.url === "/api/session") {
      if (request.method === "DELETE") live.delete(token);
      return reply(200, { user: live.has(token) ? { displayName: "Ada" } : null });
    }
    if (request.url === "/api/codes/SHJLK" && live.has(token))
      return reply(200, { code: "SHJLK", theme: { ...presets[1], name: "My private one" } });
    if (request.url === "/api/themes") return reply(200, { themes: [] });
    reply(404, {});
  });
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  t.after(async () => {
    server.close();
    await rm(home, { recursive: true, force: true });
  });
  const run = (...args: string[]) =>
    new Promise<{ code: number; out: string }>((done) =>
      execFile(
        process.execPath,
        [cli, ...args, "--server", origin],
        { env: { HOME: home, PATH: "/usr/bin:/bin", TMPDIR: home } },
        (error, stdout, stderr) => {
          const out = stdout + stderr;
          assert.doesNotMatch(out, /secret-token/, "the token is never printed");
          done({ code: error ? Number(error.code) : 0, out });
        },
      ),
    );
  return { run, live, server, file: join(home, ".config/themespace/auth.json") };
}

test("signing in waits for approval, keeps the token private, and signs out", async (t) => {
  const { run, live, file } = await start(t, ["authorization_pending", "drop", "approve"]);
  assert.match((await run("whoami")).out, /^Not signed in/);
  const login = await run("login");
  assert.equal(login.code, 0, login.out);
  assert.match(login.out, /ABCD-EFGH/);
  assert.match(login.out, /\/device\?user_code=ABCDEFGH/);
  assert.match(login.out, /Signed in as Ada\./);
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  assert.equal((await run("whoami")).out, "Ada\n");
  assert.match((await run("logout")).out, /^Signed out\./);
  assert.equal(live.size, 0, "it ended on the server too");
  await assert.rejects(readFile(file));
  assert.match((await run("logout")).out, /weren't signed in/);
});

test("signing in again ends the earlier sign-in", async (t) => {
  const { run, live } = await start(t, ["approve", "approve"]);
  await run("login");
  await run("login");
  assert.deepEqual([...live], ["secret-token-2"]);
});

test("a refused or late code signs nobody in", async (t) => {
  const { run, file } = await start(t, ["access_denied", "expired_token"]);
  const refused = await run("login");
  assert.equal(refused.code, 1);
  assert.match(refused.out, /turned down/);
  const late = await run("login");
  assert.equal(late.code, 1);
  assert.match(late.out, /ran out/);
  await assert.rejects(readFile(file));
});

test("--json prints the code, then the outcome, a line each", async (t) => {
  const { run } = await start(t, ["approve"]);
  const lines = (await run("login", "--json")).out.trim().split("\n").map((l) => JSON.parse(l));
  assert.equal(lines.length, 2);
  assert.equal(lines[0].code, "ABCD-EFGH");
  assert.deepEqual(Object.keys(lines[0]).sort(), ["code", "expiresIn", "url"]);
  assert.deepEqual(lines[1], { outcome: "approved", name: "Ada" });
  assert.deepEqual(JSON.parse((await run("whoami", "--json")).out), { signedIn: true, name: "Ada" });
});

test("signing out works when the server can't be reached", async (t) => {
  const { run, file, server } = await start(t, ["approve"]);
  await run("login");
  server.closeAllConnections();
  await new Promise((done) => server.close(done));
  assert.match((await run("logout")).out, /Signed out here/);
  await assert.rejects(readFile(file));
});

test("a sign-in page on another site is refused", async (t) => {
  const { run } = await start(t, [], "https://elsewhere.example");
  const login = await run("login");
  assert.equal(login.code, 1);
  assert.doesNotMatch(login.out, /elsewhere/);
});

test("a private theme's code opens with your sign-in, sent only to its server", async (t) => {
  const { run, file } = await start(t, ["approve"]);
  const bat = join(file, "../../bat");
  await mkdir(bat, { recursive: true });
  await writeFile(join(bat, "config"), "");
  const apply = () => run("apply", "shj-lk", "--app", "bat", "--dry-run");
  assert.match((await apply()).out, /no code you can open.*themespace login/);
  await run("login");
  assert.match((await apply()).out, /My private one/);
  const saved = JSON.parse(await readFile(file, "utf8")) as object;
  await writeFile(file, JSON.stringify({ ...saved, server: "http://127.0.0.1:1" }));
  assert.match((await apply()).out, /no code you can open/);
});
