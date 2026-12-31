import { createFileRoute } from "@tanstack/react-router";
import { SecureScreen } from "../components/ilcheck-secure-screen";

export const Route = createFileRoute("/secure")({
  head: () => ({ meta: [
    { title: "Купим — защищённый список" },
    { name: "robots", content: "noindex,nofollow" },
    { name: "referrer", content: "no-referrer" },
  ] }),
  component: SecureScreen,
});
