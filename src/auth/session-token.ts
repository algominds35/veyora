import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import type { WorkspaceSession } from "@/domain/session";
import { dataDirectory, sessionSecretPath } from "@/persistence/paths";

const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 14;

async function readOrCreateLocalSecret(): Promise<string> {
  const configured = process.env.VEYORA_SESSION_SECRET?.trim();
  if (configured) {
    return configured;
  }

  await mkdir(dataDirectory(), { recursive: true });
  try {
    const existing = (await readFile(sessionSecretPath(), "utf8")).trim();
    if (existing) {
      return existing;
    }
  } catch {
    // Create a local secret on first use.
  }

  const secret = randomBytes(32).toString("hex");
  await writeFile(sessionSecretPath(), secret, { encoding: "utf8", mode: 0o600 });
  return secret;
}

async function sessionSecret(): Promise<string> {
  return readOrCreateLocalSecret();
}

function encode(value: string): string {
  return Buffer.from(value, "utf8").toString("base64url");
}

function decode(value: string): string {
  return Buffer.from(value, "base64url").toString("utf8");
}

export async function signSession(session: Omit<WorkspaceSession, "exp">): Promise<string> {
  const payload: WorkspaceSession = {
    ...session,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const body = encode(JSON.stringify(payload));
  const signature = createHmac("sha256", await sessionSecret()).update(body).digest("base64url");
  return `${body}.${signature}`;
}

export async function verifySessionToken(token: string | undefined): Promise<WorkspaceSession | null> {
  if (!token) {
    return null;
  }
  const [body, signature] = token.split(".");
  if (!body || !signature) {
    return null;
  }

  const expected = createHmac("sha256", await sessionSecret()).update(body).digest("base64url");
  const actualBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (actualBuffer.length !== expectedBuffer.length || !timingSafeEqual(actualBuffer, expectedBuffer)) {
    return null;
  }

  try {
    const parsed = JSON.parse(decode(body)) as WorkspaceSession;
    if (!parsed.userId || !parsed.organizationId || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
