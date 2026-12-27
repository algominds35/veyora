import { cookies } from "next/headers";
import { SESSION_COOKIE, type WorkspaceIdentity, type WorkspaceSession } from "@/domain/session";
import { getProjectRepository } from "@/persistence";
import { verifySessionToken } from "./session-token";

export class AuthorizationError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "AuthorizationError";
    this.status = status;
    this.code = code;
  }
}

export async function readSession(): Promise<WorkspaceSession | null> {
  const cookieStore = await cookies();
  return verifySessionToken(cookieStore.get(SESSION_COOKIE)?.value);
}

export async function requireIdentity(): Promise<WorkspaceIdentity> {
  const session = await readSession();
  if (!session) {
    throw new AuthorizationError(401, "UNAUTHENTICATED", "Choose a workspace to continue.");
  }

  const repository = getProjectRepository();
  await repository.ensureReady();
  const membership = await repository.getMembership(session.userId, session.organizationId);
  const user = await repository.getUser(session.userId);
  const organization = await repository.getOrganization(session.organizationId);
  if (!membership || !user || !organization) {
    throw new AuthorizationError(401, "UNAUTHENTICATED", "The workspace session is no longer valid.");
  }

  return {
    userId: user.id,
    organizationId: organization.id,
    organizationName: organization.name,
    displayName: user.displayName,
    email: user.email,
  };
}

export async function requireProject(projectId: string) {
  const identity = await requireIdentity();
  const project = await getProjectRepository().getProject(identity.organizationId, projectId);
  if (!project) {
    throw new AuthorizationError(404, "PROJECT_NOT_FOUND", "This project is not available in the current workspace.");
  }
  return { identity, project };
}
