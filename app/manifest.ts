import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/", name: "Hotseat Interview Practice", short_name: "Hotseat",
    description: "Practise placement interviews, code and review answers.",
    start_url: "/practice", scope: "/", display: "standalone",
    background_color: "#0b0f1a", theme_color: "#0b0f1a",
    icons: [192, 512].map((size) => ({
      src: "/hotseat-" + size + ".png", sizes: size + "x" + size, type: "image/png",
    })),
    shortcuts: [
      { name: "Placement round", url: "/practice" },
      { name: "Review answers", url: "/practice?mode=review" },
      { name: "SQL practice", url: "/practice?mode=sql" },
    ],
  };
}
