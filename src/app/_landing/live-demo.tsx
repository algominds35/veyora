import Link from "next/link";
import { getLocalShowroomBySlug } from "@/engine/registry";
import { ShowroomRenderer } from "@/engine/ShowroomRenderer";

export function LiveDemo() {
  const config = getLocalShowroomBySlug("aurelis-residences");
  if (!config) {
    throw new Error("The demonstration showroom is missing.");
  }
  return (
    <section id="demo" aria-label="Live showroom demonstration" className="scroll-mt-4">
      <div className="h-[min(82svh,46rem)] min-h-[34rem]">
        <ShowroomRenderer config={config} embedded />
      </div>
      <div className="mx-auto flex max-w-[84rem] flex-wrap items-baseline justify-between gap-x-8 gap-y-2 px-5 pt-4 text-sm text-muted md:px-10">
        <p>
          This is a working showroom. Select a building, a floor and a home, then step into its rooms. Switch to the
          3D model to turn the whole site around.
        </p>
        <Link href={`/showroom/${config.slug}`} className="text-accent underline underline-offset-4">
          Open it full page
        </Link>
      </div>
    </section>
  );
}
