import { enquiryInputSchema } from "@/domain/enquiry";
import { getProjectRepository } from "@/persistence";
import { RequestError, respond } from "@/server/respond";

const PER_VISITOR = 5;
const PER_SHOWROOM = 60;
const WINDOW_MS = 10 * 60_000;
const recent = new Map<string, number[]>();

function allow(key: string, limit: number): boolean {
  const now = Date.now();
  for (const [other, stamps] of recent) {
    if (stamps.at(-1)! < now - WINDOW_MS) recent.delete(other);
  }
  const stamps = (recent.get(key) ?? []).filter((stamp) => stamp > now - WINDOW_MS);
  if (stamps.length >= limit) {
    return false;
  }
  recent.set(key, [...stamps, now]);
  return true;
}

/** Public: buyers have no account. Only a live showroom accepts enquiries. */
export async function POST(request: Request, context: { params: Promise<{ slug: string }> }) {
  return respond(async () => {
    const { slug } = await context.params;
    const input = enquiryInputSchema.safeParse(await request.json().catch(() => null));
    if (!input.success) {
      const [issue] = input.error.issues;
      const field = issue?.path[0];
      const readable = field === "name" || field === "email" || field === "preferredDate";
      throw new RequestError(400, "INVALID_ENQUIRY", readable ? issue!.message : "Check the form and try again.");
    }
    const repository = getProjectRepository();
    await repository.ensureReady();
    const showroom = await repository.getPublishedShowroomBySlug(slug);
    if (!showroom || showroom.specs.fictionalNotice) {
      throw new RequestError(404, "SHOWROOM_NOT_FOUND", "This showroom is not taking enquiries.");
    }
    const visitor = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "direct";
    if (!allow(`visitor:${visitor}`, PER_VISITOR) || !allow(`showroom:${slug}`, PER_SHOWROOM)) {
      throw new RequestError(429, "RATE_LIMITED", "Too many messages in a short time. Please try again in a few minutes.");
    }
    const { website, residenceId, phone, preferredDate, message, ...details } = input.data;
    if (!website) {
      await repository.saveEnquiry({
        ...details,
        id: `enquiry-${crypto.randomUUID()}`,
        organizationId: showroom.organizationId,
        developmentId: showroom.developmentId,
        residenceName: showroom.residences.find((residence) => residence.id === residenceId)?.name ?? null,
        phone: phone ?? null,
        preferredDate: preferredDate ?? null,
        message: message ?? null,
        createdAt: new Date().toISOString(),
      });
    }
    return {};
  }, 201);
}
