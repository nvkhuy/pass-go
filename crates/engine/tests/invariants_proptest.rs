use pass_go_engine::*;
use proptest::prelude::*;

fn assert_invariants(state: &GameState) {
    let sum_cash: i64 = state.players.iter().map(|p| p.cash).sum();
    assert_eq!(
        sum_cash + state.bank.free_parking_pot + state.bank.net_flow,
        0,
        "money conservation violated"
    );

    let board = board_data();
    let mut placed_houses: u32 = 0;
    let mut placed_hotels: u32 = 0;
    for (idx, ts) in state.tiles.iter().enumerate() {
        if !board.tiles[idx].is_buyable() {
            assert_eq!(ts.owner, None);
            assert_eq!(ts.buildings, 0);
            assert!(!ts.mortgaged);
        }
        if ts.buildings == 5 {
            placed_hotels += 1;
        } else {
            placed_houses += ts.buildings as u32;
        }
    }
    assert_eq!(state.bank.houses as u32 + placed_houses, 32);
    assert_eq!(state.bank.hotels as u32 + placed_hotels, 12);

    for p in &state.players {
        assert!(p.cash >= 0);
    }

    if state.turn.phase != Phase::GameOver {
        let cur = &state.players[state.turn.current as usize];
        assert!(!cur.bankrupt);
    }
}

fn pick_actor(state: &GameState) -> PlayerId {
    match &state.pending {
        Some(Pending::Auction(a)) => a
            .active_bidders
            .get(a.current_bidder_idx)
            .copied()
            .unwrap_or(state.turn.current),
        Some(Pending::HouseShortageAuction(a)) => a
            .active_bidders
            .get(a.current_bidder_idx)
            .copied()
            .unwrap_or(state.turn.current),
        Some(Pending::Debt(d)) => d.debtor,
        _ => state.turn.current,
    }
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(64))]

    #[test]
    fn random_legal_actions_preserve_all_invariants(
        seed in any::<u64>(),
        player_count in 2usize..=6,
        free_parking in any::<bool>(),
        double_go in any::<bool>(),
        auctions in any::<bool>(),
        even_build in any::<bool>(),
        no_rent_in_jail in any::<bool>(),
        choices in prop::collection::vec(any::<usize>(), 40..140),
    ) {
        let config = GameConfig {
            free_parking_jackpot: free_parking,
            double_go_on_land: double_go,
            auctions_enabled: auctions,
            even_build,
            no_rent_in_jail,
            ..GameConfig::default()
        };
        let players: Vec<PlayerInit> = (0..player_count)
            .map(|i| PlayerInit {
                name: format!("P{i}"),
                character: format!("char-{i}"),
                is_bot: true,
            })
            .collect();

        let mut state = create_game(config, players, seed);
        assert_invariants(&state);

        for &pick in &choices {
            if state.turn.phase == Phase::GameOver {
                break;
            }
            let actor = pick_actor(&state);
            let templates = legal_actions(&state, actor);
            // Filter out ProposeTrade template which needs concrete terms
            let concrete: Vec<Action> = templates
                .into_iter()
                .filter_map(|t| match t {
                    ActionTemplate::RollDice => Some(Action::RollDice),
                    ActionTemplate::Buy { .. } => Some(Action::Buy),
                    ActionTemplate::Decline { .. } => Some(Action::Decline),
                    ActionTemplate::Bid { min_amount, max_amount } => {
                        let bid = min_amount.min(max_amount);
                        Some(Action::Bid { amount: bid })
                    }
                    ActionTemplate::PassAuction => Some(Action::PassAuction),
                    ActionTemplate::Build { tile, .. } => Some(Action::Build { tile }),
                    ActionTemplate::SellBuilding { tile, .. } => Some(Action::SellBuilding { tile }),
                    ActionTemplate::Mortgage { tile, .. } => Some(Action::Mortgage { tile }),
                    ActionTemplate::Unmortgage { tile, .. } => Some(Action::Unmortgage { tile }),
                    ActionTemplate::PayJailFine { .. } => Some(Action::PayJailFine),
                    ActionTemplate::UseJailCard => Some(Action::UseJailCard),
                    ActionTemplate::AcceptTrade { trade_id } => Some(Action::AcceptTrade { trade_id }),
                    ActionTemplate::RejectTrade { trade_id } => Some(Action::RejectTrade { trade_id }),
                    ActionTemplate::CancelTrade { trade_id } => Some(Action::CancelTrade { trade_id }),
                    ActionTemplate::EndTurn => Some(Action::EndTurn),
                    ActionTemplate::DeclareBankruptcy => Some(Action::DeclareBankruptcy),
                    ActionTemplate::ProposeTrade | ActionTemplate::CounterTrade { .. } => None,
                })
                .collect();

            if concrete.is_empty() {
                break;
            }
            let action = &concrete[pick % concrete.len()];
            let (next, _) = apply(&state, actor, action).expect("legal action must succeed");
            assert_eq!(next.version, state.version + 1);
            assert_invariants(&next);
            state = next;
        }
    }
}
