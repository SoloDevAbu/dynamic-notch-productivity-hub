use serde::Serialize;
#[derive(Clone, Serialize)]
pub struct Activity {
    pub id: &'static str,
    pub title: &'static str,
    pub priority: u8,
    pub progress: u8,
    pub duration: u32,
}
impl Activity {
    pub fn preview() -> Self {
        Self {
            id: "example",
            title: "Sample transfer",
            priority: 1,
            progress: 68,
            duration: 4200,
        }
    }
    pub fn valid(&self) -> bool {
        !self.id.is_empty() && self.progress <= 100 && (100..=60000).contains(&self.duration)
    }
}
#[test]
fn validate_activity() {
    let mut item = Activity::preview();
    assert!(item.valid());
    item.progress = 110;
    assert!(!item.valid());
    item.progress = 0;
    item.duration = 0;
    assert!(!item.valid())
}
