use std::{
    fs::File,
    io::{Read, Seek, SeekFrom},
    path::PathBuf,
    sync::Mutex,
};
use windows::{
    Win32::{
        Foundation::HWND,
        System::Com::*,
        UI::Shell::{Common::COMDLG_FILTERSPEC, *},
    },
    core::w,
};
use wry::http::Response;
pub static TRACK: Mutex<Option<PathBuf>> = Mutex::new(None);
pub fn pick(hwnd: isize) -> windows::core::Result<String> {
    unsafe {
        let d: IFileOpenDialog = CoCreateInstance(&FileOpenDialog, None, CLSCTX_INPROC_SERVER)?;
        d.SetFileTypes(&[COMDLG_FILTERSPEC {
            pszName: w!("MP3"),
            pszSpec: w!("*.mp3"),
        }])?;
        d.SetOptions(FOS_FILEMUSTEXIST | FOS_FORCEFILESYSTEM)?;
        d.Show(Some(HWND(hwnd as _)))?;
        let p = d.GetResult()?.GetDisplayName(SIGDN_FILESYSPATH)?;
        let s = p.to_string();
        CoTaskMemFree(Some(p.0 as _));
        Ok(s?)
    }
}
pub fn set_track(s: &str) -> bool {
    let p = PathBuf::from(s);
    if !s.is_empty()
        && (!p.is_absolute()
            || p.extension().is_none_or(|e| !e.eq_ignore_ascii_case("mp3"))
            || !p.is_file()
            || File::open(&p).is_err())
    {
        return false;
    }
    *TRACK.lock().unwrap() = (!s.is_empty()).then_some(p);
    true
}
pub fn stream(range: Option<&str>) -> std::io::Result<Response<Vec<u8>>> {
    let track = TRACK.lock().unwrap().clone();
    let mut fd = File::open(track.ok_or(std::io::ErrorKind::NotFound)?)?;
    let len = fd.metadata()?.len();
    let (a, b) = range
        .and_then(|s| s.strip_prefix("bytes="))
        .and_then(|s| s.split_once('-'))
        .unwrap_or(("0", ""));
    let start = a.parse::<u64>().unwrap_or(0);
    if start >= len {
        return Ok(Response::builder().status(416).body(vec![]).unwrap());
    }
    let end = b
        .parse::<u64>()
        .unwrap_or(len - 1)
        .min(len - 1)
        .min(start + 4 * 1024 * 1024 - 1)
        .max(start);
    let mut buf = vec![0; (end - start + 1) as usize];
    fd.seek(SeekFrom::Start(start))?;
    fd.read_exact(&mut buf)?;
    Ok(Response::builder()
        .status(206)
        .header("Accept-Ranges", "bytes")
        .header("Cache-Control", "no-store")
        .header("Content-Type", "audio/mpeg")
        .header("Content-Range", format!("bytes {start}-{end}/{len}"))
        .header("Content-Length", buf.len())
        .body(buf)
        .unwrap())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn read_local_audio_range() {
        let path = std::env::current_dir()
            .unwrap()
            .join("ui")
            .join("orbit.mp3");
        assert!(set_track(path.to_str().unwrap()));
        let response = stream(Some("bytes=18-101")).unwrap();
        assert_eq!(response.status(), 206);
        assert_eq!(response.body(), &std::fs::read(path).unwrap()[18..102]);
        assert_eq!(stream(Some("bytes=999999999-")).unwrap().status(), 416);
        assert!(set_track(""));
        assert!(stream(None).is_err())
    }
}
