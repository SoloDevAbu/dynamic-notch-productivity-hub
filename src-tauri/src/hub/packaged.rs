//! Enumerate AppsFolder shell items with package identities, without invoking a shell.
use windows::{
    core::{HSTRING, PCWSTR},
    Win32::{
        System::Com::{
            CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, CLSCTX_LOCAL_SERVER,
            COINIT_APARTMENTTHREADED,
        },
        UI::Shell::{
            ApplicationActivationManager, BHID_EnumItems, FOLDERID_AppsFolder,
            IApplicationActivationManager, IEnumShellItems, IShellItem, SHGetKnownFolderItem,
            AO_NONE, KF_FLAG_DEFAULT, SIGDN, SIGDN_NORMALDISPLAY, SIGDN_PARENTRELATIVEPARSING,
        },
    },
};

struct Apartment(bool);
impl Apartment {
    fn enter() -> Self {
        Self(unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED).is_ok() })
    }
}
impl Drop for Apartment {
    fn drop(&mut self) {
        if self.0 {
            unsafe { CoUninitialize() }
        }
    }
}
fn name(item: &IShellItem, format: SIGDN) -> Option<String> {
    unsafe {
        let raw = item.GetDisplayName(format).ok()?;
        let value = raw.to_string().ok();
        CoTaskMemFree(Some(raw.0.cast()));
        value
    }
}
pub(super) fn identity(id: &str) -> bool {
    id.len() <= 130
        && id.split_once('!').is_some_and(|(family, app)| {
            family.contains('_')
                && !app.is_empty()
                && [family, app].iter().all(|part| {
                    part.bytes()
                        .all(|b| b.is_ascii_alphanumeric() || b"._-".contains(&b))
                })
        })
}
pub fn discover() -> windows::core::Result<Vec<(String, String, bool)>> {
    let _apartment = Apartment::enter();
    let folder: IShellItem =
        unsafe { SHGetKnownFolderItem(&FOLDERID_AppsFolder, KF_FLAG_DEFAULT, None)? };
    let items: IEnumShellItems = unsafe { folder.BindToHandler(None, &BHID_EnumItems)? };
    let mut result = Vec::new();
    loop {
        let mut row = [None];
        unsafe { items.Next(&mut row, None)? };
        let Some(item) = row[0].take() else { break };
        if let Some(id) = name(&item, SIGDN_PARENTRELATIVEPARSING).filter(|id| identity(id)) {
            if let Some(label) = name(&item, SIGDN_NORMALDISPLAY) {
                result.push((format!("package:{id}"), label, true));
            }
        }
    }
    Ok(result)
}
pub fn activate(id: &str) -> super::Result<()> {
    if !identity(id) {
        return Err("Invalid package identity".into());
    }
    let _apartment = Apartment::enter();
    unsafe {
        let manager: IApplicationActivationManager =
            CoCreateInstance(&ApplicationActivationManager, None, CLSCTX_LOCAL_SERVER)?;
        manager.ActivateApplication(&HSTRING::from(id), PCWSTR::null(), AO_NONE)?;
    }
    Ok(())
}
#[test]
fn validate_app_identity() {
    assert!(identity("Example.Reader_abc123!Reader"));
    assert!(!identity("Example.Reader_abc123!Reader --arg"));
    assert!(!identity("file:///not-an-app"));
}
