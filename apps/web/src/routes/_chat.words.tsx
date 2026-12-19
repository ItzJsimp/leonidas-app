import { createFileRoute } from "@tanstack/react-router";

import { WordsPage } from "../wordHelp/WordsPage";

export const Route = createFileRoute("/_chat/words")({
  component: WordsPage,
});
