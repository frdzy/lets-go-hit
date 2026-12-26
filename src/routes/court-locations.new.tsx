import { createFileRoute } from "@tanstack/react-router";
import { CourtForm } from "../components/court-form.tsx";
import { Heading } from "../components/ui.tsx";
import { getCourts } from "../server/courts.functions.ts";

export const Route = createFileRoute("/court-locations/new")({
  // Sends a visitor to the sign-in page.
  loader: () => getCourts().then(() => null),
  component: () => (
    <>
      <Heading title="New court" />
      <CourtForm />
    </>
  ),
});
