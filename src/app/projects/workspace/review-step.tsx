"use client";

import { Check, ChevronDown, X } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { TEMPLATES } from "@/engine/templates";
import type { PropertyModel } from "@/generation/model";
import type { ReviewItem } from "@/generation/review";
import { Button, inputClass } from "@/ui/controls";
import type { Step, WorkspaceState } from "@/workspace/state";
import {
  FACT_FIELDS,
  FactEditor,
  ImageEditor,
  MissingValues,
  PlanEditor,
  ResidenceForm,
  sourceLabel,
  type Correct,
  type MissingField,
} from "./editors";
import { MarksButton, MarksProvider } from "./marks-editor";
import { ShowroomPreview } from "./showroom-preview";
import type { Workspace } from "./use-workspace";

const TABS = [
  ["check", "To check"],
  ["details", "Details"],
  ["residences", "Residences"],
  ["images", "Images"],
  ["style", "Style"],
] as const;
type Tab = (typeof TABS)[number][0];

const MISSING_FIELDS: Record<string, MissingField> = {
  "residences-availability": "availability",
  "residences-price": "price",
  "residences-currency": "currency",
  "residences-bedrooms": "bedrooms",
  "residences-bathrooms": "bathrooms",
  "residences-area": "interiorSqm",
};

function Disclosure({
  title,
  detail,
  marker,
  open,
  onToggle,
  children,
}: {
  title: string;
  detail?: ReactNode;
  marker?: ReactNode;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <li className="border-b border-line">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="flex w-full items-start gap-3 py-3 text-left"
      >
        {marker}
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium">{title}</span>
          {detail ? <span className="mt-0.5 block text-[13px] leading-5 text-muted">{detail}</span> : null}
        </span>
        <ChevronDown
          size={16}
          aria-hidden
          className={`mt-0.5 shrink-0 text-muted transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open ? <div className="pb-5">{children}</div> : null}
    </li>
  );
}

function useDisclosure() {
  const [openId, setOpenId] = useState<string | null>(null);
  return (id: string) => ({
    open: openId === id,
    onToggle: () => setOpenId((current) => (current === id ? null : id)),
  });
}

/** Small pictures that open their editor when chosen. */
function PictureGrid({
  model,
  items,
  correct,
}: {
  model: PropertyModel;
  items: Array<{ assetId: string; label?: string; hidden?: boolean }>;
  correct: Correct;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const image = model.images.find((entry) => entry.assetId === selected);
  const plan = model.plans.find((entry) => entry.assetId === selected);
  return (
    <div className="space-y-4">
      {image ? <ImageEditor key={image.assetId} model={model} image={image} correct={correct} /> : null}
      {plan ? <PlanEditor key={plan.assetId} model={model} plan={plan} correct={correct} /> : null}
      <ul className="grid grid-cols-3 gap-2">
        {items.map((entry) => (
          <li key={entry.assetId}>
            <button
              type="button"
              aria-pressed={selected === entry.assetId}
              aria-label={entry.label ?? "Image without a caption"}
              onClick={() => setSelected(entry.assetId === selected ? null : entry.assetId)}
              className={`block w-full overflow-hidden rounded-sm border-2 ${
                selected === entry.assetId ? "border-accent" : "border-transparent"
              } ${entry.hidden ? "opacity-40" : ""}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`/api/assets/${entry.assetId}?size=thumbnail`}
                alt=""
                loading="lazy"
                className="aspect-[4/3] w-full bg-stone/50 object-cover"
              />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ItemEditor({
  item,
  model,
  correct,
  onOpen,
}: {
  item: ReviewItem;
  model: PropertyModel;
  correct: Correct;
  onOpen: (step: Step) => void;
}) {
  const { target } = item;
  if (target.type === "fact") {
    return <FactEditor model={model} field={target.field} correct={correct} />;
  }
  if (target.type === "image") {
    const image = model.images.find((entry) => entry.assetId === target.assetId);
    return image ? <ImageEditor model={model} image={image} correct={correct} /> : null;
  }
  if (target.type === "plan") {
    const plan = model.plans.find((entry) => entry.assetId === target.assetId);
    return plan ? <PlanEditor model={model} plan={plan} correct={correct} /> : null;
  }
  if (target.type === "images") {
    return <PictureGrid model={model} items={model.images.filter((entry) => target.ids.includes(entry.assetId))} correct={correct} />;
  }
  if (target.type === "plans") {
    return <PictureGrid model={model} items={model.plans.filter((entry) => target.ids.includes(entry.assetId))} correct={correct} />;
  }
  if (target.type === "marks") {
    return <MarksButton assetId={target.assetId} variant="primary">{item.level === "confirm" ? "Check on the picture" : "Mark this picture"}</MarksButton>;
  }
  if (target.type === "residences") {
    const kind = item.id.split(":")[0]!;
    const field = MISSING_FIELDS[kind];
    if (field) {
      return <MissingValues model={model} ids={target.ids} field={field} correct={correct} />;
    }
    if (kind === "residences-plan") {
      return (
        <div className="space-y-6">
          {model.plans.map((plan) => (
            <PlanEditor key={plan.assetId} model={model} plan={plan} correct={correct} />
          ))}
        </div>
      );
    }
    return (
      <div className="space-y-6">
        {target.ids.length > 1 ? (
          <Button
            size="small"
            onClick={() =>
              void correct({ type: "update_residences", updates: [{ ids: target.ids, patch: {} }] })
            }
          >
            All of these are correct
          </Button>
        ) : null}
        {model.residences
          .filter((residence) => target.ids.includes(residence.id))
          .map((residence) => (
            <ResidenceForm key={residence.id} model={model} residence={residence} correct={correct} />
          ))}
      </div>
    );
  }
  return item.id === "images-none" || item.id === "residences-none" ? (
    <Button variant="secondary" size="small" onClick={() => onOpen("upload")}>
      Add files
    </Button>
  ) : null;
}

function Checklist({
  workspace,
  model,
  correct,
  onOpen,
}: {
  workspace: WorkspaceState;
  model: PropertyModel;
  correct: Correct;
  onOpen: (step: Step) => void;
}) {
  const disclosure = useDisclosure();
  const groups = [
    ["Needed before publishing", workspace.review.filter((item) => item.level === "required")],
    ["Please check", workspace.review.filter((item) => item.level === "confirm")],
    ["Optional", workspace.review.filter((item) => item.level === "suggestion")],
  ] as const;

  if (workspace.review.length === 0) {
    return (
      <p className="flex items-center gap-3 py-6 text-sm">
        <Check size={18} className="text-accent" aria-hidden /> Everything has been checked.
      </p>
    );
  }
  return (
    <div className="space-y-6">
      {groups.map(([heading, items]) =>
        items.length > 0 ? (
          <section key={heading}>
            <h2 className="text-[13px] text-muted">
              {heading} ({items.length})
            </h2>
            <ul className="mt-1 border-t border-line">
              {items.map((item) => (
                <Disclosure
                  key={item.id}
                  title={item.title}
                  detail={item.detail}
                  marker={
                    <span
                      aria-hidden
                      className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                        item.level === "required"
                          ? "bg-danger"
                          : item.level === "confirm"
                            ? "bg-attention"
                            : "bg-accent-soft"
                      }`}
                    />
                  }
                  {...disclosure(item.id)}
                >
                  {item.source && item.target.type === "none" ? (
                    <p className="mb-3 text-xs text-muted">{sourceLabel(item.source)}</p>
                  ) : null}
                  <ItemEditor item={item} model={model} correct={correct} onOpen={onOpen} />
                  {item.level === "required" ? null : (
                    <Button
                      variant="quiet"
                      size="small"
                      className="mt-2 -ml-3"
                      onClick={() => void correct({ type: "dismiss", id: item.id })}
                    >
                      Leave as it is
                    </Button>
                  )}
                </Disclosure>
              ))}
            </ul>
          </section>
        ) : null,
      )}
    </div>
  );
}

function AddRow({
  label,
  placeholder,
  onAdd,
}: {
  label: string;
  placeholder: string;
  onAdd: (value: string) => Promise<boolean>;
}) {
  const [value, setValue] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (value.trim() && (await onAdd(value.trim()))) {
      setValue("");
    }
  }
  return (
    <form onSubmit={submit} className="flex gap-2">
      <input
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        className={inputClass}
      />
      <Button type="submit" variant="secondary" size="small" disabled={!value.trim()}>
        Add
      </Button>
    </form>
  );
}

function DetailsTab({ model, correct }: { model: PropertyModel; correct: Correct }) {
  return (
    <div className="space-y-4">
      {FACT_FIELDS.map(({ field }) => (
        <FactEditor key={field} model={model} field={field} correct={correct} />
      ))}
      <section>
        <h2 className="text-[13px] text-muted">Amenities</h2>
        <ul className="my-2 flex flex-wrap gap-1.5">
          {model.amenities.map((amenity) => (
            <li
              key={amenity.id}
              className="flex items-center gap-1 rounded-sm border border-ink/20 bg-paper-strong py-1 pr-1 pl-2.5 text-[13px]"
            >
              {amenity.name}
              <button
                type="button"
                aria-label={`Remove ${amenity.name}`}
                onClick={() => void correct({ type: "remove_amenity", id: amenity.id })}
                className="p-1 text-muted hover:text-danger"
              >
                <X size={13} />
              </button>
            </li>
          ))}
        </ul>
        <AddRow
          label="New amenity"
          placeholder="Residents’ lounge"
          onAdd={(name) => correct({ type: "add_amenity", name })}
        />
      </section>
    </div>
  );
}

function ResidencesTab({ model, correct }: { model: PropertyModel; correct: Correct }) {
  const disclosure = useDisclosure();
  return (
    <div className="space-y-4">
      <ul className="border-t border-line">
        {model.residences.map((residence) => (
          <Disclosure key={residence.id} title={residence.name} detail={residence.typeLabel} {...disclosure(residence.id)}>
            <ResidenceForm model={model} residence={residence} correct={correct} />
          </Disclosure>
        ))}
      </ul>
      <AddRow
        label="New residence number"
        placeholder="Residence number, for example 4B"
        onAdd={(unitNumber) => correct({ type: "add_residence", unitNumber })}
      />
    </div>
  );
}

function ImagesTab({ model, correct }: { model: PropertyModel; correct: Correct }) {
  return (
    <div className="space-y-6">
      <section>
        <h2 className="mb-2 text-[13px] text-muted">Images</h2>
        <PictureGrid model={model} items={model.images} correct={correct} />
      </section>
      {model.plans.length > 0 ? (
        <section>
          <h2 className="mb-2 text-[13px] text-muted">Floor plans</h2>
          <PictureGrid model={model} items={model.plans} correct={correct} />
        </section>
      ) : null}
    </div>
  );
}

function StyleTab({ workspace, correct }: { workspace: WorkspaceState; correct: Correct }) {
  return (
    <ul className="space-y-2">
      {Object.values(TEMPLATES).map((template) => {
        const active = workspace.config?.templateId === template.id;
        return (
          <li key={template.id}>
            <button
              type="button"
              aria-pressed={active}
              onClick={() => void correct({ type: "set_template", templateId: template.id })}
              className={`flex w-full items-center gap-4 rounded-sm border p-3 text-left ${
                active ? "border-accent" : "border-line hover:border-ink/40"
              }`}
            >
              <span className="flex h-14 w-20 shrink-0 overflow-hidden rounded-sm border border-line">
                {[template.palette.paper, template.palette.ink, template.palette.accent].map((color) => (
                  <span key={color} className="flex-1" style={{ background: color }} />
                ))}
              </span>
              <span>
                <span className="block text-xl" style={{ fontFamily: `var(${template.displayFont})` }}>
                  {template.label}
                </span>
                <span className="block text-[13px] leading-5 text-muted">{template.description}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function ReviewStep({
  api,
  workspace,
  onOpen,
  onRegenerate,
}: {
  api: Workspace;
  workspace: WorkspaceState;
  onOpen: (step: Step) => void;
  onRegenerate: () => void;
}) {
  const [tab, setTab] = useState<Tab>("check");
  const [showing, setShowing] = useState<"panel" | "preview">("panel");
  const { model, config, project, review } = workspace;
  if (!config || !model) {
    return null;
  }
  const { correct } = api;
  const toCheck = review.filter((item) => item.level !== "suggestion").length;

  return (
    <main className="flex min-h-0 flex-1 flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_420px]">
      <div role="group" aria-label="View" className="grid grid-cols-2 border-b border-line text-sm lg:hidden">
        {(["panel", "preview"] as const).map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={showing === key}
            onClick={() => setShowing(key)}
            className={`py-3 ${showing === key ? "border-b-2 border-accent font-medium" : "text-muted"}`}
          >
            {key === "panel" ? "Checklist" : "Showroom"}
          </button>
        ))}
      </div>

      <section
        aria-label="Showroom"
        className={`${showing === "preview" ? "" : "hidden"} h-[calc(100dvh-11rem)] lg:block lg:h-auto lg:min-h-0 lg:border-r lg:border-line`}
      >
        <ShowroomPreview projectId={project.id} config={config} />
      </section>

      <section
        aria-label="Review"
        className={`${showing === "panel" ? "flex" : "hidden"} min-h-0 flex-1 flex-col bg-paper lg:flex`}
      >
        <div className="px-4 pt-5 md:px-6">
          <h1 className="font-serif text-3xl">Review your showroom</h1>
          <p className="mt-1 text-sm text-muted" aria-live="polite">
            {api.saving
              ? "Saving"
              : toCheck > 0
                ? `${toCheck} ${toCheck === 1 ? "thing" : "things"} to check. Changes save as you go.`
                : "Ready to publish. Changes save as you go."}
          </p>
          {workspace.filesChanged ? (
            <div className="mt-3 flex items-center justify-between gap-3 rounded-sm border border-attention/40 bg-attention/8 px-3 py-2">
              <p className="text-[13px]">Your files changed after this showroom was built.</p>
              <Button size="small" onClick={onRegenerate}>
                Update
              </Button>
            </div>
          ) : null}
          <div role="tablist" aria-label="Review sections" className="mt-4 flex gap-4 overflow-x-auto border-b border-line">
            {TABS.map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                onClick={() => setTab(key)}
                className={`-mb-px border-b-2 pb-2 text-sm whitespace-nowrap ${
                  tab === key ? "border-accent font-medium" : "border-transparent text-muted hover:text-ink"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div role="tabpanel" className="min-h-0 flex-1 overflow-y-auto px-4 py-5 md:px-6">
          <MarksProvider model={model} correct={correct}>
            {tab === "check" ? (
              <Checklist workspace={workspace} model={model} correct={correct} onOpen={onOpen} />
            ) : null}
            {tab === "details" ? <DetailsTab model={model} correct={correct} /> : null}
            {tab === "residences" ? <ResidencesTab model={model} correct={correct} /> : null}
            {tab === "images" ? <ImagesTab model={model} correct={correct} /> : null}
            {tab === "style" ? <StyleTab workspace={workspace} correct={correct} /> : null}
          </MarksProvider>
        </div>
        <div className="sticky bottom-0 border-t border-line bg-paper-strong px-4 py-3 md:px-6">
          <Button className="w-full" onClick={() => onOpen("publish")}>
            Continue to publish
          </Button>
        </div>
      </section>
    </main>
  );
}
