use criterion::{criterion_group, criterion_main, Criterion};
use pass_go_engine::{apply, create_game, Action, GameConfig, PlayerInit};

fn bench_apply(c: &mut Criterion) {
    let players = vec![
        PlayerInit {
            name: "A".into(),
            character: "pip".into(),
            is_bot: true,
        },
        PlayerInit {
            name: "B".into(),
            character: "mochi".into(),
            is_bot: true,
        },
    ];
    let state = create_game(GameConfig::default(), players, 42);
    c.bench_function("apply_roll_dice", |b| {
        b.iter(|| apply(&state, 0, &Action::RollDice).unwrap())
    });
}

criterion_group!(benches, bench_apply);
criterion_main!(benches);
