/**
 * Multi-tenant identity carried by every development.
 * Phase 2 resolves these identifiers through the project repository and
 * rejects reads that do not belong to the current workspace.
 */
export type TenantScope = {
  organizationId: string;
  developmentId: string;
};

export type OrganizationRole = "owner" | "admin" | "editor" | "viewer" | "platform_admin";

export function assertTenantScope(scope: TenantScope): void {
  if (!scope.organizationId || !scope.developmentId) {
    throw new Error("A showroom must belong to an organization and a development.");
  }
}
