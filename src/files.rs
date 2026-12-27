use base64::{Engine, engine::general_purpose::STANDARD};
use serde_json::{Value as V, json};
use std::{
    fs,
    io::Read,
    os::windows::fs::MetadataExt,
    path::{Path, PathBuf},
    sync::atomic::{AtomicU64, Ordering},
    time::{Instant, SystemTime, UNIX_EPOCH},
};
use windows::{
    Win32::{
        Storage::FileSystem::*,
        System::Com::*,
        UI::{Shell::*, WindowsAndMessaging::SW_SHOWNORMAL},
    },
    core::{HSTRING, PCWSTR},
};

type Res<T> = Result<T, Box<dyn std::error::Error>>;
const REPARSE: u32 = 0x400;
const SYSTEM: u32 = 4;
const HIDDEN: u32 = 2;
fn stamp(t: std::io::Result<SystemTime>) -> u64 {
    t.ok()
        .and_then(|d| d.duration_since(UNIX_EPOCH).ok())
        .map_or(0, |d| d.as_secs())
}
fn wide(p: &Path) -> HSTRING {
    HSTRING::from(p.as_os_str())
}
fn full(p: &str) -> Res<&Path> {
    let p = Path::new(p);
    if p.components()
        .any(|c| matches!(c, std::path::Component::ParentDir))
        || !p.is_absolute()
        || p.to_str().is_none_or(|s| {
            s.contains('\0')
                || s.starts_with(r"\\.")
                || s.starts_with(r"\\?")
                || s.chars().skip(2).any(|c| c == ':')
        })
    {
        return Err("invalidPath".into());
    }
    Ok(p)
}
fn named(dir: &Path, s: &str) -> Res<PathBuf> {
    if s.trim().is_empty()
        || s.ends_with(['.', ' '])
        || s.chars()
            .any(|c| c.is_control() || r#"\/:*?"<>|"#.contains(c))
    {
        return Err("invalidName".into());
    }
    let stem = s.split('.').next().unwrap().trim().to_uppercase();
    if matches!(
        stem.as_str(),
        "CON" | "PRN" | "NUL" | "AUX" | "CONIN$" | "CONOUT$"
    ) || ["COM", "LPT"].iter().any(|prefix| {
        stem.strip_prefix(prefix)
            .is_some_and(|s| s.len() == 1 && s.as_bytes()[0].is_ascii_digit())
    }) {
        return Err("invalidName".into());
    }
    Ok(dir.join(s))
}
fn record(p: &Path, m: &fs::Metadata) -> Option<V> {
    let a = m.file_attributes();
    Some(
        json!({"path":p.to_str()?,"name":p.file_name()?.to_str()?,"dir":m.is_dir(),"size":m.len(),"time":stamp(m.modified()),"access":stamp(m.accessed()),"hidden":a&HIDDEN!=0,"link":a&REPARSE!=0}),
    )
}
fn list(p: &Path, hidden: bool) -> Res<V> {
    let mut skipped = 0;
    let mut rows = vec![];
    for e in fs::read_dir(p)? {
        let Ok(e) = e else {
            skipped += 1;
            continue;
        };
        let Ok(m) = e.metadata() else {
            skipped += 1;
            continue;
        };
        if m.file_attributes() & SYSTEM != 0 || (!hidden && m.file_attributes() & HIDDEN != 0) {
            continue;
        }
        if let Some(item) = record(&e.path(), &m) {
            rows.push(item)
        } else {
            skipped += 1
        }
    }
    Ok(json!({"rows":rows,"skipped":skipped}))
}
fn places() -> [Option<PathBuf>; 6] {
    [
        dirs::desktop_dir(),
        dirs::download_dir(),
        dirs::document_dir(),
        dirs::picture_dir(),
        dirs::audio_dir(),
        dirs::video_dir(),
    ]
}
fn system() -> V {
    let mut drives = vec![];
    unsafe {
        let mask = GetLogicalDrives();
        for n in 0..26 {
            if mask & (1 << n) == 0 {
                continue;
            }
            let path = format!("{}:\\", (b'A' + n) as char);
            let root = HSTRING::from(&path);
            let kind = GetDriveTypeW(&root);
            if !matches!(kind, 2 | 3 | 4 | 5 | 6) {
                continue;
            }
            let (mut free, mut total) = (0, 0);
            if GetDiskFreeSpaceExW(&root, Some(&mut free), Some(&mut total), None).is_ok() {
                drives.push(json!({"path":path,"free":free,"total":total,"kind":kind}))
            }
        }
    }
    json!({"places":places(),"home":dirs::home_dir(),"drives":drives})
}
fn recent() -> V {
    let mut rows = vec![];
    for p in places().into_iter().flatten() {
        if let Ok(files) = fs::read_dir(p) {
            for e in files.flatten() {
                if let Ok(m) = e.metadata() {
                    if m.is_file() && m.file_attributes() & (SYSTEM | HIDDEN | REPARSE) == 0 {
                        if let Some(row) = record(&e.path(), &m) {
                            rows.push(row)
                        }
                    }
                }
            }
        }
    }
    rows.sort_unstable_by_key(|r| std::cmp::Reverse(r["time"].as_u64()));
    rows.truncate(40);
    json!({"rows":rows})
}
fn preview(p: &Path) -> Res<V> {
    let m = fs::symlink_metadata(p)?;
    if !m.is_file() || m.file_attributes() & (REPARSE | 0x1000) != 0 {
        return Ok(V::Null);
    }
    let ext = p
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    let mut buf = vec![];
    match ext.as_str() {
        "png" | "jpg" | "jpeg" | "gif" | "webp" | "bmp" if m.len() <= 8 * 1024 * 1024 => {
            fs::File::open(p)?
                .take(8 * 1024 * 1024)
                .read_to_end(&mut buf)?;
            Ok(json!({"src":format!("data:image/{};base64,{}",ext,STANDARD.encode(buf))}))
        }
        "txt" | "md" | "rs" | "toml" | "csv" | "json" | "js" | "ts" | "py" | "css" | "html"
        | "xml" | "log" | "ini" | "yaml" | "yml" | "cpp" | "c" | "h" | "cs" | "java" | "ps1"
        | "sql" => {
            fs::File::open(p)?.take(32768).read_to_end(&mut buf)?;
            Ok(json!({"text":String::from_utf8_lossy(&buf),"cut":m.len()>32768}))
        }
        _ => Ok(V::Null),
    }
}
pub static SCAN: AtomicU64 = AtomicU64::new(0);
const LIMIT: usize = 20000;
// These are scan exclusions only. They never relax the protections in operate().
fn system_directory(name: &std::ffi::OsStr, os_dir: &std::ffi::OsStr) -> bool {
    name.eq_ignore_ascii_case(os_dir)
        || [
            "Windows",
            "Windows.old",
            "System32",
            "SysWOW64",
            "WinSxS",
            "Drivers",
            "DriverStore",
            "Driver Cache",
            "DriverData",
            "Boot",
            "EFI",
            "Recovery",
            "$WINDOWS.~BT",
            "$WINDOWS.~WS",
        ]
        .iter()
        .any(|d| name.eq_ignore_ascii_case(d))
}

fn system_file(name: &std::ffi::OsStr) -> bool {
    let path = Path::new(name);
    path.extension().is_some_and(|ext| {
        [
            "sys", "inf", "pnf", "cat", "drv", "vxd", "dll", "efi", "mui", "cpl", "ocx", "acm",
            "ax", "tlb",
        ]
        .iter()
        .any(|x| ext.eq_ignore_ascii_case(x))
    }) || [
        "bootmgr",
        "bootmgr.efi",
        "ntldr",
        "ntdetect.com",
        "boot.ini",
        "BCD",
        "ntuser.dat",
        "usrclass.dat",
    ]
    .iter()
    .any(|x| name.eq_ignore_ascii_case(x))
}

fn excluded_root(root: &Path, os_name: &std::ffi::OsStr) -> bool {
    root.ancestors().any(|dir| {
        dir.file_name().is_some_and(|name| {
            system_directory(name, os_name)
                || fs::symlink_metadata(dir).is_ok_and(|m| m.file_attributes() & SYSTEM != 0)
        })
    })
}

fn scan(q: &V, progress: impl Fn(V)) -> Res<V> {
    let root = full(q["path"].as_str().ok_or("invalidPath")?)?;
    let id = q["id"].as_u64().unwrap();
    let mode = q["mode"].as_str().unwrap_or("");
    let threshold = q["limit"].as_u64().unwrap_or(0).clamp(1, 1_000_000);
    let query = q["query"].as_str().unwrap_or("").to_lowercase();
    let cutoff = stamp(Ok(SystemTime::now())).saturating_sub(threshold * 86400);
    let skip_system = q["skipSystem"].as_bool().unwrap_or(true);
    let os_path = std::env::var_os("SystemRoot").map(PathBuf::from);
    let os_name = os_path
        .as_deref()
        .and_then(Path::file_name)
        .unwrap_or_default();
    if skip_system
        && (excluded_root(root, os_name)
            || fs::canonicalize(root).is_ok_and(|p| excluded_root(&p, os_name)))
    {
        return Ok(
            json!({"rows":[],"count":0,"bytes":0,"skipped":1,"matches":0,"protectedRoot":true}),
        );
    }
    let mut stack = vec![root.to_path_buf()];
    let (mut count, mut bytes, mut skipped, mut matches) = (0u64, 0u64, 0u64, 0u64);
    let mut rows = vec![];
    let mut last = Instant::now();
    fs::read_dir(root)?;
    while let Some(dir) = stack.pop() {
        if SCAN.load(Ordering::Relaxed) != id {
            return Err("stopped".into());
        }
        let Ok(files) = fs::read_dir(&dir) else {
            skipped += 1;
            continue;
        };
        for entry in files {
            if SCAN.load(Ordering::Relaxed) != id {
                return Err("stopped".into());
            }
            if last.elapsed().as_millis() > 145 {
                progress(
                    json!({"count":count,"bytes":bytes,"skipped":skipped,"matches":matches,"folder":dir}),
                );
                last = Instant::now();
            }
            let Ok(e) = entry else {
                skipped += 1;
                continue;
            };
            let Ok(m) = e.metadata() else {
                skipped += 1;
                continue;
            };
            if m.file_attributes() & (REPARSE | HIDDEN | 0x1000) != 0
                || (skip_system && m.file_attributes() & SYSTEM != 0)
            {
                skipped += 1;
                continue;
            }
            let file_name = e.file_name();
            if m.is_dir() {
                let name = file_name.to_string_lossy().to_lowercase();
                if (skip_system && system_directory(&file_name, os_name))
                    || matches!(
                        name.as_str(),
                        "program files"
                            | "program files (x86)"
                            | "programdata"
                            | "appdata"
                            | "$recycle.bin"
                            | "system volume information"
                            | ".git"
                            | "node_modules"
                    )
                {
                    skipped += 1;
                    continue;
                }
                stack.push(e.path());
                continue;
            }
            if !m.is_file() {
                continue;
            }
            if skip_system && system_file(&file_name) {
                skipped += 1;
                continue;
            }
            count += 1;
            bytes = bytes.saturating_add(m.len());
            let hit = match mode {
                "small" => m.len() > 0 && m.len() <= threshold * 1024,
                "large" => m.len() >= threshold * 1024 * 1024,
                "empty" => m.len() == 0,
                "old" => [stamp(m.modified()), stamp(m.accessed()), stamp(m.created())]
                    .iter()
                    .all(|&t| t != 0 && t < cutoff),
                "find" => {
                    !query.is_empty() && file_name.to_string_lossy().to_lowercase().contains(&query)
                }
                _ => false,
            };
            if hit {
                if rows.len() < LIMIT {
                    if let Some(row) = record(&e.path(), &m) {
                        rows.push(row)
                    } else {
                        skipped += 1;
                        continue;
                    }
                }
                matches += 1;
            }
        }
    }
    Ok(json!({"rows":rows,"count":count,"bytes":bytes,"skipped":skipped,"matches":matches}))
}
struct Com;
impl Drop for Com {
    fn drop(&mut self) {
        unsafe { CoUninitialize() }
    }
}
fn item(p: &Path) -> Res<IShellItem> {
    Ok(unsafe { SHCreateItemFromParsingName(&wide(p), None)? })
}
fn operate(op: &str, q: &V) -> Res<V> {
    let items = q["items"].as_array().ok_or("invalidPath")?;
    if items.is_empty() {
        return Err("invalidPath".into());
    }
    let dest = if op == "trash" {
        None
    } else {
        Some(full(q["path"].as_str().ok_or("invalidPath")?)?)
    };
    unsafe {
        CoInitializeEx(None, COINIT_APARTMENTTHREADED).ok()?;
        let _com = Com;
        let shell: IFileOperation = CoCreateInstance(&FileOperation, None, CLSCTX_INPROC_SERVER)?;
        let flags = if op == "trash" {
            FOFX_RECYCLEONDELETE | FOF_ALLOWUNDO | FOF_WANTNUKEWARNING
        } else {
            FOF_ALLOWUNDO | FOF_RENAMEONCOLLISION
        };
        shell.SetOperationFlags(flags)?;
        let target = dest.map(item).transpose()?;
        let protected: Vec<_> = places()
            .into_iter()
            .chain([dirs::home_dir()])
            .flatten()
            .filter_map(|p| fs::canonicalize(p).ok())
            .collect();
        for entry in items {
            let path = full(entry["path"].as_str().ok_or("invalidPath")?)?;
            let m = fs::symlink_metadata(path)?;
            if path.file_name().is_none() || m.file_attributes() & SYSTEM != 0 {
                return Err("protected".into());
            }
            if op == "trash" {
                let root = path.ancestors().last().ok_or("protected")?;
                if GetDriveTypeW(&wide(root)) != 3
                    || (m.is_dir() && protected.contains(&fs::canonicalize(path)?))
                    || path.parent() == Some(root) && m.is_dir()
                {
                    return Err("protected".into());
                }
                if entry["time"].as_u64() != Some(stamp(m.modified()))
                    || entry["dir"].as_bool() != Some(m.is_dir())
                    || (!m.is_dir() && entry["size"].as_u64() != Some(m.len()))
                {
                    return Err("changed".into());
                }
            }
            let src = item(path)?;
            match op {
                "trash" => shell.DeleteItem(&src, None)?,
                "copy" => shell.CopyItem(&src, target.as_ref().unwrap(), PCWSTR::null(), None)?,
                "move" => shell.MoveItem(&src, target.as_ref().unwrap(), PCWSTR::null(), None)?,
                _ => return Err("invalidPath".into()),
            }
        }
        shell.PerformOperations()?;
        if shell.GetAnyOperationsAborted()?.as_bool() {
            return Err("aborted".into());
        }
    }
    Ok(V::Null)
}
pub fn dispatch(q: &V, progress: impl Fn(V)) -> Res<V> {
    let op = q["op"].as_str().unwrap_or("");
    let path = || full(q["path"].as_str().ok_or("invalidPath")?);
    match op {
        "system" => Ok(system()),
        "recent" => Ok(recent()),
        "list" => list(path()?, q["hidden"] == true),
        "scan" => scan(q, progress),
        "preview" => preview(path()?),
        "trash" | "copy" | "move" => operate(op, q),
        "mkdir" | "newfile" | "rename" => {
            let p = path()?;
            let parent = if op == "rename" {
                p.parent().ok_or("invalidPath")?
            } else {
                p
            };
            let dest = named(parent, q["name"].as_str().ok_or("invalidName")?)?;
            if dest.try_exists()? {
                return Err("exists".into());
            }
            match op {
                "mkdir" => fs::create_dir(&dest)?,
                "newfile" => {
                    fs::File::create_new(&dest)?;
                }
                _ => unsafe { MoveFileW(&wide(p), &wide(&dest))? },
            }
            Ok(json!(dest))
        }
        "bin" => {
            std::process::Command::new("explorer.exe")
                .arg("shell:RecycleBinFolder")
                .spawn()?;
            Ok(V::Null)
        }
        "open" => {
            let p = path()?;
            if !p.is_file() {
                return Err("missing".into());
            }
            unsafe {
                CoInitializeEx(None, COINIT_APARTMENTTHREADED).ok()?;
                let _com = Com;
                if ShellExecuteW(
                    None,
                    windows::core::w!("open"),
                    &wide(p),
                    PCWSTR::null(),
                    PCWSTR::null(),
                    SW_SHOWNORMAL,
                )
                .0 as usize
                    <= 32
                {
                    return Err("cannotOpen".into());
                }
            }
            Ok(V::Null)
        }
        _ => Err("invalidPath".into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn temp() -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "Luma-tests-{}-{}",
            std::process::id(),
            std::thread::current().name().unwrap().replace(':', "_")
        ));
        fs::create_dir(&dir).unwrap();
        dir
    }
    #[test]
    fn validate_paths() {
        for n in [
            "..",
            "COM1.txt",
            "NUL",
            "folder\\a",
            "d:e",
            "end.",
            "abc ",
            "..\\outside",
            "x/y",
        ] {
            assert!(named(Path::new("C:\\"), n).is_err())
        }
        assert!(named(Path::new("C:\\"), "Zdjęcia 2026").is_ok());
        assert!(full("relative\\file").is_err());
    }
    static SCAN_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());
    #[test]
    fn scan_system_and_driver_filter() {
        let _guard = SCAN_LOCK.lock().unwrap();
        let root = temp();
        let drv = root.join("dRiVerStore").join("FileRepository");
        fs::create_dir_all(&drv).unwrap();
        fs::write(drv.join("data.txt"), "test").unwrap();
        fs::create_dir(root.join("Windows")).unwrap();
        fs::write(root.join("Windows").join("note.txt"), "test").unwrap();
        for file in [
            "normal.txt",
            "x.SYS",
            "a.InF",
            "test.CAT",
            "video.drv",
            "lib.dll",
            "system.txt",
            "hidden.txt",
            "driver.sys.txt",
        ] {
            fs::write(root.join(file), "test").unwrap();
        }
        unsafe {
            SetFileAttributesW(&wide(&root.join("system.txt")), FILE_ATTRIBUTE_SYSTEM).unwrap();
            SetFileAttributesW(&wide(&root.join("hidden.txt")), FILE_ATTRIBUTE_HIDDEN).unwrap();
        }
        SCAN.store(43, Ordering::Relaxed);
        let mut query = json!({"id":43,"path":root,"mode":"small","limit":8});
        let result = scan(&query, |_| {}).unwrap();
        assert_eq!(result["matches"], 2);
        assert_eq!(result["skipped"], 9);
        assert!(
            result["rows"]
                .as_array()
                .unwrap()
                .iter()
                .all(|r| r["name"] == "normal.txt" || r["name"] == "driver.sys.txt")
        );
        query["skipSystem"] = json!(false);
        let result = scan(&query, |_| {}).unwrap();
        assert_eq!(result["matches"], 10);
        assert_eq!(result["skipped"], 1);
        query["mode"] = json!("find");
        query["query"] = json!("data");
        query["path"] = json!(drv);
        assert_eq!(scan(&query, |_| {}).unwrap()["matches"], 1);
        query["skipSystem"] = json!(true);
        assert_eq!(scan(&query, |_| {}).unwrap()["protectedRoot"], true);
        fs::remove_dir_all(&root).unwrap();
    }
    #[test]
    fn scan_filters_and_cancel() {
        let _guard = SCAN_LOCK.lock().unwrap();
        let dir = temp();
        let nested = dir.join("sub");
        fs::create_dir(&nested).unwrap();
        fs::write(nested.join("empty"), []).unwrap();
        fs::write(dir.join("mały.TXT"), "OK").unwrap();
        fs::File::create_new(dir.join("large"))
            .unwrap()
            .set_len(1048576)
            .unwrap();
        SCAN.store(42, Ordering::Relaxed);
        for (mode, n) in [
            ("small", 1),
            ("empty", 1),
            ("large", 1),
            ("find", 1),
            ("old", 0),
        ] {
            let result = scan(
                &json!({"id":42,"mode":mode,"path":dir,"limit":1,"query":"MAŁY"}),
                |_| {},
            )
            .unwrap();
            assert_eq!(result["count"], 3);
            assert_eq!(result["matches"], n);
        }
        assert!(scan(&json!({"id":1,"path":dir}), |_| {}).is_err());
        fs::remove_dir_all(&dir).unwrap();
    }
    #[test]
    fn operations_do_not_overwrite() {
        let dir = temp();
        let create = json!({"op":"newfile","path":dir,"name":"a.txt"});
        let src = dispatch(&create, |_| {}).unwrap();
        assert!(dispatch(&create, |_| {}).is_err());
        let target = dir.join("existing.txt");
        fs::write(&target, "keep").unwrap();
        assert!(
            dispatch(
                &json!({"op":"rename","path":src,"name":"existing.txt"}),
                |_| {}
            )
            .is_err()
        );
        assert_eq!(fs::read_to_string(&target).unwrap(), "keep");
        let p = dispatch(&json!({"op":"rename","path":src,"name":"new.txt"}), |_| {}).unwrap();
        let sub = dir.join("sub");
        fs::create_dir(&sub).unwrap();
        operate("copy", &json!({"items":[{"path":p}],"path":sub})).unwrap();
        assert!(sub.join("new.txt").exists());
        operate("move", &json!({"items":[{"path":target}],"path":sub})).unwrap();
        assert!(sub.join("existing.txt").exists() && !target.exists());
        fs::remove_dir_all(&dir).unwrap()
    }
    #[test]
    fn stale_selection_is_rejected() {
        let dir = temp();
        let p = dir.join("test.txt");
        fs::write(&p, "a").unwrap();
        let row = record(&p, &fs::metadata(&p).unwrap()).unwrap();
        fs::write(&p, "changed data").unwrap();
        let result = operate("trash", &json!({"items":[row]}));
        assert_eq!(result.unwrap_err().to_string(), "changed");
        assert!(p.exists());
        fs::remove_dir_all(&dir).unwrap()
    }
}
