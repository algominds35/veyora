"use client";

import { useState, type FormEvent } from "react";
import type { Availability } from "@/engine/schema";
import { formatAvailability } from "@/engine/format";
import type { Correction, ResidencePatch } from "@/generation/corrections";
import type {
  ImageCategory,
  ModelImage,
  ModelPlan,
  ModelResidence,
  PropertyFacts,
  PropertyModel,
  RoomKind,
  Source,
} from "@/generation/model";
import { levelsIn, levelsLabel } from "@/generation/vocabulary";
import { Button, Field, inputClass } from "@/ui/controls";
import { MarksButton } from "./marks-editor";

export type Correct = (correction: Correction) => Promise<boolean>;

const SQFT_PER_SQM = 10.763910416709722;
const COMMON_CURRENCIES = ["GBP", "EUR", "USD", "AED", "CHF", "SAR", "QAR", "AUD", "CAD", "SGD"];
const CURRENCIES = [
  ...COMMON_CURRENCIES,
  ...Intl.supportedValuesOf("currency").filter((code) => !COMMON_CURRENCIES.includes(code)),
];
const AVAILABILITY: Availability[] = ["available", "reserved", "sold", "coming_soon"];

const CATEGORY_LABELS: Array<[ImageCategory, string]> = [
  ["exterior", "Exterior"],
  ["interior", "Interior"],
  ["amenity", "Amenity"],
  ["surroundings", "Surroundings"],
  ["aerial", "Aerial view"],
  ["master_plan", "Site plan"],
  ["floor_plan", "Floor plan"],
  ["logo", "Logo"],
];

export const ROOM_LABELS: Array<[RoomKind, string]> = [
  ["living", "Living room"],
  ["kitchen", "Kitchen"],
  ["dining", "Dining room"],
  ["primary_bedroom", "Primary bedroom"],
  ["bedroom", "Bedroom"],
  ["bathroom", "Bathroom"],
  ["terrace", "Terrace"],
  ["other", "Another room"],
];

export function sourceLabel(source: Source): string {
  if (source.kind === "customer") {
    return "Entered by you";
  }
  return source.kind === "document"
    ? `From ${source.filename}, page ${source.page}`
    : `From ${source.filename}`;
}

function CurrencySelect(props: { value: string; onChange: (value: string) => void; label: string }) {
  return (
    <select
      aria-label={props.label}
      value={props.value}
      onChange={(event) => props.onChange(event.target.value)}
      className={inputClass}
    >
      <option value="">Choose</option>
      {CURRENCIES.map((code) => (
        <option key={code}>{code}</option>
      ))}
    </select>
  );
}

export const FACT_FIELDS: Array<{ field: keyof PropertyFacts; label: string; type?: "number" | "email" | "tel" | "long" }> = [
  { field: "name", label: "Development name" },
  { field: "location", label: "Location" },
  { field: "address", label: "Address" },
  { field: "description", label: "Description", type: "long" },
  { field: "disclaimer", label: "Legal note shown to buyers", type: "long" },
  { field: "developer", label: "Developer" },
  { field: "completion", label: "Completion" },
  { field: "residenceCount", label: "Number of residences", type: "number" },
  { field: "buildingCount", label: "Number of buildings", type: "number" },
  { field: "email", label: "Contact email", type: "email" },
  { field: "phone", label: "Contact phone", type: "tel" },
  { field: "whatsapp", label: "WhatsApp number, with country code", type: "tel" },
];

export function FactEditor({
  model,
  field,
  correct,
}: {
  model: PropertyModel;
  field: keyof PropertyFacts;
  correct: Correct;
}) {
  const fact = model.facts[field];
  const { label, type } = FACT_FIELDS.find((entry) => entry.field === field)!;
  const stored = fact === undefined ? "" : String(fact.value);
  const [draft, setDraft] = useState<string | null>(null);
  const value = draft ?? stored;
  const dirty = value.trim() !== stored;

  async function save(event: FormEvent) {
    event.preventDefault();
    const text = value.trim();
    const next = text === "" ? null : type === "number" ? Number(text) : text;
    if (await correct({ type: "set_fact", field, value: next })) {
      setDraft(null);
    }
  }

  const shared = {
    value,
    onChange: (event: { target: { value: string } }) => setDraft(event.target.value),
    className: inputClass,
  };
  return (
    <form onSubmit={save}>
      <Field label={label}>
        {type === "long" ? (
          <textarea {...shared} rows={4} />
        ) : (
          <input {...shared} type={type ?? "text"} min={type === "number" ? 1 : undefined} />
        )}
      </Field>
      <div className="mt-1 flex min-h-6 flex-wrap items-center gap-2">
        {fact && !dirty ? <p className="flex-1 text-xs text-muted">{sourceLabel(fact.source)}</p> : null}
        {dirty ? (
          <>
            <Button type="submit" size="small">
              Save
            </Button>
            <Button variant="quiet" size="small" onClick={() => setDraft(null)}>
              Cancel
            </Button>
          </>
        ) : fact?.confidence === "uncertain" ? (
          <Button size="small" onClick={() => void correct({ type: "confirm_fact", field })}>
            This is correct
          </Button>
        ) : null}
      </div>
    </form>
  );
}

type NumberField = "level" | "bedrooms" | "bathrooms" | "interiorSqm" | "exteriorSqm" | "price";

function areaText(sqm: number | undefined, model: PropertyModel): string {
  if (sqm === undefined) {
    return "";
  }
  return String(model.areaUnit === "sqft" ? Math.round(sqm * SQFT_PER_SQM) : Math.round(sqm * 10) / 10);
}

function toNumber(text: string, field: NumberField, model: PropertyModel): number | null {
  if (text.trim() === "") {
    return null;
  }
  const value = Number(text);
  return (field === "interiorSqm" || field === "exteriorSqm") && model.areaUnit === "sqft"
    ? value / SQFT_PER_SQM
    : value;
}

const levelsText = (levels: number[]) => (levelsLabel(levels) ?? "").replace(/^Floors? |^Ground floor$/, "").replace("ground", "0");

function residenceDraft(residence: ModelResidence, model: PropertyModel) {
  const text = (value: number | undefined) => (value === undefined ? "" : String(value));
  return {
    name: residence.name,
    typeLabel: residence.typeLabel ?? "",
    building: residence.building ?? "",
    level: residence.levels ? levelsText(residence.levels) : text(residence.level),
    bedrooms: text(residence.bedrooms),
    bathrooms: text(residence.bathrooms),
    interiorSqm: areaText(residence.interiorSqm, model),
    exteriorSqm: areaText(residence.exteriorSqm, model),
    price: text(residence.price),
    currency: residence.currency ?? "",
    availability: residence.availability ?? "",
    priceOnRequest: residence.priceOnRequest ?? false,
  };
}

export function ResidenceForm({
  model,
  residence,
  correct,
}: {
  model: PropertyModel;
  residence: ModelResidence;
  correct: Correct;
}) {
  const original = residenceDraft(residence, model);
  const [draft, setDraft] = useState<Partial<typeof original>>({});
  const values = { ...original, ...draft };
  const changed = (Object.keys(original) as Array<keyof typeof original>).filter(
    (key) => values[key] !== original[key],
  );
  const unit = model.areaUnit === "sqft" ? "sq ft" : "m²";

  async function save(event: FormEvent) {
    event.preventDefault();
    const patch: Record<string, unknown> = {};
    for (const key of changed) {
      if (key === "priceOnRequest") {
        patch[key] = values[key] || null;
      } else if (key === "name" || key === "typeLabel" || key === "building" || key === "currency" || key === "availability") {
        patch[key] = values[key].trim() || null;
      } else if (key === "level") {
        const levels = levelsIn(values.level);
        patch.level = levels[0] ?? null;
        if (levels.length > 1) patch.levels = levels;
      } else {
        patch[key] = toNumber(values[key], key, model);
      }
    }
    if (patch.name === null) {
      delete patch.name;
    }
    const saved = await correct({
      type: "update_residences",
      updates: [{ ids: [residence.id], patch: patch as ResidencePatch }],
    });
    if (saved) {
      setDraft({});
    }
  }

  const input = (key: Exclude<keyof typeof original, "priceOnRequest">, label: string, numeric = false) => (
    <Field label={label}>
      <input
        value={values[key]}
        type={numeric ? "number" : "text"}
        step={numeric ? "any" : undefined}
        onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
        className={inputClass}
      />
    </Field>
  );

  return (
    <form onSubmit={save} className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        {input("name", "Name")}
        {input("typeLabel", "Type")}
        {input("building", "Building")}
        {input("level", "Floor, or floors such as 2–12")}
        <Field label="Availability">
          <select
            value={values.availability}
            onChange={(event) => setDraft({ ...draft, availability: event.target.value as Availability | "" })}
            className={inputClass}
          >
            <option value="">Not stated</option>
            {AVAILABILITY.map((status) => (
              <option key={status} value={status}>
                {formatAvailability(status)}
              </option>
            ))}
          </select>
        </Field>
        {input("bedrooms", "Bedrooms", true)}
        {input("bathrooms", "Bathrooms", true)}
        {input("interiorSqm", `Interior (${unit})`, true)}
        {input("exteriorSqm", `Outdoor (${unit})`, true)}
        {input("price", "Price", true)}
        <Field label="Currency">
          <CurrencySelect
            label="Currency"
            value={values.currency}
            onChange={(currency) => setDraft({ ...draft, currency })}
          />
        </Field>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={values.priceOnRequest}
          onChange={(event) => setDraft({ ...draft, priceOnRequest: event.target.checked })}
        />
        Show “Price on request” when there is no price
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="small" disabled={changed.length === 0 && residence.confidence === "confirmed"}>
          {changed.length === 0 && residence.confidence !== "confirmed" ? "This is correct" : "Save"}
        </Button>
        <Button
          variant="quiet"
          size="small"
          onClick={() => void correct({ type: "remove_residence", id: residence.id })}
        >
          Remove residence
        </Button>
        <p className="w-full text-xs text-muted">{sourceLabel(residence.source)}</p>
      </div>
    </form>
  );
}

export type MissingField = "availability" | "price" | "currency" | "bedrooms" | "bathrooms" | "interiorSqm";

/** One value per residence, saved together. */
export function MissingValues({
  model,
  ids,
  field,
  correct,
}: {
  model: PropertyModel;
  ids: string[];
  field: MissingField;
  correct: Correct;
}) {
  const residences = model.residences.filter((residence) => ids.includes(residence.id));
  const [values, setValues] = useState<Record<string, string>>({});
  const [currency, setCurrency] = useState(
    () => model.residences.find((residence) => residence.currency)?.currency ?? "",
  );
  const filled = residences.filter((residence) => values[residence.id]?.trim());
  const choice = field === "availability" || field === "currency";
  const ready = filled.length > 0 && (field !== "price" || currency !== "");

  async function save(event: FormEvent) {
    event.preventDefault();
    const updates = filled.map((residence) => {
      const text = values[residence.id]!;
      const patch: ResidencePatch = choice
        ? { [field]: text }
        : { [field]: toNumber(text, field as NumberField, model) };
      return {
        ids: [residence.id],
        patch: field === "price" ? { ...patch, currency } : patch,
      };
    });
    if (await correct({ type: "update_residences", updates })) {
      setValues({});
    }
  }

  const options =
    field === "availability"
      ? AVAILABILITY.map((status) => [status, formatAvailability(status)] as const)
      : CURRENCIES.map((code) => [code, code] as const);
  const select = (label: string, value: string, onChange: (value: string) => void) => (
    <select
      aria-label={label}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className={inputClass}
    >
      <option value="">Choose</option>
      {options.map(([key, text]) => (
        <option key={key} value={key}>
          {text}
        </option>
      ))}
    </select>
  );

  return (
    <form onSubmit={save} className="space-y-3">
      {choice && residences.length > 1 ? (
        <div className="grid grid-cols-2 items-center gap-3 border-b border-line pb-3">
          <span className="text-sm font-medium">Set all to</span>
          {select("Set all to", "", (value) =>
            setValues(Object.fromEntries(residences.map((residence) => [residence.id, value]))),
          )}
        </div>
      ) : null}
      {field === "price" ? (
        <div className="grid grid-cols-2 items-center gap-3 border-b border-line pb-3">
          <span className="text-sm font-medium">Currency</span>
          <CurrencySelect label="Currency" value={currency} onChange={setCurrency} />
        </div>
      ) : null}
      <ul className="max-h-72 space-y-2 overflow-y-auto">
        {residences.map((residence) => (
          <li key={residence.id} className="grid grid-cols-2 items-center gap-3">
            <span className="text-sm">{residence.name}</span>
            {choice ? (
              select(residence.name, values[residence.id] ?? "", (value) =>
                setValues({ ...values, [residence.id]: value }),
              )
            ) : (
              <input
                aria-label={residence.name}
                type="number"
                min={0}
                step="any"
                placeholder={
                  field === "interiorSqm" ? (model.areaUnit === "sqft" ? "sq ft" : "m²") : undefined
                }
                value={values[residence.id] ?? ""}
                onChange={(event) => setValues({ ...values, [residence.id]: event.target.value })}
                className={inputClass}
              />
            )}
          </li>
        ))}
      </ul>
      <Button type="submit" size="small" disabled={!ready}>
        Save
      </Button>
    </form>
  );
}

function ResidencePicker({
  model,
  value,
  onChange,
}: {
  model: PropertyModel;
  value: string[];
  onChange: (ids: string[]) => void;
}) {
  if (model.residences.length === 0) {
    return null;
  }
  return (
    <fieldset>
      <legend className="mb-1 text-[13px] text-muted">Residences</legend>
      <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
        {model.residences.map((residence) => {
          const selected = value.includes(residence.id);
          return (
            <button
              key={residence.id}
              type="button"
              aria-pressed={selected}
              onClick={() =>
                onChange(selected ? value.filter((id) => id !== residence.id) : [...value, residence.id])
              }
              className={`rounded-sm border px-2.5 py-1 text-[13px] ${
                selected ? "border-accent bg-accent text-paper-strong" : "border-ink/20 bg-paper-strong"
              }`}
            >
              {residence.name}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

function Thumbnail({ assetId, contain }: { assetId: string; contain?: boolean }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`/api/assets/${assetId}?size=thumbnail`}
      alt=""
      className={`h-44 w-full rounded-sm bg-stone/50 ${contain ? "object-contain" : "object-cover"}`}
    />
  );
}

export function ImageEditor({
  model,
  image,
  correct,
}: {
  model: PropertyModel;
  image: ModelImage;
  correct: Correct;
}) {
  const [category, setCategory] = useState<ImageCategory | "">(image.category === "unknown" ? "" : image.category);
  const [roomKind, setRoomKind] = useState<RoomKind | "">(image.roomKind ?? "");
  const [label, setLabel] = useState(image.label ?? "");
  const [residenceIds, setResidenceIds] = useState(image.residenceIds);
  const tied = category === "interior" || category === "floor_plan";

  async function save(event: FormEvent) {
    event.preventDefault();
    if (category) {
      await correct({
        type: "set_image",
        assetId: image.assetId,
        category,
        roomKind: category === "interior" && roomKind ? roomKind : undefined,
        label: label.trim() || undefined,
        residenceIds: tied ? residenceIds : [],
      });
    }
  }

  return (
    <form onSubmit={save} className="space-y-3">
      <Thumbnail assetId={image.assetId} />
      <div className="grid grid-cols-2 gap-3">
        <Field label="Shows">
          <select
            value={category}
            required
            onChange={(event) => setCategory(event.target.value as ImageCategory)}
            className={inputClass}
          >
            <option value="">Choose</option>
            {CATEGORY_LABELS.map(([key, text]) => (
              <option key={key} value={key}>
                {text}
              </option>
            ))}
          </select>
        </Field>
        {category === "interior" ? (
          <Field label="Room">
            <select
              value={roomKind}
              onChange={(event) => setRoomKind(event.target.value as RoomKind | "")}
              className={inputClass}
            >
              <option value="">Choose</option>
              {ROOM_LABELS.map(([key, text]) => (
                <option key={key} value={key}>
                  {text}
                </option>
              ))}
            </select>
          </Field>
        ) : (
          <Field label={category === "amenity" ? "Amenity name" : "Caption"}>
            <input
              value={label}
              required={category === "amenity"}
              onChange={(event) => setLabel(event.target.value)}
              className={inputClass}
            />
          </Field>
        )}
      </div>
      {tied ? <ResidencePicker model={model} value={residenceIds} onChange={setResidenceIds} /> : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="small" disabled={!category}>
          Save
        </Button>
        {image.hidden ? null : model.coverAssetId === image.assetId ? (
          <span className="px-3 text-[13px] text-muted">Opening image</span>
        ) : (
          <Button
            variant="secondary"
            size="small"
            onClick={() => void correct({ type: "set_cover", assetId: image.assetId })}
          >
            Use as opening image
          </Button>
        )}
        {image.category === "unknown" || image.category === "logo" || image.hidden ? null : (
          <MarksButton assetId={image.assetId}>Mark this picture</MarksButton>
        )}
        <Button
          variant="quiet"
          size="small"
          onClick={() => void correct({ type: "hide_image", assetId: image.assetId, hidden: !image.hidden })}
        >
          {image.hidden ? "Show in showroom" : "Leave out"}
        </Button>
        <p className="w-full text-xs text-muted">{sourceLabel(image.source)}</p>
      </div>
    </form>
  );
}

export function PlanEditor({
  model,
  plan,
  correct,
}: {
  model: PropertyModel;
  plan: ModelPlan;
  correct: Correct;
}) {
  const [residenceIds, setResidenceIds] = useState(plan.residenceIds);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void correct({ type: "set_plan", assetId: plan.assetId, residenceIds });
      }}
      className="space-y-3"
    >
      <Thumbnail assetId={plan.assetId} contain />
      {plan.rooms.length > 0 ? (
        <p className="text-sm text-muted">Rooms found: {plan.rooms.map((room) => room.name).join(", ")}.</p>
      ) : null}
      <ResidencePicker model={model} value={residenceIds} onChange={setResidenceIds} />
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="small">
          Save
        </Button>
        <MarksButton assetId={plan.assetId}>Mark rooms</MarksButton>
        <p className="w-full text-xs text-muted">{sourceLabel(plan.source)}</p>
      </div>
    </form>
  );
}
