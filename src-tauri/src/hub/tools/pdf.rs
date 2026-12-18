use super::{process::*, *};
use lopdf::{dictionary, Document, LoadOptions, Object, ObjectId, Stream};
use std::{
    collections::HashSet,
    fs::File,
    io::{Read, Seek},
    path::Path,
};

const MAX_BYTES: u64 = 64 * 1024 * 1024;
const MAX_PAGES: usize = 1000;

fn load(path: &Path) -> Result<Document> {
    let file = File::open(path)?;
    if file.metadata()?.len() > MAX_BYTES {
        return Err("PDF exceeds 64 MiB".into());
    }
    let mut bytes = Vec::new();
    file.take(MAX_BYTES + 1).read_to_end(&mut bytes)?;
    if bytes.len() as u64 > MAX_BYTES || !bytes.starts_with(b"%PDF-") {
        return Err("Invalid PDF".into());
    }
    let d = Document::load_mem_with_options(
        &bytes,
        LoadOptions {
            strict: true,
            max_decompressed_size: Some(32 * 1024 * 1024),
            ..Default::default()
        },
    )
    .map_err(|_| "Encrypted, corrupt or unsupported PDF")?;
    if d.is_encrypted() || d.encryption_state.is_some() {
        return Err("Encrypted PDF".into());
    }
    if d.objects.len() > 100000 || d.max_id > 2_000_000 {
        return Err("PDF exceeds object limits".into());
    }
    for obj in d.objects.values() {
        if let Ok(dict) = obj.as_dict() {
            if dict.has(b"ByteRange")
                || dict.has(b"Perms")
                || dict.get(b"FT").and_then(Object::as_name).ok() == Some(b"Sig")
                || dict.get(b"Type").and_then(Object::as_name).ok() == Some(b"Sig")
            {
                return Err("Signed PDF blocked. Editing would invalidate its signature".into());
            }
            if dict.has(b"JS")
                || dict.has(b"JavaScript")
                || dict.has(b"AA")
                || dict.has(b"RichMediaContent")
            {
                return Err("Active PDF content is unsupported".into());
            }
        }
    }
    let catalog = d.catalog()?;
    if [
        "AcroForm",
        "Collection",
        "OpenAction",
        "OCProperties",
        "StructTreeRoot",
    ]
    .iter()
    .any(|key| catalog.has(key.as_bytes()))
    {
        return Err("Interactive, layered or tagged PDF requires a specialist editor".into());
    }
    let expected = catalog
        .get_deref(b"Pages", &d)?
        .as_dict()?
        .get_deref(b"Count", &d)?
        .as_i64()?;
    let pages = d.page_iter().take(MAX_PAGES + 1).collect::<Vec<_>>();
    if pages.len() != expected as usize {
        return Err("Invalid page count".into());
    }
    let ids = pages.into_iter().collect::<HashSet<_>>();
    if expected <= 0 || expected as usize > MAX_PAGES || ids.len() != expected as usize {
        return Err("Unsupported page tree or over 1,000 pages".into());
    }
    for id in ids {
        let page = d.get_dictionary(id)?;
        if page.has(b"Annots") && !page.get_deref(b"Annots", &d)?.as_array()?.is_empty() {
            return Err("Annotated pages are unsupported".into());
        }
        if page.has(b"Contents") {
            let c = page.get_deref(b"Contents", &d)?;
            if let Ok(list) = c.as_array() {
                for part in list {
                    d.dereference(part)?.1.as_stream()?;
                }
            } else {
                c.as_stream()?;
            }
        }
    }
    Ok(d)
}
pub fn inspect(path: &Path) -> Result<Value> {
    Ok(json!({"pages":load(path)?.get_pages().len()}))
}

fn parse(text: &str, n: usize) -> Result<Vec<usize>> {
    let mut out = vec![];
    let mut seen = HashSet::new();
    for piece in text.split(',') {
        let mut parts = piece.trim().split('-');
        let a: usize = parts
            .next()
            .unwrap_or_default()
            .trim()
            .parse()
            .map_err(|_| "Use page numbers and ranges")?;
        let b = match parts.next() {
            Some(s) => s.trim().parse().map_err(|_| "Invalid page range")?,
            None => a,
        };
        if parts.next().is_some() || a == 0 || a > b || b > n {
            return Err("Page outside document".into());
        }
        for page in a..=b {
            if !seen.insert(page) {
                return Err("Repeated page number".into());
            }
            out.push(page);
        }
    }
    Ok(out)
}

// Reparenting without resolving these inherited page attributes loses fonts,
// geometry or orientation on documents whose pages share a resource tree.
fn flatten(d: &mut Document, id: ObjectId, parent: ObjectId, angle: i64) -> Result<()> {
    let mut page = d.get_dictionary(id)?.clone();
    let mut node = &page.clone();
    let mut depth = 0;
    while let Ok(up) = node.get(b"Parent") {
        depth += 1;
        if depth > 64 {
            return Err("Invalid PDF page tree".into());
        }
        node = d.get_dictionary(up.as_reference()?)?;
        for k in ["Resources", "MediaBox", "CropBox", "Rotate"] {
            if !page.has(k.as_bytes()) {
                if let Ok(value) = node.get(k.as_bytes()) {
                    page.set(k, value.clone())
                }
            }
        }
    }
    if !page.has(b"MediaBox") {
        return Err("Missing page dimensions".into());
    }
    if angle != 0 {
        let old = if page.has(b"Rotate") {
            page.get_deref(b"Rotate", d)?.as_i64()?
        } else {
            0
        };
        page.set("Rotate", (old.rem_euclid(360) + angle) % 360);
    }
    page.set("Parent", parent);
    d.objects.insert(id, Object::Dictionary(page));
    Ok(())
}
fn finish(
    mut d: Document,
    parent: ObjectId,
    kids: Vec<Object>,
    out: &mut File,
    op: Op,
) -> Result<()> {
    let count = kids.len();
    if count == 0 || count > MAX_PAGES {
        return Err("Result must have 1 to 1,000 pages".into());
    }
    d.objects.insert(
        parent,
        dictionary! {"Type"=>"Pages","Count"=>count as i64,"Kids"=>kids}.into(),
    );
    let root = d.add_object(dictionary! {"Type"=>"Catalog","Pages"=>parent});
    d.trailer = dictionary! {"Root"=>root};
    d.prune_objects();
    if op == Op::Optimize || op == Op::ImagePdf {
        d.compress()
    }
    d.save_to(out)?;
    if out.stream_position()? > MAX_BYTES * 2 {
        return Err("Result exceeds PDF output limit".into());
    }
    Ok(())
}
fn pages(
    mut d: Document,
    order: &[usize],
    rotate: &HashSet<usize>,
    angle: i64,
    out: &mut File,
    op: Op,
) -> Result<()> {
    let ids = d.get_pages();
    let parent = d.new_object_id();
    let mut kids = Vec::new();
    for &page in order {
        let id = *ids.get(&(page as u32)).ok_or("No such page")?;
        flatten(
            &mut d,
            id,
            parent,
            if rotate.contains(&page) { angle } else { 0 },
        )?;
        kids.push(id.into());
    }
    finish(d, parent, kids, out, op)
}
pub fn split(path: &Path, dir: &Path, plan: &Plan, p: &Progress<'_>) -> Result<u64> {
    let d = load(path)?;
    let n = d.get_pages().len();
    let groups = if plan.every > 0 {
        (1..=n)
            .collect::<Vec<_>>()
            .chunks(plan.every as usize)
            .map(|c| c.to_vec())
            .collect::<Vec<_>>()
    } else {
        plan.pages
            .split(',')
            .map(|s| parse(s, n))
            .collect::<Result<Vec<_>>>()?
    };
    if groups.is_empty() || groups.len() > MAX_PAGES {
        return Err("Too many output documents".into());
    }
    let mut total = 0;
    for (i, group) in groups.iter().enumerate() {
        p.update(i as u64, groups.len() as u64)?;
        let mut output = File::create_new(dir.join(format!("Part {:04}.pdf", i + 1)))?;
        pages(d.clone(), group, &HashSet::new(), 0, &mut output, Op::Split)?;
        output.sync_all()?;
        total += output.metadata()?.len();
        if total > 1024 * 1024 * 1024 {
            return Err("Split outputs exceed 1 GiB".into());
        }
    }
    Ok(total)
}
pub fn write(inputs: &[Source], out: &mut File, plan: &Plan, p: &Progress<'_>) -> Result<()> {
    let op = plan.op;
    if !matches!(op, Op::Merge | Op::ImagePdf) {
        let d = load(&inputs[0].path)?;
        let n = d.get_pages().len();
        let mut order = (1..=n).collect::<Vec<_>>();
        let mut rotate = HashSet::new();
        match op {
            Op::Pages | Op::Reorder => {
                order = parse(&plan.pages, n)?;
                if op == Op::Reorder && order.len() != n {
                    return Err("Include each page exactly once".into());
                }
            }
            Op::Remove => {
                let remove = parse(&plan.pages, n)?;
                order.retain(|page| !remove.contains(page))
            }
            Op::Rotate => rotate.extend(if plan.pages.trim().is_empty() {
                order.clone()
            } else {
                parse(&plan.pages, n)?
            }),
            Op::Optimize => {
                let mut d = d;
                p.update(1, 2)?;
                d.compress();
                d.save_to(out)?;
                if out.stream_position()? >= inputs[0].path.metadata()?.len() {
                    return Err("Already optimized. No smaller lossless copy".into());
                }
                return Ok(());
            }
            _ => return Err("Invalid PDF tool".into()),
        }
        p.update(1, 2)?;
        return pages(d, &order, &rotate, plan.degrees, out, op);
    }
    let mut result = Document::with_version("1.7");
    let parent = result.new_object_id();
    let mut kids = vec![];
    let mut bytes = 0;
    for (i, input) in inputs.iter().enumerate() {
        p.update(i as u64, inputs.len() as u64)?;
        if op == Op::ImagePdf {
            let (w, h, pixels) = pictures::pdf_image(&input.path, &plan.options)?;
            bytes += pixels.len() as u64;
            if bytes > MAX_BYTES {
                return Err("Combined PDF exceeds 64 MiB".into());
            }
            let image=result.add_object(Stream::new(dictionary!{"Type"=>"XObject","Subtype"=>"Image","Width"=>w,"Height"=>h,"ColorSpace"=>"DeviceRGB","BitsPerComponent"=>8,"Filter"=>"DCTDecode"},pixels));
            let scale = 1_f32.min(14400.0 / w.max(h) as f32);
            let (w, h) = (w as f32 * scale, h as f32 * scale);
            let content = result.add_object(Stream::new(
                dictionary! {},
                format!("q {w} 0 0 {h} 0 0 cm /Img Do Q").into_bytes(),
            ));
            kids.push(result.add_object(dictionary!{"Type"=>"Page","Parent"=>parent,"MediaBox"=>vec![0.into(),0.into(),w.into(),h.into()],"Resources"=>dictionary!{"XObject"=>dictionary!{"Img"=>image}},"Contents"=>content}).into());
        } else {
            bytes += input.path.metadata()?.len();
            if bytes > MAX_BYTES {
                return Err("Combined PDF exceeds 64 MiB".into());
            }
            let mut d = load(&input.path)?;
            d.renumber_objects_with(result.max_id + 1);
            for id in d.page_iter().collect::<Vec<_>>() {
                flatten(&mut d, id, parent, 0)?;
                kids.push(id.into());
                if kids.len() > MAX_PAGES {
                    return Err("Too many pages".into());
                }
            }
            result.max_id = d.max_id;
            result.objects.append(&mut d.objects);
        }
    }
    finish(result, parent, kids, out, op)
}
