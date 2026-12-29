import { HIGGSFIELD_API, HIGGSFIELD_MODEL, type CinematicResolution } from "./pricing";

export type HiggsfieldSubmit = {
  imageUrl: string;
  prompt: string;
  durationSeconds: number;
  resolution: CinematicResolution;
  idempotencyKey: string;
};

export type HiggsfieldHandle = {
  requestId: string;
  statusUrl: string;
  cancelUrl: string;
};

function credentials(): string {
  const key = process.env.HIGGSFIELD_API_KEY?.trim();
  if (!key) {
    throw new Error("HIGGSFIELD_API_KEY is not set.");
  }
  return key;
}

/** Server-only. Never import this from a client component. */
export async function submitImageToVideo(input: HiggsfieldSubmit): Promise<HiggsfieldHandle> {
  const response = await fetch(`${HIGGSFIELD_API}/${HIGGSFIELD_MODEL}`, {
    method: "POST",
    headers: {
      Authorization: `Key ${credentials()}`,
      "Content-Type": "application/json",
      "Idempotency-Key": input.idempotencyKey,
    },
    body: JSON.stringify({
      image_url: input.imageUrl,
      prompt: input.prompt,
      duration: input.durationSeconds,
      resolution: input.resolution,
      draft: input.resolution === "480p",
    }),
  });
  if (!response.ok) {
    throw new Error(`Higgsfield submission failed with ${response.status}.`);
  }
  const body = (await response.json()) as { request_id?: string; status_url?: string; cancel_url?: string };
  if (!body.request_id || !body.status_url || !body.cancel_url) {
    throw new Error("Higgsfield did not return a request handle.");
  }
  return { requestId: body.request_id, statusUrl: body.status_url, cancelUrl: body.cancel_url };
}
