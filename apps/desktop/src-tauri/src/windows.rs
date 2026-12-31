use anyhow::{Context, Result};
use std::{
    ffi::OsStr,
    io::{self, Write},
    mem::{size_of_val, zeroed},
    os::windows::{
        ffi::OsStrExt,
        io::{AsRawHandle, FromRawHandle, OwnedHandle},
        process::CommandExt,
    },
    process::{Child, Command, Stdio},
    ptr::{null, null_mut},
};
use windows_sys::Win32::{
    System::{
        JobObjects::{
            AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation,
            SetInformationJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
            JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
        },
        Threading::CREATE_NO_WINDOW,
    },
    UI::{Shell::ShellExecuteW, WindowsAndMessaging::SW_SHOWNORMAL},
};

// Only called for a checked http(s) URL or the application's own log path.
// Never pass URL text to cmd.exe or to the Node job.
pub fn open(target: &OsStr) {
    let target: Vec<_> = target.encode_wide().chain(Some(0)).collect();
    unsafe {
        ShellExecuteW(
            null_mut(),
            null(),
            target.as_ptr(),
            null(),
            null(),
            SW_SHOWNORMAL,
        );
    }
}

fn create_job() -> io::Result<OwnedHandle> {
    // An unnamed, non-inheritable job. Only this app holds its handle, so even
    // a forced exit closes it and ends every descendant, including detached tools.
    let handle = unsafe { CreateJobObjectW(null(), null()) };
    if handle.is_null() {
        return Err(io::Error::last_os_error());
    }
    let job = unsafe { OwnedHandle::from_raw_handle(handle) };
    let mut limits: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = unsafe { zeroed() };
    limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
    if unsafe {
        SetInformationJobObject(
            job.as_raw_handle(),
            JobObjectExtendedLimitInformation,
            std::ptr::addr_of_mut!(limits).cast(),
            size_of_val(&limits) as u32,
        )
    } == 0
    {
        return Err(io::Error::last_os_error());
    }
    Ok(job)
}

pub struct Launcher {
    pub child: Child,
    job: OwnedHandle,
}

impl Launcher {
    pub fn spawn(command: &mut Command) -> Result<Self> {
        let job = create_job().context("无法创建服务进程组")?;
        let mut child = command
            .creation_flags(CREATE_NO_WINDOW)
            .stdin(Stdio::piped())
            .spawn()?;
        // bootstrap.cjs blocks synchronously before the CLI can spawn the service.
        // If the app dies before assignment, the pipe closes without a byte.
        let assigned =
            unsafe { AssignProcessToJobObject(job.as_raw_handle(), child.as_raw_handle()) };
        let result = if assigned == 0 {
            Err(io::Error::last_os_error())
        } else {
            child.stdin.take().unwrap().write_all(&[1])
        };
        if let Err(error) = result {
            let _ = child.kill();
            let _ = child.wait();
            return Err(error).context("无法将服务加入进程组");
        }
        Ok(Self { child, job })
    }

    pub fn stop(mut self) {
        // Close even if the launcher has already died: its children may not have.
        drop(self.job);
        let _ = self.child.wait();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{
        env,
        io::{BufRead, BufReader, Read},
        thread,
        time::Duration,
    };

    #[test]
    fn stop_ends_the_entire_job() {
        // Re-enter this test as the launcher and its child. The child's stdout
        // keeps the pipe open if only the direct process was terminated.
        const ROLE: &str = "PI_WEB_DESKTOP_TEST_ROLE";
        let mut command = Command::new(env::current_exe().unwrap());
        command.args([
            "--exact",
            "windows::tests::stop_ends_the_entire_job",
            "--nocapture",
        ]);
        match env::var(ROLE).as_deref() {
            Ok("launcher") => {
                let mut byte = [0];
                io::stdin().read_exact(&mut byte).unwrap();
                assert_eq!(byte, [1]);
                command.env(ROLE, "worker").status().unwrap();
            }
            Ok("worker") => {
                println!("\nworker ready");
                thread::sleep(Duration::from_secs(10));
                println!("worker survived");
            }
            _ => {
                let mut launcher =
                    Launcher::spawn(command.env(ROLE, "launcher").stdout(Stdio::piped())).unwrap();
                let mut lines = BufReader::new(launcher.child.stdout.take().unwrap()).lines();
                assert!(lines.any(|line| line.unwrap() == "worker ready"));
                launcher.stop();
                assert!(!lines.any(|line| line.unwrap() == "worker survived"));
            }
        }
    }
}
