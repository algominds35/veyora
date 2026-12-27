/**
 * Multi-tenant identity carried by every development.
 * Phase 1 loads published configs from a local registry.
 * Later phases resolve the same identifiers through Supabase with RLS.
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
