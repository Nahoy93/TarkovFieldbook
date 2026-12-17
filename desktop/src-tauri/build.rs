/// Every command is named here, so that none can be called without a permission: the start page gets
/// the two `start_*` ones and the site the `bridge_*` ones (capabilities/).
const COMMANDS: &[&str] = &[
    "start_info",
    "bridge_hello",
    "bridge_find",
    "bridge_pick",
    "bridge_list",
    "bridge_read",
    "bridge_watch",
    "bridge_keys",
    "bridge_notify",
    "bridge_tidy",
    "bridge_update",
];

fn main() {
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(tauri_build::AppManifest::new().commands(COMMANDS)))
        .expect("the shell's configuration (tauri.conf.json, capabilities/) should be valid");
}
