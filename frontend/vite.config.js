import process from "node:process";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss()],
  define: {
    "import.meta.env.VITE_VERCEL_ENV": JSON.stringify(
      process.env.VERCEL_ENV || (process.env.VERCEL ? "preview" : process.env.VITE_VERCEL_ENV || mode)
    ),
  },
}));
