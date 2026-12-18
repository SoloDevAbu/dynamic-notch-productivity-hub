use super::{process::*, *};
use image::{
    codecs::{
        gif::GifDecoder,
        jpeg::JpegEncoder,
        png::{CompressionType, FilterType as PngFilter, PngDecoder, PngEncoder},
        webp::{WebPDecoder, WebPEncoder},
    },
    imageops::FilterType,
    metadata::Orientation,
    AnimationDecoder, DynamicImage, ImageDecoder, ImageEncoder, ImageFormat as Format, ImageReader,
    Limits,
};
use std::{
    fs::File,
    io::{BufReader, BufWriter, Write},
    path::Path,
};

const PIXELS: u64 = 36_000_000;
fn bounds(w: u32, h: u32) -> Result<()> {
    if w == 0 || h == 0 || w > 16384 || h > 16384 || u64::from(w) * u64::from(h) > PIXELS {
        return Err("Image exceeds the 36 MP or dimension limit".into());
    }
    Ok(())
}
fn limits() -> Limits {
    let mut l = Limits::default();
    l.max_image_width = Some(16384);
    l.max_image_height = Some(16384);
    l.max_alloc = Some(192 * 1024 * 1024);
    l
}
fn reader(path: &Path) -> Result<ImageReader<BufReader<File>>> {
    let f = File::open(path)?;
    if f.metadata()?.len() > 160 * 1024 * 1024 {
        return Err("Image exceeds 160 MiB".into());
    }
    let mut r = ImageReader::new(BufReader::new(f)).with_guessed_format()?;
    r.limits(limits());
    Ok(r)
}
fn metadata(path: &Path) -> Result<(Format, u32, u32)> {
    let r = reader(path)?;
    let fmt = r.format().ok_or("Unknown image format")?;
    let (w, h) = r.into_dimensions()?;
    bounds(w, h)?;
    let open = || File::open(path).map(BufReader::new);
    let multiple = match fmt {
        Format::Gif => {
            let mut gif = GifDecoder::new(open()?)?;
            gif.set_limits(limits())?;
            let mut frames = gif.into_frames();
            frames.next().ok_or("Empty GIF")??;
            frames.next().is_some()
        }
        Format::WebP => WebPDecoder::new(open()?)?.has_animation(),
        Format::Png => PngDecoder::with_limits(open()?, limits())?.is_apng()?,
        Format::Tiff => tiff::decoder::Decoder::new(open()?)?.more_images(),
        Format::Jpeg | Format::Bmp => false,
        _ => return Err("Unsupported image format".into()),
    };
    if multiple {
        return Err("Animated or multi-page images cannot be flattened safely".into());
    }
    Ok((fmt, w, h))
}
pub fn inspect(path: &Path) -> Result<Value> {
    let (fmt, w, h) = metadata(path)?;
    let mut d = reader(path)?.into_decoder()?;
    let orientation = d.orientation()?.to_exif();
    let tags = exif::Reader::new()
        .read_from_container(&mut BufReader::new(File::open(path)?))
        .ok();
    let gps = tags
        .as_ref()
        .is_some_and(|e| e.fields().any(|f| f.tag.context() == exif::Context::Gps));
    Ok(
        json!({"format":format!("{fmt:?}"),"width":w,"height":h,"orientation":orientation,"exif":tags.is_some(),"gps":gps}),
    )
}
struct Photo {
    pixels: DynamicImage,
    exif: Option<Vec<u8>>,
    icc: Option<Vec<u8>>,
}
fn decode(path: &Path, keep: bool) -> Result<Photo> {
    metadata(path)?;
    let mut d = reader(path)?.into_decoder()?;
    if d.total_bytes() > 192 * 1024 * 1024 {
        return Err("Decoded image exceeds memory limit".into());
    }
    let orientation = d.orientation()?;
    let mut exif = if keep { d.exif_metadata()? } else { None };
    if let Some(ref mut bytes) = exif {
        let _ = Orientation::remove_from_exif_chunk(bytes);
    }
    let icc = d.icc_profile()?;
    let mut pixels = DynamicImage::from_decoder(d)?;
    pixels.apply_orientation(orientation);
    Ok(Photo { pixels, exif, icc })
}
fn opaque(image: DynamicImage, flatten: bool) -> Result<DynamicImage> {
    if !image.color().has_alpha() {
        return Ok(DynamicImage::ImageRgb8(image.into_rgb8()));
    }
    let mut rgba = image.into_rgba8();
    for pixel in rgba.pixels_mut() {
        let a = u32::from(pixel[3]);
        if a != 255 {
            if !flatten {
                return Err(
                    "Transparency detected. Choose PNG or enable a white background".into(),
                );
            }
            for c in &mut pixel.0[..3] {
                *c = ((u32::from(*c) * a + 255 * (255 - a) + 127) / 255) as u8
            }
        }
    }
    Ok(DynamicImage::ImageRgba8(rgba).into_rgb8().into())
}
pub fn pdf_image(path: &Path, opts: &Options) -> Result<(u32, u32, Vec<u8>)> {
    let img = opaque(decode(path, false)?.pixels, opts.flatten)?;
    let mut data = vec![];
    JpegEncoder::new_with_quality(&mut data, opts.quality).encode_image(&img)?;
    Ok((img.width(), img.height(), data))
}
fn resize(img: DynamicImage, o: &Options) -> Result<DynamicImage> {
    let (mut w, mut h) = (o.width, o.height);
    let (x, y) = (img.width(), img.height());
    if o.resize == "percent" {
        w = (x * o.percent / 100).max(1);
        h = (y * o.percent / 100).max(1)
    }
    bounds(w, h)?;
    if o.resize == "crop" {
        if w > x || h > y {
            return Err("Crop exceeds input dimensions".into());
        }
        return Ok(img.crop_imm((x - w) / 2, (y - h) / 2, w, h));
    }
    // Crop before scaling so extreme aspect ratios cannot force a huge intermediate.
    let img = if o.resize == "fill" {
        let cw = x.min((y * w / h).max(1));
        let ch = y.min((x * h / w).max(1));
        img.crop_imm((x - cw) / 2, (y - ch) / 2, cw, ch)
    } else {
        img
    };
    if u64::from(img.width()) * u64::from(h) > PIXELS {
        return Err("Resize exceeds working memory limit".into());
    }
    let filter = FilterType::Lanczos3;
    Ok(if o.resize == "fit" {
        img.resize(w, h, filter)
    } else {
        img.resize_exact(w, h, filter)
    })
}
fn encode(mut encoder: impl ImageEncoder, photo: Photo) -> Result<()> {
    if let Some(exif) = photo.exif {
        encoder.set_exif_metadata(exif)?
    }
    if let Some(icc) = photo.icc {
        encoder.set_icc_profile(icc)?
    }
    photo.pixels.write_with_encoder(encoder)?;
    Ok(())
}
pub fn write(path: &Path, file: &mut File, plan: &Plan, p: &Progress<'_>) -> Result<&'static str> {
    let o = &plan.options;
    let format = if plan.op == Op::Strip {
        "png"
    } else {
        &o.format
    };
    if plan.op == Op::Compress && !matches!(format, "png" | "webp" | "jpeg") {
        return Err("Select a compression format".into());
    }
    let mut photo = decode(path, !o.strip && plan.op != Op::Strip)?;
    p.update(1, 3)?;
    if plan.op == Op::Resize {
        photo.pixels = resize(photo.pixels, o)?
    }
    p.update(2, 3)?;
    let mut out = BufWriter::new(file);
    let ext = match format {
        "jpeg" => {
            photo.pixels = opaque(photo.pixels, o.flatten)?;
            encode(JpegEncoder::new_with_quality(&mut out, o.quality), photo)?;
            "jpg"
        }
        "png" => {
            encode(
                PngEncoder::new_with_quality(&mut out, CompressionType::Best, PngFilter::Adaptive),
                photo,
            )?;
            "png"
        }
        "webp" => {
            encode(WebPEncoder::new_lossless(&mut out), photo)?;
            "webp"
        }
        "bmp" | "gif" | "tiff" => {
            if photo.exif.is_some() {
                return Err("Enable metadata removal for this format".into());
            }
            let (fmt, ext) = match format {
                "bmp" => (Format::Bmp, "bmp"),
                "gif" => (Format::Gif, "gif"),
                _ => (Format::Tiff, "tiff"),
            };
            if fmt != Format::Tiff {
                photo.pixels = opaque(photo.pixels, o.flatten)?
            }
            photo.pixels.write_to(&mut out, fmt)?;
            ext
        }
        _ => return Err("Unsupported image format".into()),
    };
    out.flush()?;
    Ok(ext)
}
