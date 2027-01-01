import { hasJsonContentType } from "../security/request-security.ts";

type Segment<S extends string> =
  S extends `[[...${infer Key}]]` ? { [K in Key]?: string[] } :
  S extends `[...${infer Key}]` ? { [K in Key]: string[] } :
  S extends `[${infer Key}]` ? { [K in Key]: string } : object;
type Params<Path extends string> = Path extends `${infer Head}/${infer Tail}`
  ? Segment<Head> & Params<Tail>
  : Segment<Path>;
type Method = "GET" | "HEAD" | "POST" | "PUT" | "PATCH" | "DELETE" | "OPTIONS";
type Handler<P> = (request: Request, context: { params: Promise<P> }) => Response | Promise<Response>;

export interface Route {
  path: string;
  readonly methods: readonly string[];
  match(request: Request, segments: string[]): Response | Promise<Response> | undefined;
}

export function route<Path extends string>(
  path: Path,
  methods: Partial<Record<Method, Handler<Params<Path>>>>,
  json: readonly Method[] = [],
): Route {
  const parts = path.split("/").slice(1);
  const handlers = new Map(Object.entries(methods));
  if (methods.GET && !methods.HEAD) handlers.set("HEAD", methods.GET);
  const allow = Array.from(new Set([...handlers.keys(), "OPTIONS"])).sort().join(", ");
  return {
    path,
    methods: Object.keys(methods).sort(),
    match(request, segments) {
      const params: Record<string, string | string[]> = {};
      let index = 0;
      for (const part of parts) {
        const optional = part.startsWith("[[...");
        if (optional || part.startsWith("[...")) {
          if (index === segments.length && !optional) return;
          const name = optional ? part.slice(5, -2) : part.slice(4, -1);
          if (index < segments.length) params[name] = segments.slice(index);
          index = segments.length;
        } else {
          if (index === segments.length) return;
          if (part.startsWith("[")) params[part.slice(1, -1)] = segments[index];
          else if (part !== segments[index]) return;
          index++;
        }
      }
      if (index !== segments.length) return;
      const handler = handlers.get(request.method);
      if (!handler) {
        if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { allow } });
        return Response.json({ error: "Method not allowed" }, { status: 405, headers: { allow } });
      }
      if (json.some(method => method === request.method) && !hasJsonContentType(request)) {
        return Response.json({ error: "Content-Type must be application/json" }, { status: 415 });
      }
      return handler(request, { params: Promise.resolve(params as Params<Path>) });
    },
  };
}
