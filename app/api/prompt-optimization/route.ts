import { isRewriteRequest, maxDraftLength } from "@/features/prompt-optimization/contract";
import { failure, optimize } from "@/features/prompt-optimization/server";
import { readBodyWithinLimit, RequestBodyTooLargeError } from "@/lib/bounded-form-data";
import { hasJsonContentType, isApiRequestAllowed } from "@/lib/request-security";

export async function POST(request: Request) {
  if (!isApiRequestAllowed(request)) return failure(403);
  if (!hasJsonContentType(request)) return failure(415);
  let input: unknown;
  try {
    input = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(await readBodyWithinLimit(request, 64 * 1024)));
  } catch (error) {
    return error instanceof RequestBodyTooLargeError ? failure(413, "tooLong") : failure(400);
  }
  if (!isRewriteRequest(input)) return failure(400);
  if (Array.from(input.draft).length > maxDraftLength) return failure(413, "tooLong");
  return optimize(input, request.signal);
}
