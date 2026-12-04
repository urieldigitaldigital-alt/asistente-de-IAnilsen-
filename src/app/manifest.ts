import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Asistente Nilsen IA",
    short_name: "Nilsen IA",
    description: "Asistente de IA por WhatsApp que responde leads, agenda llamadas y visitas, y hace seguimiento automático",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#0a0d12",
    theme_color: "#0a0d12",
    icons: [
      { src: "/logo.png", sizes: "192x192", type: "image/png" },
      { src: "/logo.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
