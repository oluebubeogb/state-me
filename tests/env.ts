/** Shared test environment: separate database, no Redis, inline jobs, temporary media dir, AI off unless mocked. */
import { readFileSync, existsSync, mkdirSync } from "fs";
import path from "path";
import os from "os";

export function testEnv() {
  const env: Record<string, string> = {};
  if (existsSync(".env")) for (const l of readFileSync(".env", "utf8").split(/\r?\n/)) { const m = l.match(/^([A-Z0-9_]+)=(.*)$/); if (m) env[m[1]] = m[2].replace(/^"|"$/g, ""); }
  const url = process.env.TEST_DATABASE_URL || env.TEST_DATABASE_URL || "postgres://app@localhost:5433/state_me_test";
  const media = path.join(os.tmpdir(), "state-me-test-media");
  mkdirSync(media, { recursive: true });
  Object.assign(process.env, { DATABASE_URL: url, TEST_DATABASE_URL: url, REDIS_URL: "", INLINE_JOBS: "1", MEDIA_DIR: media, AUTH_SECRET: "test-secret-not-for-production", SMTP_URL: "" });
  delete process.env.REPLICATE_API_TOKEN;
  delete process.env.S3_BUCKET;
  return { url };
}
