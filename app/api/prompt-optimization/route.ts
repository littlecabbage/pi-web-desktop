import { componentEndpoint } from "@/lib/component-host/endpoint";
import { prepareText } from "@/lib/component-host/text";

export async function POST(request: Request) {
  return componentEndpoint("rewrite-draft", request, () => ({ prepareText }));
}
