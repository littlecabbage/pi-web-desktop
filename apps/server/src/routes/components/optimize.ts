import { hasJsonContentType, isApiRequestAllowed } from "../../security/request-security.ts";
import { readBodyWithinLimit, RequestBodyTooLargeError } from "../../http/bounded-form-data.ts";
import { componentEndpoint } from "../../component-host/endpoint.ts";
import { prepareText } from "../../component-host/text.ts";

export async function POST(request: Request) {
  return componentEndpoint("rewrite-draft", request, () => ({
    prepareText,
    async readJson(maxBytes) {
      if (!isApiRequestAllowed(request)) return { status: 403 };
      if (!hasJsonContentType(request)) return { status: 415 };
      try {
        const bytes = await readBodyWithinLimit(request, maxBytes);
        const value: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
        return { status: 200, value };
      } catch (error) {
        return { status: error instanceof RequestBodyTooLargeError ? 413 : 400 };
      }
    },
  }));
}
