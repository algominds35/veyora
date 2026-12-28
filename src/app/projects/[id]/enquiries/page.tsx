import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { AuthorizationError, requireProject } from "@/auth/authorize";
import type { EnquiryRecord } from "@/domain/enquiry";
import { getProjectRepository } from "@/persistence";

export const metadata: Metadata = { title: "Enquiries — Veyora", robots: { index: false } };

const day = (value: string) => new Date(value).toLocaleDateString("en-GB", { dateStyle: "long", timeZone: "UTC" });

function Enquiry({ enquiry }: { enquiry: EnquiryRecord }) {
  const { intent, residenceName, name, email, phone, preferredDate, message, createdAt } = enquiry;
  return (
    <li className="grid gap-x-8 gap-y-3 py-6 md:grid-cols-[1fr_2fr]">
      <div>
        <h2 className="font-serif text-2xl">{name}</h2>
        <p className="mt-1 text-sm">
          <a href={`mailto:${email}`} className="underline underline-offset-4">
            {email}
          </a>
        </p>
        {phone ? (
          <p className="mt-1 text-sm">
            <a href={`tel:${phone.replace(/[^\d+]/g, "")}`} className="underline underline-offset-4">
              {phone}
            </a>
          </p>
        ) : null}
      </div>
      <div>
        <p className="text-sm font-medium">
          {intent === "viewing" ? "Viewing request" : "Enquiry"}
          {residenceName ? `, ${residenceName}` : ""}
        </p>
        <p className="mt-1 text-[13px] text-muted">Received {day(createdAt)}</p>
        {preferredDate ? <p className="mt-3 text-sm">Would like to visit on {day(preferredDate)}</p> : null}
        {message ? <p className="mt-3 max-w-prose text-base leading-7 whitespace-pre-line">{message}</p> : null}
      </div>
    </li>
  );
}

async function Enquiries({ params }: PageProps<"/projects/[id]/enquiries">) {
  const { id } = await params;
  let authorized;
  try {
    authorized = await requireProject(id);
  } catch (error) {
    if (error instanceof AuthorizationError && error.status === 401) {
      redirect("/projects");
    }
    notFound();
  }
  const { identity, project } = authorized;
  const enquiries = await getProjectRepository().listEnquiries(identity.organizationId, project.id);
  return (
    <>
      <Link href="/projects" className="inline-flex items-center gap-2 text-sm text-muted hover:text-ink">
        <ArrowLeft size={15} aria-hidden /> Your showrooms
      </Link>
      <h1 className="mt-6 font-serif text-4xl md:text-5xl">Enquiries</h1>
      <p className="mt-2 text-base text-muted">{project.name}</p>
      {enquiries.length === 0 ? (
        <p className="mt-10 border-t border-line pt-6 text-base">
          {project.publicationStatus === "published"
            ? "No one has written yet. Messages sent from the showroom appear here."
            : "Buyers can write to you once the showroom is published."}
        </p>
      ) : (
        <ul className="mt-10 divide-y divide-line border-y border-line">
          {enquiries.map((enquiry) => (
            <Enquiry key={enquiry.id} enquiry={enquiry} />
          ))}
        </ul>
      )}
    </>
  );
}

export default function EnquiriesPage(props: PageProps<"/projects/[id]/enquiries">) {
  return (
    <main className="mx-auto min-h-dvh max-w-4xl bg-paper px-4 py-8 text-ink md:px-8 md:py-12">
      <Suspense fallback={null}>
        <Enquiries {...props} />
      </Suspense>
    </main>
  );
}
