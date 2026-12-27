export function slugifyName(name: string): string {
  const slug = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 60);
  return slug || "showroom";
}

export function uniqueSlug(base: string, existing: Iterable<string>): string {
  const taken = new Set(existing);
  if (!taken.has(base) && base !== "aurelis-residences") {
    return base;
  }
  let index = 2;
  while (taken.has(`${base}-${index}`) || `${base}-${index}` === "aurelis-residences") {
    index += 1;
  }
  return `${base}-${index}`;
}
