use pass_go_engine::{
    apply, create_game, legal_actions, state_hash, Action, ActionTemplate, GameConfig, Pending,
    Phase, PlayerInit,
};

/// Emits a deterministic JSON fixture of (seed, actions, final_hash) so the Vitest
/// WASM parity test verifies native Rust and wasm32 produce the exact same state hash.
fn main() {
    let seed = 20261205u64;
    let players = vec![
        PlayerInit {
            name: "Alice".into(),
            character: "pip".into(),
            is_bot: false,
        },
        PlayerInit {
            name: "Bob".into(),
            character: "mochi".into(),
            is_bot: false,
        },
        PlayerInit {
            name: "Cara".into(),
            character: "bram".into(),
            is_bot: false,
        },
    ];
    let config = GameConfig::default();
    let mut state = create_game(config.clone(), players.clone(), seed);
    let mut log: Vec<(u8, Action)> = Vec::new();

    for step in 0..80 {
        if state.turn.phase == Phase::GameOver {
            break;
        }
        let actor = match &state.pending {
            Some(Pending::Auction(a)) => a.active_bidders[a.current_bidder_idx],
            Some(Pending::Debt(d)) => d.debtor,
            _ => state.turn.current,
        };
        let legal = legal_actions(&state, actor);
        let action = if legal.iter().any(|a| matches!(a, ActionTemplate::RollDice)) {
            Action::RollDice
        } else if let Some(ActionTemplate::Buy { .. }) = legal
            .iter()
            .find(|a| matches!(a, ActionTemplate::Buy { .. }))
        {
            if step % 3 == 0 {
                Action::Decline
            } else {
                Action::Buy
            }
        } else if let Some(ActionTemplate::Bid { min_amount, .. }) = legal
            .iter()
            .find(|a| matches!(a, ActionTemplate::Bid { .. }))
        {
            if *min_amount <= 50 {
                Action::Bid {
                    amount: *min_amount,
                }
            } else {
                Action::PassAuction
            }
        } else if legal
            .iter()
            .any(|a| matches!(a, ActionTemplate::PassAuction))
        {
            Action::PassAuction
        } else if legal.iter().any(|a| matches!(a, ActionTemplate::EndTurn)) {
            Action::EndTurn
        } else if legal
            .iter()
            .any(|a| matches!(a, ActionTemplate::DeclareBankruptcy))
        {
            Action::DeclareBankruptcy
        } else {
            break;
        };
        let (next, _) = apply(&state, actor, &action).unwrap();
        log.push((actor, action));
        state = next;
    }

    let hash = format!("{:016x}", state_hash(&state));
    let out = serde_json::json!({
        "seed": seed,
        "config": config,
        "players": players,
        "actions": log,
        "expectedHash": hash,
        "expectedVersion": state.version,
    });
    println!("{}", serde_json::to_string_pretty(&out).unwrap());
}
