import { NextResponse } from "next/server";
import { z } from "zod";
import { SESSION_COOKIE } from "@/domain/session";
import { getProjectRepository } from "@/persistence";
import { readSession } from "@/auth/authorize";
import { signSession } from "@/auth/session-token";

const selectSchema = z.object({
  userId: z.string().min(1),
  organizationId: z.string().min(1),
});

export async function GET() {
  const repository = getProjectRepository();
  await repository.ensureReady();
  const identities = await repository.listDemoIdentities();
  const session = await readSession();
  const current = session
    ? identities.find(
        (identity) =>
          identity.userId === session.userId && identity.organizationId === session.organizationId,
      ) ?? null
    : null;

  return NextResponse.json({
    ok: true,
    current,
    identities,
  });
}

export async function POST(request: Request) {
  const body: unknown = await request.json();
  const parsed = selectSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, code: "INVALID_SESSION", message: "Choose a valid workspace." },
      { status: 400 },
    );
  }

  const repository = getProjectRepository();
  await repository.ensureReady();
  const membership = await repository.getMembership(parsed.data.userId, parsed.data.organizationId);
  if (!membership) {
    return NextResponse.json(
      { ok: false, code: "FORBIDDEN", message: "That workspace is not available." },
      { status: 403 },
    );
  }

  const token = await signSession(parsed.data);
  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 14,
  });
  return response;
}

export async function DELETE() {
  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return response;
}
