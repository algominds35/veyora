import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { listLocalShowrooms, loadShowroomBySlug } from "@/engine/registry";
import { ShowroomRenderer } from "@/engine/ShowroomRenderer";

export function generateStaticParams() {
  return listLocalShowrooms().map((showroom) => ({ slug: showroom.slug }));
}

export async function generateMetadata(props: PageProps<"/showroom/[slug]">): Promise<Metadata> {
  const config = await loadShowroomBySlug((await props.params).slug);
  if (!config) {
    return { title: "Showroom not found" };
  }
  const title = [config.branding.displayName, config.specs.locationLabel].filter(Boolean).join(", ");
  return {
    title,
    description: config.description,
  };
}

async function ShowroomPageContent({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const config = await loadShowroomBySlug(slug);
  if (!config) {
    notFound();
  }
  return <ShowroomRenderer config={config} />;
}

export default function ShowroomPage(props: PageProps<"/showroom/[slug]">) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-ink" />}>
      <ShowroomPageContent params={props.params} />
    </Suspense>
  );
}
