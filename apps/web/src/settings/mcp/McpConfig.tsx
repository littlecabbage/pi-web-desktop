import { McpConfigView } from "./McpConfigView";
import { type McpConfigProps, useMcpConfig } from "./useMcpConfig";

export function McpConfig(props: McpConfigProps) {
  const view = useMcpConfig(props);
  return <McpConfigView {...view} />;
}
