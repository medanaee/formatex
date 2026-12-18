fn main() {
    slint_build::compile("ui/installer.slint").expect("Failed to compile Slint UI");

    #[cfg(windows)]
    {
        let icon_path = std::path::Path::new("../formatex-app/src-tauri/icons/icon.ico");
        if icon_path.exists() {
            let mut res = winresource::WindowsResource::new();
            res.set_icon(icon_path.to_str().unwrap());
            res.set("ProductName", "Formatex Setup");
            res.set("FileDescription", "Formatex Installer");
            res.set("CompanyName", "Formatex");
            if let Err(e) = res.compile() {
                println!("cargo:warning=winresource failed: {e}");
            }
        }
    }
}
