import { historyImageResponse } from "../../http/history-image-response.ts";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string; entryId: string }> },
) {
  return historyImageResponse(req, await params, "toolResult");
}
