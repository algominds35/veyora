import { NextResponse } from "next/server";
import { AuthorizationError } from "@/auth/authorize";

/** A problem the customer can act on; its message is shown as written. */
export class RequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "RequestError";
  }
}

/** Runs a route handler and turns failures into the API's error shape. */
export async function respond(
  work: () => Promise<Record<string, unknown>>,
  status = 200,
): Promise<NextResponse> {
  try {
    return NextResponse.json({ ok: true, ...(await work()) }, { status });
  } catch (error) {
    if (error instanceof AuthorizationError || error instanceof RequestError) {
      return NextResponse.json(
        { ok: false, code: error.code, message: error.message },
        { status: error.status },
      );
    }
    console.error("Request failed", error);
    return NextResponse.json(
      { ok: false, code: "SERVER_ERROR", message: "Something went wrong on our side. Please try again." },
      { status: 500 },
    );
  }
}
