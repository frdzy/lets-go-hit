import { createFileRoute, Link } from "@tanstack/react-router";
import { DeleteButton } from "../components/delete-button.tsx";
import { button, Details, Heading, nameOr } from "../components/ui.tsx";
import { deleteCourt, getCourt } from "../server/courts.functions.ts";

export const Route = createFileRoute("/court-locations/$id/")({
  loader: ({ params }) => getCourt({ data: params.id }),
  component: Court,
});

function Court() {
  const court = Route.useLoaderData();
  return (
    <>
      <Heading title={court.name} />
      <Details
        rows={[
          ["Address", court.address],
          ["Notes", court.notes],
          ["Added by", nameOr(court.addedBy)],
        ]}
      />
      {court.mine && (
        <div className="flex gap-4">
          <Link to="/court-locations/$id/edit" params={{ id: court.id }} className={button}>
            Edit
          </Link>
          {!court.booked && (
            <DeleteButton id={court.id} name={court.name} list="/court-locations" action={deleteCourt} />
          )}
        </div>
      )}
    </>
  );
}
