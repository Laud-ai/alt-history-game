import { createServer } from "vite";

const server = await createServer({
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "error",
});
try {
  const mod = await server.ssrLoadModule("/scripts/parse-hoi4.ts");
  await mod.run(process.argv.slice(2));
} finally {
  await server.close();
}
