import { useEffect, useRef, useState } from "react";
import type { Machine } from "./machines";
import { watchMachines, type Health } from "./health";

export function useMachineHealth(machines: Machine[], enabled: boolean) {
  const [results, setResults] = useState<Health>({});
  const watcher = useRef<ReturnType<typeof watchMachines> | null>(null);
  // Changing sidebar order or labels does not change the heartbeat targets.
  const targets = enabled ? [location.origin, ...machines.map((item) => item.address).sort()].join("\n") : "";
  useEffect(() => {
    if (!targets) return;
    const addresses = targets.split("\n");
    setResults((previous) => Object.fromEntries(addresses.map((address) => [address, previous[address]])));
    const monitor = watchMachines(addresses, (address, result) => {
      setResults((previous) => ({ ...previous, [address]: result }));
    });
    watcher.current = monitor;
    return () => {
      monitor.stop();
      watcher.current = null;
    };
  }, [targets]);

  function recheck(address: string) {
    setResults((previous) => ({ ...previous, [address]: undefined }));
    watcher.current?.recheck(address);
  }
  return { results, recheck };
}
