use tauri::Manager;
use std::path::PathBuf;
use std::io::{Read, Write};
use base64::{Engine as _, engine::general_purpose::STANDARD as BASE64};
use serde::{Deserialize, Serialize};

// ── Shared data types (mirror the TypeScript types) ───────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct LinkButton {
    id: String,
    label: String,
    url: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    image_path: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    image_mode: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    image_rotation: Option<i32>,
    monitor_index: u32,
    fullscreen: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct MusicButton {
    id: String,
    label: String,
    youtube_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SceneGroup {
    id: String,
    name: String,
    collapsed: bool,
    button_ids: Vec<String>,
    #[serde(default)]
    children: Vec<SceneGroup>,
    /// Interleaved display order of button ids and child group ids.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    order: Option<Vec<String>>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ExportData {
    buttons: Vec<LinkButton>,
    music_buttons: Vec<MusicButton>,
    #[serde(default)]
    scene_groups: Vec<SceneGroup>,
}

/// Result returned to the frontend after a successful import.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct ImportResult {
    buttons: Vec<LinkButton>,
    music_buttons: Vec<MusicButton>,
    scene_groups: Vec<SceneGroup>,
}

// ── Basic commands ────────────────────────────────────────────────────────────

#[tauri::command]
fn navigate_webview(
    app: tauri::AppHandle,
    label: String,
    url: String,
) -> Result<(), String> {
    let webview = app
        .get_webview_window(&label)
        .ok_or_else(|| format!("Webview '{}' not found", label))?;
    let parsed = url.parse::<tauri::Url>().map_err(|e| e.to_string())?;
    webview.navigate(parsed).map_err(|e| e.to_string())
}

/// Copy a local image file into the app data directory and return the stored path.
#[tauri::command]
fn save_scene_image(
    app: tauri::AppHandle,
    src_path: String,
    file_name: String,
) -> Result<String, String> {
    let data_dir: PathBuf = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?;
    let images_dir = data_dir.join("scene_images");
    std::fs::create_dir_all(&images_dir).map_err(|e| e.to_string())?;
    let dest = images_dir.join(&file_name);
    std::fs::copy(&src_path, &dest).map_err(|e| e.to_string())?;
    dest.to_str()
        .map(|s| s.to_string())
        .ok_or_else(|| "Invalid path encoding".to_string())
}

/// Delete a previously saved scene image from the app data directory.
#[tauri::command]
fn delete_scene_image(path: String) -> Result<(), String> {
    let p = std::path::Path::new(&path);
    if p.exists() {
        std::fs::remove_file(p).map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Read any local image file and return its contents as a base64 data: URL.
#[tauri::command]
fn read_image_as_base64(path: String) -> Result<String, String> {
    let bytes = std::fs::read(&path).map_err(|e| e.to_string())?;
    let ext = std::path::Path::new(&path)
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("png")
        .to_lowercase();
    let mime = match ext.as_str() {
        "jpg" | "jpeg" => "image/jpeg",
        "gif"          => "image/gif",
        "webp"         => "image/webp",
        "bmp"          => "image/bmp",
        "svg"          => "image/svg+xml",
        _              => "image/png",
    };
    let encoded = BASE64.encode(&bytes);
    Ok(format!("data:{};base64,{}", mime, encoded))
}

// ── ZIP export ────────────────────────────────────────────────────────────────

/// Export all buttons and their images to a `.dndj` ZIP archive at `dest_path`.
/// `buttons_json` is the full JSON string of the current `ExportData` object
/// (serialised on the JS side so we don't need to re-read the store from Rust).
#[tauri::command]
fn export_zip(
    dest_path: String,
    buttons_json: String,
) -> Result<(), String> {
    // Parse to validate + re-serialize canonically
    let mut data: ExportData = serde_json::from_str(&buttons_json)
        .map_err(|e| format!("Invalid export data: {}", e))?;

    // Collect unique image paths that actually exist on disk
    let mut image_paths: Vec<(String /* original abs path */, String /* archive name */)> = Vec::new();
    for btn in &mut data.buttons {
        if btn.image_mode == Some(true) {
            if let Some(ref abs_path) = btn.image_path.clone() {
                let p = std::path::Path::new(abs_path);
                if p.exists() {
                    // Store image under images/<filename> inside the ZIP
                    let file_name = p.file_name()
                        .and_then(|n| n.to_str())
                        .unwrap_or("image.png")
                        .to_string();
                    let archive_name = format!("images/{}", file_name);
                    // Update the stored path to the archive-relative name
                    btn.image_path = Some(archive_name.clone());
                    image_paths.push((abs_path.clone(), archive_name));
                } else {
                    // File missing — clear the path so the import won't reference it
                    btn.image_path = None;
                    btn.image_mode = Some(false);
                }
            }
        }
    }

    // Serialise the (possibly updated) data
    let json_bytes = serde_json::to_vec_pretty(&data)
        .map_err(|e| format!("Serialisation error: {}", e))?;

    // Create the ZIP file
    let file = std::fs::File::create(&dest_path)
        .map_err(|e| format!("Cannot create file: {}", e))?;
    let mut zip = zip::ZipWriter::new(file);

    let options = zip::write::SimpleFileOptions::default()
        .compression_method(zip::CompressionMethod::Deflated)
        .unix_permissions(0o644);

    // Write buttons.json
    zip.start_file("buttons.json", options)
        .map_err(|e| format!("ZIP error: {}", e))?;
    zip.write_all(&json_bytes)
        .map_err(|e| format!("ZIP write error: {}", e))?;

    // Write each image
    for (abs_path, archive_name) in &image_paths {
        let img_bytes = std::fs::read(abs_path)
            .map_err(|e| format!("Cannot read image '{}': {}", abs_path, e))?;
        zip.start_file(archive_name, options)
            .map_err(|e| format!("ZIP error: {}", e))?;
        zip.write_all(&img_bytes)
            .map_err(|e| format!("ZIP write error: {}", e))?;
    }

    zip.finish().map_err(|e| format!("ZIP finish error: {}", e))?;
    Ok(())
}

// ── ZIP import ────────────────────────────────────────────────────────────────

/// Import a `.dndj` ZIP archive.
/// Extracts images into `<AppData>/scene_images/`, rewrites `imagePath` to the
/// new absolute path, and returns the parsed data for the frontend to merge.
#[tauri::command]
fn import_zip(
    app: tauri::AppHandle,
    src_path: String,
) -> Result<ImportResult, String> {
    let file = std::fs::File::open(&src_path)
        .map_err(|e| format!("Cannot open file: {}", e))?;
    let mut archive = zip::ZipArchive::new(file)
        .map_err(|e| format!("Invalid ZIP archive: {}", e))?;

    // ── 1. Read and parse buttons.json ────────────────────────────────────────
    let json_bytes = {
        let mut entry = archive.by_name("buttons.json")
            .map_err(|_| "Archive does not contain buttons.json".to_string())?;
        let mut buf = Vec::new();
        entry.read_to_end(&mut buf).map_err(|e| e.to_string())?;
        buf
    };
    let mut data: ExportData = serde_json::from_slice(&json_bytes)
        .map_err(|e| format!("Invalid buttons.json: {}", e))?;

    // ── 2. Extract images ─────────────────────────────────────────────────────
    let images_dir: PathBuf = {
        let data_dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
        let d = data_dir.join("scene_images");
        std::fs::create_dir_all(&d).map_err(|e| e.to_string())?;
        d
    };

    // Build a map: archive_name → absolute dest path
    let mut extracted: std::collections::HashMap<String, String> = std::collections::HashMap::new();

    for i in 0..archive.len() {
        let mut entry = archive.by_index(i).map_err(|e| e.to_string())?;
        let name = entry.name().to_string();
        if name.starts_with("images/") && !name.ends_with('/') {
            let file_name = std::path::Path::new(&name)
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("image.png")
                .to_string();

            // Avoid collisions: if a file with the same name already exists
            // in scene_images, generate a fresh unique name.
            let dest_name = unique_file_name(&images_dir, &file_name);
            let dest_path = images_dir.join(&dest_name);

            let mut out = std::fs::File::create(&dest_path)
                .map_err(|e| format!("Cannot write image: {}", e))?;
            std::io::copy(&mut entry, &mut out)
                .map_err(|e| format!("Cannot extract image: {}", e))?;

            extracted.insert(
                name.clone(),
                dest_path.to_str().unwrap_or("").to_string(),
            );
        }
    }

    // ── 3. Rewrite imagePath in buttons ───────────────────────────────────────
    for btn in &mut data.buttons {
        if btn.image_mode == Some(true) {
            if let Some(ref archive_name) = btn.image_path.clone() {
                if let Some(abs) = extracted.get(archive_name) {
                    btn.image_path = Some(abs.clone());
                } else {
                    // Image was listed but not found in archive
                    btn.image_path = None;
                    btn.image_mode = Some(false);
                }
            }
        }
    }

    Ok(ImportResult {
        buttons: data.buttons,
        music_buttons: data.music_buttons,
        scene_groups: data.scene_groups,
    })
}

/// Return a filename that does not yet exist in `dir`.
/// If `name` is free, return it unchanged; otherwise append a counter.
fn unique_file_name(dir: &std::path::Path, name: &str) -> String {
    let p = dir.join(name);
    if !p.exists() {
        return name.to_string();
    }
    let stem = std::path::Path::new(name)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("image");
    let ext = std::path::Path::new(name)
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("png");
    for i in 1u32.. {
        let candidate = format!("{}-{}.{}", stem, i, ext);
        if !dir.join(&candidate).exists() {
            return candidate;
        }
    }
    unreachable!()
}

// ── App entry ─────────────────────────────────────────────────────────────────

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_store::Builder::default().build())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            navigate_webview,
            save_scene_image,
            delete_scene_image,
            read_image_as_base64,
            export_zip,
            import_zip,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
