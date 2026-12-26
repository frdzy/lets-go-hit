import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  return (
    <div className="space-y-6 py-12 text-center">
      <h1 className="text-3xl font-semibold">Let’s go play tennis</h1>
    </div>
  );
}
