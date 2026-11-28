// One command from a fresh clone to a running stack: dependencies, `.env`, the model key, then
// compose. Uses only Node built-ins, since it runs before anything is installed.
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";

const KEY_LINE = /^OPENROUTER_API_KEY=(.*)$/mu;

function run(command: string, args: string[]) {
  console.log(`\n> ${command} ${args.join(" ")}`);
  const result = spawnSync(command, args, { stdio: "inherit" });
  if (result.error) throw new Error(`${command} could not be started: ${result.error.message}`);
  if (result.status !== 0) process.exit(result.status ?? 1);
}

function requireDocker() {
  const probe = spawnSync("docker", ["compose", "version"], { stdio: "ignore" });
  if (probe.status === 0) return;
  console.error("Docker with the compose plugin is required: https://docs.docker.com/get-docker/");
  process.exit(1);
}

async function ensureModelKey() {
  const env = readFileSync(".env", "utf8");
  if (KEY_LINE.exec(env)?.[1]?.trim()) return;
  if (!process.stdin.isTTY) {
    console.error("Set OPENROUTER_API_KEY in .env (https://openrouter.ai/keys), then run again.");
    process.exit(1);
  }
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  const key = (await prompt.question("OpenRouter API key (https://openrouter.ai/keys): ")).trim();
  prompt.close();
  if (key === "") {
    console.error("No key given. Set OPENROUTER_API_KEY in .env, then run again.");
    process.exit(1);
  }
  writeFileSync(
    ".env",
    env.replace(KEY_LINE, () => `OPENROUTER_API_KEY=${key}`),
  );
  console.log("Saved to .env.");
}

requireDocker();
run("pnpm", ["install", "--frozen-lockfile"]);
if (existsSync(".env")) {
  console.log("\n.env exists; left as it is.");
} else {
  copyFileSync(".env.example", ".env");
  console.log("\nCopied .env.example to .env.");
}
await ensureModelKey();
run("docker", ["compose", "up", "--build", "--detach", "--wait"]);

const port = /^PORT=(\d+)$/mu.exec(readFileSync(".env", "utf8"))?.[1] ?? "4000";
console.log(`\nReady: http://localhost:${port}`);
console.log("Logs: docker compose logs --follow web worker. Stop: docker compose down.");
