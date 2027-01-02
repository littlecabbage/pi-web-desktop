# Win32_Process retains the original ParentProcessId after that parent exits.
# A new process with the same ID cannot own a child older than itself.
function Get-DesktopProcessTree($snapshot, $rootId) {
  $root = $snapshot | Where-Object { $_.ProcessId -eq $rootId }
  if (!$root.CreationDate) { throw "Missing desktop process or creation time for PID $rootId" }
  $tree = @{}
  $tree[$root.ProcessId] = $root.CreationDate
  do {
    $count = $tree.Count
    foreach ($item in $snapshot) {
      $parentStart = $tree[$item.ParentProcessId]
      if (!$parentStart -or $tree.ContainsKey($item.ProcessId)) { continue }
      if (!$item.CreationDate) { throw "Missing creation time for child PID $($item.ProcessId)" }
      if ($item.CreationDate -ge $parentStart) {
        $tree[$item.ProcessId] = $item.CreationDate
      }
    }
  } while ($tree.Count -gt $count)
  return $tree
}

# Keep tracking the original descendants even when their parents are gone.
function Get-DesktopSurvivors($tree, $snapshot) {
  foreach ($item in $snapshot) {
    if (!$tree.ContainsKey($item.ProcessId)) { continue }
    if (!$item.CreationDate) { throw "Missing creation time for tracked PID $($item.ProcessId)" }
    if ($item.CreationDate -eq $tree[$item.ProcessId]) { $item }
  }
}
