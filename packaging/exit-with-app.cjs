"use strict";

// Stop the server if the desktop window's parent process disappears before
// it can send a shutdown request. Windows retains the dead parent's pid.
const appPid = Number(process.env.PI_WEB_DESKTOP_APP_PID ?? process.env.PI_WEB_APP_PID);
// For this process alone, not for the service or its children.
delete process.env.PI_WEB_DESKTOP_APP_PID;
delete process.env.PI_WEB_APP_PID;

function exists(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
}

/** The app is gone: no longer this process's parent, or no process at all. */
function appGone(pid, ppid = process.ppid, isRunning = exists) {
  return ppid !== pid || !isRunning(pid);
}

module.exports = { appGone };

if (Number.isSafeInteger(appPid) && appPid > 0) {
  const check = () => {
    if (appGone(appPid)) process.kill(process.pid, "SIGTERM");
  };
  check();
  setInterval(check, 1_000).unref();
}
