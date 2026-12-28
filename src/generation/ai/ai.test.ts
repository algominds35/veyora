import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";
import type { ModelResidence, Source } from "../model";
import { mergeDocumentReading, mergeImageReadings } from "./merge";
import { AiUnavailableError, OpenAiAnalyst } from "./openai";
import type { DocumentReading } from "./schema";

const source = (page: number): Source => ({ kind: "document", assetId: "a", filename: "b.pdf", page });

const emptyFacts: DocumentReading["facts"] = {
  name: null, developer: null, location: null, address: null, description: null, completion: null,
  residenceCount: null, buildingCount: null, email: null, phone: null, whatsapp: null,
};

const row: DocumentReading["residences"][number] = {
  unitNumber: "7C", name: null, typeLabel: null, level: null, bedrooms: 2, bathrooms: null,
  interiorArea: 94, exteriorArea: null, areaUnit: "sqm", price: 910000, currency: "EUR",
  priceOnRequest: null, availability: null, page: 1,
};

describe("checking AI answers against the document", () => {
  const text = "Apartment 7C  94 m²  €910,000  Handover spring 2028";
  const merge = (reading: Partial<DocumentReading>, residences: ModelResidence[] = []) =>
    mergeDocumentReading(
      { facts: {}, residences, amenities: [] },
      { facts: emptyFacts, residences: [], amenities: [], ...reading },
      (page) => (page === 1 ? text : null),
      source,
    );

  it("supports values printed on the cited page", () => {
    const { residences, facts } = merge({
      residences: [row],
      facts: { ...emptyFacts, completion: { value: "spring 2028", page: 1, quote: "Handover spring 2028" } },
    });
    assert.equal(residences[0]!.confidence, "supported");
    assert.equal(residences[0]!.price, 910000);
    assert.equal(facts.completion!.confidence, "supported");
  });

  it("asks the customer about values that are not on the page", () => {
    const { residences, facts } = merge({
      residences: [{ ...row, price: 990000 }],
      facts: { ...emptyFacts, completion: { value: "2027", page: 1, quote: "Completion 2027" } },
    });
    assert.equal(residences[0]!.confidence, "uncertain");
    assert.equal(facts.completion!.confidence, "uncertain");
  });

  it("drops answers citing pages that do not exist and amenities nobody mentioned", () => {
    const { residences, amenities } = merge({
      residences: [{ ...row, page: 9 }],
      amenities: [{ name: "Infinity pool", summary: null, page: 1 }],
    });
    assert.deepEqual(residences, []);
    assert.deepEqual(amenities, []);
  });

  it("never replaces a value already read from the document", () => {
    const existing: ModelResidence = {
      id: "residence-7c", unitNumber: "7C", name: "Residence 7C", price: 910000, currency: "EUR",
      source: source(1), confidence: "supported",
    };
    const { residences } = merge({ residences: [{ ...row, price: 1 }] }, [existing]);
    assert.equal(residences[0]!.price, 910000);
  });

  it("keeps a caption's classification over a visual guess", () => {
    const image = { assetId: "i", category: "interior" as const, residenceIds: [], source: source(1), confidence: "supported" as const };
    const reading = { imageId: "i", category: "exterior" as const, roomKind: null, description: "x", certain: true, planRooms: [], outlines: [], features: [] };
    assert.equal(mergeImageReadings([image], [reading])[0]!.category, "interior");
  });
});

describe("OpenAI requests", () => {
  let server: Server;
  let url: string;
  const replies: Array<{ status: number; body: unknown }> = [];
  const requests: Array<Record<string, unknown>> = [];

  before(async () => {
    server = createServer((request, response) => {
      let body = "";
      request.on("data", (chunk) => (body += chunk));
      request.on("end", () => {
        requests.push(JSON.parse(body));
        const reply = replies.shift() ?? { status: 500, body: {} };
        response.writeHead(reply.status, { "Content-Type": "application/json" });
        response.end(JSON.stringify(reply.body));
      });
    });
    await new Promise<void>((resolve) => server.listen(0, resolve));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  after(() => server.close());

  const answer = (value: unknown) => ({
    status: 200,
    body: {
      output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(value) }] }],
      usage: { input_tokens: 100, output_tokens: 20 },
    },
  });

  it("retries a busy service, requests strict output and counts tokens", async () => {
    const analyst = new OpenAiAnalyst("key", "test-model", url, 1);
    replies.push({ status: 429, body: {} }, answer({ facts: emptyFacts, residences: [row], amenities: [] }));
    const reading = await analyst.readDocument({ filename: "b.pdf", pages: [{ number: 1, text: "7C" }] });
    assert.equal(reading.residences.length, 1);
    assert.deepEqual(analyst.usage, { model: "test-model", inputTokens: 100, outputTokens: 20 });
    const format = (requests.at(-1)!.text as { format: { strict: boolean; schema: { additionalProperties: boolean } } }).format;
    assert.equal(format.strict, true);
    assert.equal(format.schema.additionalProperties, false);
  });

  it("does not retry an account without credit, and says so", async () => {
    const analyst = new OpenAiAnalyst("key", "test-model", url, 1);
    const before = requests.length;
    replies.push({ status: 429, body: { error: { code: "insufficient_quota" } } });
    await assert.rejects(analyst.readDocument({ filename: "b.pdf", pages: [{ number: 1, text: "7C" }] }), /insufficient_quota/);
    assert.equal(requests.length - before, 1);
  });

  it("ignores images it was not asked about", async () => {
    const analyst = new OpenAiAnalyst("key", "test-model", url, 1);
    const image = { category: "exterior", roomKind: null, description: "", certain: true, planRooms: [], outlines: [], features: [] };
    replies.push(answer({ images: [{ imageId: "one", ...image }, { imageId: "other", ...image }] }));
    const readings = await analyst.readImages([{ id: "one", context: "", jpeg: Buffer.from("x") }]);
    assert.deepEqual(readings.map((reading) => reading.imageId), ["one"]);
  });

  it("reports an unusable answer instead of guessing", async () => {
    const analyst = new OpenAiAnalyst("key", "test-model", url, 1);
    replies.push(answer({ facts: {} }));
    await assert.rejects(analyst.readDocument({ filename: "b.pdf", pages: [] }), AiUnavailableError);
    replies.push({ status: 401, body: {} });
    await assert.rejects(analyst.readDocument({ filename: "b.pdf", pages: [] }), /status 401/);
  });
});
