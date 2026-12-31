// Permite adicionar o app à tela de início do celular e abrir em tela cheia.
import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Finanças",
    short_name: "Finanças",
    start_url: "/",
    display: "standalone",
    background_color: "#f8f9fb",
    theme_color: "#ffffff",
    icons: [{ src: "/icone-512.png", sizes: "512x512", type: "image/png" }],
  };
}
