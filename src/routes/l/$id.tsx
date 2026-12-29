import { createFileRoute } from "@tanstack/react-router";
import { ListScreen } from "@/components/list-screen";
import { getList } from "@/lib/lists.functions";

export const Route = createFileRoute("/l/$id")({
  loader: ({ params }) => getList({ data: { id: params.id } }),
  component: ListPage,
});

function ListPage() {
  const { id } = Route.useParams();
  const initial = Route.useLoaderData();
  return <ListScreen key={id} id={id} initial={initial} />;
}
