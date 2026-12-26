import { createFileRoute, Link } from "@tanstack/react-router";
import { button } from "../components/ui.tsx";
import { getMe } from "../server/account.functions.ts";

export const Route = createFileRoute("/")({
  loader: () => getMe(),
  component: Home,
});

function Home() {
  const me = Route.useLoaderData();
  return (
    <div className="space-y-6 py-12 text-center">
      <h1 className="text-3xl font-semibold">Let’s go play tennis</h1>
      {!me && (
        <Link to="/login" className={button}>
          Get started
        </Link>
      )}
    </div>
  );
}
