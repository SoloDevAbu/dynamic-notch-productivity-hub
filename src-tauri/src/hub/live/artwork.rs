use super::*;
use base64::{engine::general_purpose::STANDARD, Engine};
pub fn decode(bytes: &[u8]) -> Option<Value> {
    if bytes.len() > 4 * 1024 * 1024 {
        return None;
    }
    let mut reader = image::ImageReader::new(std::io::Cursor::new(bytes))
        .with_guessed_format()
        .ok()?;
    let mut limits = image::Limits::default();
    limits.max_image_width = Some(4096);
    limits.max_image_height = Some(4096);
    limits.max_alloc = Some(48 * 1024 * 1024);
    reader.limits(limits);
    let small = reader.decode().ok()?.thumbnail(144, 144);
    let color = small.thumbnail(1, 1).to_rgb8();
    let [r, g, b] = color.get_pixel(0, 0).0.map(|n| n / 2 + 120);
    let mut buf = std::io::Cursor::new(Vec::new());
    small.write_to(&mut buf, image::ImageFormat::Png).ok()?;
    Some(
        json!({"url":format!("data:image/png;base64,{}",STANDARD.encode(buf.into_inner())),"accent":format!("#{r:02x}{g:02x}{b:02x}")}),
    )
}
pub fn insert(cache: &mut VecDeque<(String, Value)>, key: String, value: Value) {
    cache.push_front((key, value));
    cache.truncate(8);
}
