fn main() {
    // The exe properties take their version strings from the crate version,
    // but the app version lives in package.json.
    let package: serde_json::Value = serde_json::from_str(include_str!("../package.json")).unwrap();
    std::env::set_var("CARGO_PKG_VERSION", package["version"].as_str().unwrap());

    tauri_build::build()
}
