import { Suspense } from "react";
import { notFound } from "next/navigation";
import { ShowroomRenderer } from "@/engine/ShowroomRenderer";
import { listLocalShowrooms, loadShowroomBySlug } from "@/engine/registry";

export function generateStaticParams() {
  return listLocalShowrooms().map((showroom) => ({ slug: showroom.slug }));
}

async function ShowroomPageContent({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const config = await loadShowroomBySlug(slug);

  if (!config) {
    notFound();
  }

  return <ShowroomRenderer config={config} />;
}

export default function ShowroomPage(props: PageProps<"/showroom/[slug]">) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center bg-paper text-ink">
          Loading showroom
        </div>
      }
    >
      <ShowroomPageContent params={props.params} />
    </Suspense>
  );
}
