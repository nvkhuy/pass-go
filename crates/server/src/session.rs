use rand::rngs::OsRng;
use rand::RngCore;

const CODE_ALPHABET: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

pub const ALL_CHARACTERS: [&str; 8] = [
    "pip", "mochi", "bram", "zuzu", "koda", "vesper", "tango", "nori",
];

/// Generate a 128-bit cryptographically random session token from the OS CSPRNG.
pub fn generate_session_token() -> String {
    let mut bytes = [0u8; 16];
    OsRng.fill_bytes(&mut bytes);
    hex::encode(bytes)
}

/// Generate a 6-character room code without look-alike characters (0/O/1/I/L).
pub fn generate_room_code() -> String {
    let mut bytes = [0u8; 6];
    OsRng.fill_bytes(&mut bytes);
    bytes
        .iter()
        .map(|&b| CODE_ALPHABET[(b as usize) % CODE_ALPHABET.len()] as char)
        .collect()
}

/// Generate a random 64-bit game seed from OS entropy.
pub fn generate_game_seed() -> u64 {
    OsRng.next_u64()
}

/// Sanitize a player name (trimmed, max 20 chars, non-empty fallback).
pub fn sanitize_name(raw: &str) -> String {
    let trimmed: String = raw.trim().chars().take(20).collect();
    if trimmed.is_empty() {
        "Player".into()
    } else {
        trimmed
    }
}

/// Sanitize chat text (trimmed, max 200 chars).
pub fn sanitize_chat(raw: &str) -> String {
    raw.trim().chars().take(200).collect()
}

/// Pick a valid character id, falling back to the first unused character.
pub fn pick_character(preferred: Option<&str>, used: &[String]) -> String {
    if let Some(pref) = preferred {
        if ALL_CHARACTERS.contains(&pref) && !used.iter().any(|u| u == pref) {
            return pref.to_string();
        }
    }
    for c in ALL_CHARACTERS {
        if !used.iter().any(|u| u == c) {
            return c.to_string();
        }
    }
    ALL_CHARACTERS[0].to_string()
}
