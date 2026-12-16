import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { defineConfig } from "vitest/config";

const BACKEND_URL = "http://localhost:8787";
const BRAND_COLOR = "#FAF6EF";

export default defineConfig({
	plugins: [
		react(),
		VitePWA({
			strategies: "injectManifest",
			srcDir: "src",
			filename: "sw.ts",
			injectRegister: false,
			manifest: {
				name: "Aurora",
				short_name: "Aurora",
				description: "Aurora baby tracker",
				lang: "it",
				start_url: "/",
				scope: "/",
				display: "standalone",
				theme_color: BRAND_COLOR,
				background_color: BRAND_COLOR,
				icons: [
					{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
					{ src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
					{
						src: "/icons/maskable-512.png",
						sizes: "512x512",
						type: "image/png",
						purpose: "maskable",
					},
				],
			},
			injectManifest: {
				rollupFormat: "iife",
				globPatterns: [
					"**/*.{js,css,html,svg,png,webmanifest}",
					"**/*-latin-wght-normal-*.woff2",
				],
				globIgnores: ["**/*latin-ext*", "icons/badge-96.png"],
			},
		}),
	],
	server: {
		proxy: { "/api": BACKEND_URL },
	},
	test: {
		environment: "jsdom",
		include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
	},
});
