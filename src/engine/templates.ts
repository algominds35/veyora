import type { Branding, TemplateId } from "./schema";

export type ShowroomTemplate = {
  id: TemplateId;
  label: string;
  description: string;
  palette: Pick<Branding, "accent" | "ink" | "paper">;
  /** CSS variable of the display typeface, declared in the root layout. */
  displayFont: string;
};

export const TEMPLATES: Record<TemplateId, ShowroomTemplate> = {
  signature: {
    id: "signature",
    label: "Signature",
    description: "Ivory and deep green with a classic serif.",
    palette: { accent: "#2f4a3c", ink: "#1a1d1a", paper: "#f4f0e6" },
    displayFont: "--font-cormorant",
  },
  modern: {
    id: "modern",
    label: "Modern",
    description: "Cool white and graphite with a clean sans serif.",
    palette: { accent: "#3f4a54", ink: "#15181b", paper: "#f3f4f3" },
    displayFont: "--font-figtree",
  },
  riviera: {
    id: "riviera",
    label: "Riviera",
    description: "Warm stone and terracotta for coastal and resort homes.",
    palette: { accent: "#8c4a32", ink: "#1d1914", paper: "#f3eee4" },
    displayFont: "--font-fraunces",
  },
  metropolitan: {
    id: "metropolitan",
    label: "Metropolitan",
    description: "Bronze on charcoal for city buildings.",
    palette: { accent: "#6e5a3c", ink: "#16171a", paper: "#efece6" },
    displayFont: "--font-instrument",
  },
};
