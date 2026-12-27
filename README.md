# Luma

**A tabbed file manager for Windows, built in Rust.** Preview a photo, move a batch of files between tabs, or find out what has been sitting in Downloads for six months.

[**Download Luma for Windows x64**](https://github.com/Kornel01001/Luma/releases/latest/download/Luma.exe) · [Release notes and checksums](https://github.com/Kornel01001/Luma/releases/latest) · [Build from source](#build-from-source)

![Luma in Liquid Glass with drive usage, quick access folders and a list of recent files](docs/glass.png)

<details>
<summary><strong>See Sakura Anime</strong> with its pink accents and falling petals</summary>

![Luma in Sakura Anime with a twilight cityscape and falling petals](docs/anime.png)

</details>

*Both previews use sample data. File names, paths, dates and sizes in the recent files list are blurred.*

## Get started

Download `Luma.exe` and run it on **Windows 10 or 11 x64**. Luma uses the Microsoft Edge WebView2 Runtime and Microsoft Visual C++ Redistributable x64. The executable is unsigned. To check your download, compare the output of `Get-FileHash .\Luma.exe -Algorithm SHA256` in PowerShell with the entry in `SHA256SUMS.txt` from the same release.

- **Make yourself at home.** Open a drive or jump to a quick access folder. Star a folder to keep it in Favorites. Use the list for dates and sizes, or switch to the grid for larger icons.
- **Look inside a file.** Select it and press **Space**. Luma previews supported images up to 8 MiB and the first 32 KiB of supported text files.
- **Set the mood.** Open the palette to switch between Liquid Glass and Sakura Anime, turn off motion, or change the language from English to Polish.
- **Pick a soundtrack.** Choose a local MP3 in **Settings → Audio**, or right-click an MP3 and select **Play as background**. Adjust click sounds and music separately, or switch back to the included track *Blue Orbit*.

Luma stores preferences, favorites and the selected MP3 path in the local WebView2 profile under `%LOCALAPPDATA%\Luma\WebView`.

## Find files worth reviewing

Open **Disk scanner**, choose a folder or drive and pick a search mode. For example, choose **Inactive** and set the threshold to 180 days to review older downloads. The scanner checks creation, modification and last access times. Windows can report stale access times, so check the files before removing them.

| Search mode | What it finds |
| --- | --- |
| Small files / Large files | Files that meet your size threshold |
| Empty files | Files containing zero bytes |
| Inactive | Files with all three timestamps older than your threshold |
| By name | Matching names across subfolders |

**Skip system files and drivers** is on by default. It checks system attributes, Windows and driver directories, and extensions such as `.sys`, `.inf`, `.cat`, `.drv` and `.dll`. This filter cannot identify every important file. Changing it clears the current results and saves your choice for future scans.

The scanner always skips hidden items, reparse points, inaccessible entries and certain application folders. Results show the first 20,000 matches. Choose a narrower starting folder to see more relevant results.

### Review before deleting

Scanning only lists matches. Use checkboxes, Ctrl or Shift to select items, then press **Delete** to review their paths. **Ctrl+A includes offscreen matches** in the filtered view.

After confirmation, Luma asks Windows to move the selection to the Recycle Bin. If Windows offers permanent deletion, cancel to keep the files recoverable. Luma restricts recycling to fixed drives and blocks protected locations and folders directly under a drive root.

## Keyboard shortcuts

| Keys | Action |
| --- | --- |
| Ctrl+L · Ctrl+F | Enter a path · Filter the current view |
| Ctrl+T · Ctrl+W | Open a tab · Close the current tab |
| Space · Enter | Preview details · Open the selection |
| Ctrl+C · Ctrl+X · Ctrl+V | Copy, cut and paste between Luma tabs and folders |
| Ctrl+A · Delete | Select all filtered items · Review selected paths for removal |
| F2 · F5 | Rename · Refresh |

## Build from source

On Windows x64, install stable Rust for `x86_64-pc-windows-msvc`, Visual Studio Build Tools with **Desktop development with C++**, and a Windows SDK. Install the WebView2 Runtime to run Luma.

```powershell
git clone https://github.com/Kornel01001/Luma.git
cd Luma
cargo test --release --locked
cargo build --release --locked
.\target\release\luma.exe
```

The build embeds the interface, icons, artwork and audio directly in the executable. No Node.js installation is required.

| Source | Responsibility |
| --- | --- |
| [src/main.rs](src/main.rs) | Tao window, Wry webview and communication with the interface |
| [src/files.rs](src/files.rs) | File operations, disk scans, Windows Shell integration and tests |
| [src/media.rs](src/media.rs) | Local audio playback requests and byte ranges |
| [ui/app.js](ui/app.js) | Navigation, selection, settings and translations |
| [ui/style.css](ui/style.css) | Layout, themes and motion |

Icons by [Lucide](Lucide-LICENSE.txt). The wallpapers and soundtrack were generated for Luma.
