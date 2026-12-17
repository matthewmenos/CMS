import type { IncomingMessage, ServerResponse } from "node:http";
import apiHandler from "./api/[...path]";
import { defineConfig } from "vite";
import { loadEnv } from "vite";
import react from "@vitejs/plugin-react";

function localApiPlugin() {
  return {
    name: "local-api-handler",
    configureServer(server: import("vite").ViteDevServer) {
      server.middlewares.use(async (request, response, next) => {
        if (!request.url?.startsWith("/api/")) {
          next();
          return;
        }

        const req = request as IncomingMessage & { body?: unknown };
        const res = response as ServerResponse & {
          status: (code: number) => ServerResponse;
          json: (body: unknown) => ServerResponse;
        };
        res.status = (code) => {
          res.statusCode = code;
          return res;
        };
        res.json = (body) => {
          res.setHeader("Content-Type", "application/json; charset=utf-8");
          res.end(JSON.stringify(body));
          return res;
        };

        if (!req.method || !["GET", "HEAD", "OPTIONS"].includes(req.method)) {
          try {
            const chunks: Buffer[] = [];
            for await (const chunk of req) {
              chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
              if (chunks.reduce((size, item) => size + item.length, 0) > 1_048_576) {
                res.statusCode = 413;
                res.end("Request body too large");
                return;
              }
            }
            const rawBody = Buffer.concat(chunks).toString("utf8");
            req.body = rawBody ? JSON.parse(rawBody) : {};
          } catch {
            res.statusCode = 400;
            res.end("Invalid JSON request body");
            return;
          }
        }

        try {
          await apiHandler(
            req as Parameters<typeof apiHandler>[0],
            res as Parameters<typeof apiHandler>[1],
          );
        } catch (error) {
          next(error);
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  Object.assign(process.env, loadEnv(mode, process.cwd(), ""));
  return {
    plugins: [react(), localApiPlugin()],
  };
});
