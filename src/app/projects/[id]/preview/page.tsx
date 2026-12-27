import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { AuthorizationError, requireProject } from "@/auth/authorize";
import { ShowroomRenderer } from "@/engine/ShowroomRenderer";
import { parseShowroomConfig } from "@/engine/parse";
import { isImageMime } from "@/storage/validate-upload";

async function PreviewContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let project;
  try {
    ({ project } = await requireProject(id));
  } catch (error) {
    if (error instanceof AuthorizationError && error.status === 401) {
      redirect("/projects");
    }
    notFound();
  }

  if (project.showroomConfig) {
    return <ShowroomRenderer config={parseShowroomConfig(project.showroomConfig)} />;
  }

  const images = project.assets.filter((asset) => isImageMime(asset.mimeType));
  return (
    <main className="min-h-dvh bg-paper text-ink">
      <div className="mx-auto max-w-5xl px-6 py-10">
        <Link href={`/projects/${project.id}`} className="text-sm text-muted">
          Back to project
        </Link>
        <p className="mt-6 text-xs tracking-[0.16em] text-muted uppercase">Draft preview</p>
        <h1 className="mt-2 font-serif text-4xl">{project.name}</h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-muted">
          This draft does not yet have a complete showroom configuration. Uploaded materials
          are stored and remain available after refresh. Automatic assembly arrives in a later
          phase.
        </p>
        {images.length === 0 ? (
          <p className="mt-10 text-sm text-muted">No images have been uploaded yet.</p>
        ) : (
          <div className="mt-8 grid gap-4 md:grid-cols-2">
            {images.map((asset) => (
              <figure key={asset.id} className="border border-[var(--line)] bg-paper-strong">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`/api/assets/${asset.id}`}
                  alt={asset.alt}
                  className="aspect-[16/10] w-full object-cover"
                />
                <figcaption className="px-4 py-3 text-sm text-muted">
                  {asset.originalFilename}
                </figcaption>
              </figure>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}

export default function PreviewProjectPage(props: PageProps<"/projects/[id]/preview">) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center bg-paper text-ink">
          Loading preview
        </div>
      }
    >
      <PreviewContent params={props.params} />
    </Suspense>
  );
}
