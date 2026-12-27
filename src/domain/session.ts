export const SESSION_COOKIE = "veyora_workspace";

export type WorkspaceSession = {
  userId: string;
  organizationId: string;
  exp: number;
};

export type WorkspaceIdentity = {
  userId: string;
  organizationId: string;
  organizationName: string;
  displayName: string;
  email: string;
};
