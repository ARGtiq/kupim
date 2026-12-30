import { createFileRoute } from "@tanstack/react-router";
import { TaskScreen } from "@/components/task-screen";
import { getList } from "@/lib/lists.functions";

export const Route = createFileRoute("/t/$id")({
  loader: ({ params }) => getList({ data: { id: params.id } }),
  component: TaskPage,
});

function TaskPage() {
  const { id } = Route.useParams();
  const initial = Route.useLoaderData();
  return <TaskScreen key={id} id={id} initial={initial} />;
}
