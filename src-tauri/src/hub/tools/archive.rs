use super::{process::*, *};
use flate2::{read::MultiGzDecoder, write::GzEncoder, Compression};
use std::{
    collections::{HashMap, HashSet},
    fs::{self, File},
    io::{BufReader, BufWriter, Read, Seek, SeekFrom, Write},
    path::Path,
};
use walkdir::WalkDir;
use zip::{write::SimpleFileOptions, CompressionMethod, ZipArchive, ZipWriter};

fn safe_name(name: &str) -> Result<()> {
    let mut count = 0;
    for part in name.strip_suffix('/').unwrap_or(name).split('/') {
        count += 1;
        let device = part
            .split('.')
            .next()
            .unwrap_or("")
            .trim()
            .to_ascii_uppercase();
        if count > 64
            || name.len() > 1024
            || part.is_empty()
            || part.len() > 255
            || part.ends_with(['.', ' '])
            || part.contains(['\\', ':', '?', '*', '<', '>', '|', '"'])
            || part.chars().any(char::is_control)
            || matches!(
                device.as_str(),
                "AUX" | "NUL" | "CON" | "PRN" | "CONIN$" | "CONOUT$"
            )
            || ["COM", "LPT"].iter().any(|s| {
                device
                    .strip_prefix(s)
                    .is_some_and(|n| n.chars().count() == 1 && n.chars().all(char::is_numeric))
            })
        {
            return Err("Unsafe or non-portable archive path".into());
        }
    }
    Ok(())
}
fn limit(opts: &Options) -> u64 {
    opts.max_mb * 1024 * 1024
}
fn copy(
    input: &mut impl Read,
    out: &mut impl Write,
    cap: u64,
    progress: &Progress<'_>,
    base: u64,
    total: u64,
) -> Result<u64> {
    let mut buf = [0; 65536];
    let mut copied = 0;
    loop {
        progress.check()?;
        let n = input.read(&mut buf)?;
        if n == 0 {
            break;
        }
        copied += n as u64;
        if copied > cap {
            return Err("Archive size limit exceeded".into());
        }
        out.write_all(&buf[..n])?;
        progress.update(base + copied, total)?;
    }
    Ok(copied)
}
pub fn create(inputs: &[Source], f: &mut File, opts: &Options, p: &Progress<'_>) -> Result<u64> {
    let mut entries = Vec::new();
    let mut size = 0u64;
    let mut names = HashSet::new();
    for input in inputs {
        let parent = input.path.parent().ok_or("No parent")?;
        for entry in WalkDir::new(&input.path)
            .follow_links(false)
            .follow_root_links(false)
            .max_open(8)
        {
            p.check()?;
            let item = entry?;
            if entries.len() >= opts.entries {
                return Err("Archive entry limit exceeded".into());
            }
            local(item.path())?;
            let name = item
                .path()
                .strip_prefix(parent)?
                .to_str()
                .ok_or("Invalid filename")?
                .replace(std::path::MAIN_SEPARATOR, "/");
            safe_name(&name)?;
            if !names.insert(name.to_lowercase()) {
                return Err("Duplicate archive name".into());
            }
            let is_dir = item.file_type().is_dir();
            let length = if is_dir { 0 } else { item.metadata()?.len() };
            size = size.checked_add(length).ok_or("Size overflow")?;
            if size > limit(opts).min(3900 * 1024 * 1024) {
                return Err("Archive too large".into());
            }
            entries.push((item.into_path(), name, is_dir, length));
        }
    }
    let mut writer = ZipWriter::new(BufWriter::new(f));
    let options = if opts.level == 0 {
        SimpleFileOptions::default().compression_method(CompressionMethod::Stored)
    } else {
        SimpleFileOptions::default()
            .compression_method(CompressionMethod::Deflated)
            .compression_level(Some(opts.level.into()))
    };
    let mut done = 0;
    for (path, name, dir, len) in entries {
        p.check()?;
        if dir {
            writer.add_directory(name, SimpleFileOptions::default())?
        } else {
            local(&path)?;
            writer.start_file(name, options)?;
            let copied = copy(&mut File::open(path)?, &mut writer, len, p, done, size)?;
            if copied != len {
                return Err("File changed during compression".into());
            }
            done += copied;
        }
    }
    writer.finish()?.flush()?;
    Ok(size)
}

// Check the classic end record before allocating the library's central directory.
// Multi-volume and ZIP64 inputs require a separate limit-aware reader.
fn open(path: &Path, opts: &Options) -> Result<(ZipArchive<BufReader<File>>, u64)> {
    let mut file = File::open(path)?;
    let len = file.metadata()?.len();
    let mut tail = vec![0; len.min(65557) as usize];
    file.seek(SeekFrom::End(-(tail.len() as i64)))?;
    file.read_exact(&mut tail)?;
    let i = tail
        .windows(4)
        .rposition(|w| w == b"PK\x05\x06")
        .ok_or("Invalid ZIP")?;
    let footer = tail
        .get(i..)
        .filter(|b| b.len() >= 22)
        .ok_or("Incomplete ZIP")?;
    let count = u16::from_le_bytes([footer[10], footer[11]]) as usize;
    let bytes = u32::from_le_bytes(footer[12..16].try_into()?) as u64;
    let offset = u32::from_le_bytes(footer[16..20].try_into()?) as u64;
    if count == 0
        || count > opts.entries
        || bytes > 16 * 1024 * 1024
        || footer[4..8] != [0; 4]
        || footer[8..10] != footer[10..12]
        || offset + bytes != len - footer.len() as u64
        || footer.len() != 22 + u16::from_le_bytes([footer[20], footer[21]]) as usize
        || i >= 20 && tail[i - 20..i - 16] == *b"PK\x06\x07"
    {
        return Err("Unsupported ZIP or entry limit exceeded".into());
    }
    let zip = ZipArchive::new(BufReader::new(file))?;
    if count != zip.len() {
        return Err("Inconsistent or duplicate ZIP entries".into());
    }
    let mut total = 0u64;
    let mut names = HashSet::new();
    for i in 0..count {
        let e = zip.by_index_data(i)?;
        safe_name(&e.name()?)?;
        if !names.insert(e.name()?.trim_end_matches('/').to_lowercase())
            || e.encrypted()
            || e.is_symlink()
            || !matches!(
                e.unix_mode().unwrap_or(0) & 0o170000,
                0 | 0o100000 | 0o040000
            )
            || !matches!(
                e.compression(),
                CompressionMethod::Deflated | CompressionMethod::Stored
            )
            || e.is_dir() && e.size() != 0
        {
            return Err("Duplicate, linked, encrypted or unsupported entry".into());
        }
        total = total.checked_add(e.size()).ok_or("Size overflow")?;
        if total > limit(opts)
            || e.size()
                > e.compressed_size()
                    .saturating_mul(250)
                    .saturating_add(1024 * 1024)
        {
            return Err("Extraction size or ratio limit exceeded".into());
        }
    }
    Ok((zip, total))
}
pub fn inspect(path: &Path, opts: &Options, offset: usize) -> Result<Value> {
    let (zip, total) = open(path, opts)?;
    let mut list = vec![];
    for i in offset..zip.len().min(offset.saturating_add(40)) {
        let e = zip.by_index_data(i)?;
        list.push(json!({"index":i,"name":e.name()?,"size":e.size(),"dir":e.is_dir()}))
    }
    Ok(json!({"list":list,"count":zip.len(),"unpacked":total}))
}
pub fn extract(path: &Path, stage: &Path, plan: &Plan, p: &Progress<'_>) -> Result<u64> {
    let (mut zip, _) = open(path, &plan.options)?;
    let selected: HashSet<_> = plan.selected.iter().copied().collect();
    if selected.iter().any(|&i| i >= zip.len()) {
        return Err("Selection changed".into());
    }
    let mut files = HashMap::new();
    let mut size = 0;
    for i in 0..zip.len() {
        if selected.is_empty() || selected.contains(&i) {
            let e = zip.by_index_data(i)?;
            size += e.size();
            files.insert(i, e.name()?.into_owned());
        }
    }
    let mut done = 0;
    for i in 0..zip.len() {
        let Some(name) = files.get(&i) else { continue };
        p.check()?;
        let mut e = zip.by_index(i)?;
        let dest = stage.join(name);
        if e.is_dir() {
            fs::create_dir_all(dest)?;
            continue;
        }
        fs::create_dir_all(dest.parent().ok_or("No parent")?)?;
        let mut f = File::create_new(dest)?;
        let length = e.size();
        let n = copy(&mut e, &mut f, length, p, done, size)?;
        if n != length {
            return Err("Incomplete ZIP entry".into());
        }
        f.sync_all()?;
        done += n;
    }
    Ok(done)
}
pub fn gzip(path: &Path, file: &mut File, plan: &Plan, p: &Progress<'_>) -> Result<&'static str> {
    let mut input = File::open(path)?;
    let cap = limit(&plan.options);
    let size = input.metadata()?.len();
    if plan.op == Op::Gzip {
        let mut out = GzEncoder::new(file, Compression::new(plan.options.level.into()));
        copy(&mut input, &mut out, cap, p, 0, size)?;
        out.finish()?;
        Ok("gz")
    } else {
        let max = cap.min(size.saturating_mul(250).saturating_add(1024 * 1024));
        copy(&mut MultiGzDecoder::new(input), file, max, p, 0, max)?;
        Ok("out")
    }
}
