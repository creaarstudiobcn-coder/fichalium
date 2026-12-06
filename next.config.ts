import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // bcryptjs es JS puro; no se necesitan configuraciones nativas.
  experimental: {
    // Incidencias con hasta 3 fotos (reducidas en el navegador a ≤1,4 MB cada una).
    // Por debajo del límite de 4,5 MB por petición de Vercel.
    serverActions: { bodySizeLimit: "4.4mb" },
  },
};

export default nextConfig;
