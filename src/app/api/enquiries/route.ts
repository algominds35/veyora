import { NextResponse } from "next/server";
import { enquiryRequestSchema } from "@/engine/schema";

export async function POST(request: Request) {
  const body: unknown = await request.json();
  const parsed = enquiryRequestSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        code: "INVALID_ENQUIRY",
        message: "The viewing request is incomplete or invalid.",
      },
      { status: 400 },
    );
  }

  return NextResponse.json(
    {
      ok: false,
      code: "LEAD_STORE_UNAVAILABLE",
      message:
        "The viewing request was not saved. Lead storage is not configured in this Phase 1 preview.",
    },
    { status: 503 },
  );
}
