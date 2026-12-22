//! Reading a log the game is still writing: from an offset, a piece at a time, cut at a line end.

use crate::{names, Error};
use serde::Serialize;
use std::fs::{self, File};
use std::io::{Read, Seek, SeekFrom};
use std::path::Path;

/// The most read in one go, in bytes.
pub const MAX_READ: u64 = 1 << 20;

/// A piece of a log file.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Piece {
    /// Whole lines, from the offset asked for.
    pub lines: String,
    /// What follows the last line end, up to the file's end: a line the game has not finished. It
    /// is not counted as read, so the next piece brings it again, whole.
    pub rest: String,
    /// Where the next piece starts.
    pub next: u64,
    /// How long the file is now.
    pub size: u64,
    /// More whole lines wait after this piece.
    pub more: bool,
    /// The file is shorter than the offset asked for: it was replaced, and this piece starts at its top.
    pub reset: bool,
}

/// Text of one log file of one session, from a byte offset.
///
/// The file is opened for reading only, shared with whoever else has it open (the game writes it),
/// and closed again before this returns.
pub fn read_log(root: &Path, session: &str, file: &str, from: u64) -> Result<Piece, Error> {
    if !names::session_ok(session) || !names::log_file_ok(file) {
        return Err(Error::BadName);
    }
    let dir = root.join(session);
    if !fs::symlink_metadata(&dir)?.is_dir() {
        return Err(Error::NotFound);
    }
    let path = dir.join(file);
    // A real file only: not a link out of the folder, and not one of Windows' device names.
    if !fs::symlink_metadata(&path)?.is_file() {
        return Err(Error::NotFound);
    }
    let mut handle = File::open(&path)?;
    let size = handle.metadata()?.len();
    let reset = from > size;
    let from = if reset { 0 } else { from };
    handle.seek(SeekFrom::Start(from))?;
    let mut bytes = Vec::new();
    // The handle is closed when `take` lets go of it, at the end of this statement.
    handle.take(MAX_READ).read_to_end(&mut bytes)?;

    let end = from + bytes.len() as u64;
    let full = bytes.len() as u64 == MAX_READ && end < size;
    let cut = match bytes.iter().rposition(|&b| b == b'\n') {
        Some(at) => at + 1,
        // A piece with no line end: an unfinished line at the file's end waits for its end; a line
        // longer than a whole piece is passed on as it is, or the read would never get past it.
        None if full => whole_chars(&bytes),
        None => 0,
    };
    let (lines, rest) = bytes.split_at(cut);
    let mut lines = String::from_utf8_lossy(lines).into_owned();
    if from == 0 && lines.starts_with('\u{feff}') {
        lines.remove(0);
    }
    // The unfinished line is only given at the file's end; in the middle the next piece has it.
    let rest = if full {
        String::new()
    } else {
        String::from_utf8_lossy(rest).into_owned()
    };
    Ok(Piece {
        lines,
        rest,
        next: from + cut as u64,
        size,
        more: full,
        reset,
    })
}

/// How many of the bytes are whole characters (UTF-8): a piece that ends inside a letter of two to
/// four bytes is cut before that letter, so it is not split in two.
fn whole_chars(bytes: &[u8]) -> usize {
    let len = bytes.len();
    let mut i = len;
    // Back over at most three continuation bytes, to the byte that starts the last character.
    while i > 0 && len - i < 3 && (bytes[i - 1] & 0b1100_0000) == 0b1000_0000 {
        i -= 1;
    }
    if i == 0 {
        return len;
    }
    let lead = bytes[i - 1];
    let need = match lead {
        0xf0..=0xff => 4,
        0xe0..=0xef => 3,
        0xc0..=0xdf => 2,
        _ => 1,
    };
    if len - (i - 1) < need {
        i - 1
    } else {
        len
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs::{create_dir, write, OpenOptions};
    use std::io::Write;

    const SESSION: &str = "log_2026.12.17_18-03-22_1.0.0.5.42334";
    const FILE: &str = "2026.12.17_18-03-22_1.0.0.5.42334 application.log";

    fn logs(text: &[u8]) -> tempfile::TempDir {
        let root = tempfile::tempdir().unwrap();
        create_dir(root.path().join(SESSION)).unwrap();
        write(root.path().join(SESSION).join(FILE), text).unwrap();
        root
    }

    #[test]
    fn reads_whole_lines_and_keeps_the_unfinished_one_for_later() {
        let root = logs(b"first line\nsecond line\nhalf a li");
        let piece = read_log(root.path(), SESSION, FILE, 0).unwrap();
        assert_eq!(piece.lines, "first line\nsecond line\n");
        assert_eq!(piece.rest, "half a li");
        assert_eq!(piece.next, 23);
        assert_eq!(piece.size, 32);
        assert!(!piece.more && !piece.reset);

        // The game finishes the line and writes one more.
        let mut f = OpenOptions::new().append(true).open(root.path().join(SESSION).join(FILE)).unwrap();
        f.write_all(b"ne\nthird\n").unwrap();
        let piece = read_log(root.path(), SESSION, FILE, piece.next).unwrap();
        assert_eq!(piece.lines, "half a line\nthird\n");
        assert_eq!(piece.rest, "");
        assert_eq!(piece.next, piece.size);
    }

    #[test]
    fn nothing_new_reads_as_nothing() {
        let root = logs(b"one\n");
        let piece = read_log(root.path(), SESSION, FILE, 4).unwrap();
        assert_eq!(
            (piece.lines.as_str(), piece.rest.as_str(), piece.next, piece.more),
            ("", "", 4, false)
        );
    }

    #[test]
    fn a_replaced_file_is_read_from_its_top() {
        let root = logs(b"short\n");
        let piece = read_log(root.path(), SESSION, FILE, 5000).unwrap();
        assert!(piece.reset);
        assert_eq!(piece.lines, "short\n");
        assert_eq!(piece.next, 6);
    }

    #[test]
    fn a_long_file_comes_in_pieces_cut_at_line_ends() {
        let line = "x".repeat(99) + "\n";
        let text = line.repeat(25_000); // 2.5 MB
        let root = logs(text.as_bytes());
        let mut from = 0;
        let mut got = String::new();
        let mut pieces = 0;
        loop {
            let piece = read_log(root.path(), SESSION, FILE, from).unwrap();
            assert!(piece.lines.len() as u64 <= MAX_READ);
            assert!(piece.lines.ends_with('\n'));
            got += &piece.lines;
            from = piece.next;
            pieces += 1;
            if !piece.more {
                assert_eq!(piece.rest, "");
                break;
            }
        }
        assert_eq!(pieces, 3);
        assert_eq!(got, text);
    }

    #[test]
    fn a_line_longer_than_a_piece_still_gets_through() {
        // 1.2 MB without a line end, two bytes a letter, and the piece's end in the middle of one.
        let mut text = String::from("a") + &"é".repeat(600_000);
        text.push('\n');
        text.push_str("after\n");
        let root = logs(text.as_bytes());
        let first = read_log(root.path(), SESSION, FILE, 0).unwrap();
        assert!(first.more);
        assert_eq!(first.next, MAX_READ - 1);
        assert!(!first.lines.contains('\u{fffd}'), "a letter was cut in two");
        let second = read_log(root.path(), SESSION, FILE, first.next).unwrap();
        assert!(second.lines.ends_with("after\n"));
        assert_eq!(first.lines.clone() + &second.lines, text);
    }

    #[test]
    fn counts_whole_characters() {
        assert_eq!(whole_chars(b"abc"), 3);
        assert_eq!(whole_chars("aé".as_bytes()), 3);
        assert_eq!(whole_chars(&"aé".as_bytes()[..2]), 1);
        assert_eq!(whole_chars("a€".as_bytes()), 4);
        assert_eq!(whole_chars(&"a€".as_bytes()[..3]), 1);
        assert_eq!(whole_chars(&"a😀".as_bytes()[..4]), 1);
        assert_eq!(whole_chars("a😀".as_bytes()), 5);
        assert_eq!(whole_chars(b""), 0);
        assert_eq!(whole_chars(b"\x80\x80\x80\x80"), 4);
    }

    #[test]
    fn drops_the_byte_order_mark_and_survives_bad_bytes() {
        let root = logs(b"\xef\xbb\xbfline one\nbad \xff byte\n");
        let piece = read_log(root.path(), SESSION, FILE, 0).unwrap();
        assert_eq!(piece.lines, "line one\nbad \u{fffd} byte\n");
    }

    #[test]
    fn refuses_names_that_climb_out_and_files_that_are_not_there() {
        let root = logs(b"x\n");
        write(root.path().join("outside.log"), "secret").unwrap();
        for (session, file) in [
            ("..", FILE),
            (SESSION, "../outside.log"),
            (SESSION, "..\\outside.log"),
            ("log_x/..", "outside.log"),
            (SESSION, "notes.txt"),
            ("crashes", FILE),
        ] {
            assert_eq!(read_log(root.path(), session, file, 0), Err(Error::BadName), "{session:?} {file:?}");
        }
        assert_eq!(read_log(root.path(), SESSION, "missing.log", 0), Err(Error::NotFound));
        assert_eq!(read_log(root.path(), "log_missing", FILE, 0), Err(Error::NotFound));
    }

    #[cfg(unix)]
    #[test]
    fn refuses_a_link_out_of_the_folder() {
        let root = logs(b"x\n");
        let outside = tempfile::tempdir().unwrap();
        write(outside.path().join("secret.log"), "secret").unwrap();
        std::os::unix::fs::symlink(outside.path().join("secret.log"), root.path().join(SESSION).join("linked.log")).unwrap();
        assert_eq!(read_log(root.path(), SESSION, "linked.log", 0), Err(Error::NotFound));
    }
}
