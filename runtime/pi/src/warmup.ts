// Keep the SDK off the critical path. The first session shares Node's module
// cache and reports any import failure through its normal request handler.
export function warmPiSdk(): void {
  void import("@earendil-works/pi-coding-agent").catch(() => {});
}
