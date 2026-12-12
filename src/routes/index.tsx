import { createFileRoute } from "@tanstack/react-router";

import { ReliefTracker } from "@/components/relief/ReliefTracker";

export const Route = createFileRoute("/")({
  component: ReliefTracker,
  head: () => ({
    meta: [
      { title: "Relief Operations | Coordination" },
      {
        name: "description",
        content: "Coordinate aid inventory, deliveries, anonymous requests, and field sites for your nonprofit team.",
      },
      { property: "og:title", content: "Relief Operations | Coordination" },
      {
        property: "og:description",
        content: "A secure coordination workspace for nonprofit relief operations.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
});