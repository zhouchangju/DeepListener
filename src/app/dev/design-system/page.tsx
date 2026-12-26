import { notFound } from "next/navigation";

export default async function DesignSystemPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  const { default: Gallery } = await import("./Gallery");
  return <Gallery />;
}
