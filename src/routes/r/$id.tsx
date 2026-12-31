import { createFileRoute } from "@tanstack/react-router";
import { RecipeScreen } from "@/components/recipe-screen";
import { getList } from "@/lib/lists.functions";

export const Route = createFileRoute("/r/$id")({
  loader: ({ params }) => getList({ data: { id: params.id } }),
  component: RecipePage,
});

function RecipePage() {
  const { id } = Route.useParams();
  const initial = Route.useLoaderData();
  return <RecipeScreen key={id} id={id} initial={initial} />;
}
