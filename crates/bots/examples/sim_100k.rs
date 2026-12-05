use pass_go_bots::{simulate_bot_game, BotDifficulty};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;
use std::thread;
use std::time::Instant;

fn main() {
    let total_games: usize = std::env::args()
        .nth(1)
        .and_then(|s| s.parse().ok())
        .unwrap_or(100_000);
    let threads = thread::available_parallelism()
        .map(|n| n.get())
        .unwrap_or(4);

    let start = Instant::now();
    let finished = Arc::new(AtomicUsize::new(0));
    let total_turns = Arc::new(AtomicUsize::new(0));

    let chunk = total_games.div_ceil(threads);
    let mut handles = Vec::with_capacity(threads);

    for t in 0..threads {
        let begin = t * chunk;
        let end = (begin + chunk).min(total_games);
        if begin >= end {
            break;
        }
        let finished = Arc::clone(&finished);
        let total_turns = Arc::clone(&total_turns);
        handles.push(thread::spawn(move || {
            let mut local_fin = 0usize;
            let mut local_turns = 0usize;
            for seed in begin..end {
                let (fin, turns, _) =
                    simulate_bot_game(4, BotDifficulty::Medium, (seed as u64) + 1, 1000);
                if fin {
                    local_fin += 1;
                }
                local_turns += turns as usize;
            }
            finished.fetch_add(local_fin, Ordering::Relaxed);
            total_turns.fetch_add(local_turns, Ordering::Relaxed);
        }));
    }

    for h in handles {
        h.join().expect("simulation thread panicked");
    }

    let elapsed = start.elapsed();
    let fin_count = finished.load(Ordering::Relaxed);
    let pct = (fin_count as f64) * 100.0 / (total_games as f64);
    let avg_turns = (total_turns.load(Ordering::Relaxed) as f64) / (total_games as f64);
    let ms_per_game = (elapsed.as_secs_f64() * 1000.0) / (total_games as f64);

    println!(
        "Simulated {total_games} Medium-bot games in {:.2}s ({:.3} ms/game wall): {fin_count}/{total_games} finished ({pct:.2}%), avg {avg_turns:.1} turns",
        elapsed.as_secs_f64(),
        ms_per_game
    );

    assert!(
        pct >= 95.0,
        "FAILED: expected >= 95% completion rate, got {pct:.2}%"
    );
}
