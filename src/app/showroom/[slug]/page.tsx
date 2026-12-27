import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { listLocalShowrooms, loadShowroomBySlug } from "@/engine/registry";
import { ShowroomRenderer } from "@/engine/ShowroomRenderer";

export function generateStaticParams() {
  return listLocalShowrooms().map((showroom) => ({ slug: showroom.slug }));
}

async function siteOrigin(): Promise<URL> {
  if (process.env.NEXT_PUBLIC_SITE_URL) {
    return new URL(process.env.NEXT_PUBLIC_SITE_URL);
  }
  const requestHeaders = await headers();
  const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host") ?? "localhost";
  const protocol = requestHeaders.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return new URL(`${protocol}://${host}`);
}

export async function generateMetadata(props: PageProps<"/showroom/[slug]">): Promise<Metadata> {
  const config = await loadShowroomBySlug((await props.params).slug);
  if (!config) {
    return { title: "Showroom not found" };
  }
  const entry = config.scenes.find((scene) => scene.id === config.entrySceneId);
  const cover = config.assets.find((asset) => asset.id === entry?.mediaAssetId);
  const title = [config.branding.displayName, config.specs.locationLabel].filter(Boolean).join(", ");
  return {
    metadataBase: await siteOrigin(),
    title,
    description: config.description,
    alternates: { canonical: `/showroom/${config.slug}` },
    openGraph: {
      type: "website",
      title,
      description: config.description,
      url: `/showroom/${config.slug}`,
      images: cover ? [{ url: cover.src, width: cover.width, height: cover.height, alt: cover.alt }] : [],
    },
    twitter: { card: "summary_large_image" },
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

/** Link previews need the request's host, so the metadata cannot be prerendered. */
async function RequestTimeMetadata() {
  await connection();
  return null;
}

export default function ShowroomPage(props: PageProps<"/showroom/[slug]">) {
  return (
    <>
      <Suspense>
        <RequestTimeMetadata />
      </Suspense>
      <Suspense fallback={<div className="min-h-dvh bg-ink" />}>
        <ShowroomPageContent params={props.params} />
      </Suspense>
    </>
  );
}
