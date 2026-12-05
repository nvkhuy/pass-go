use pass_go_engine::*;

fn three_players() -> Vec<PlayerInit> {
    vec![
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
    ]
}

fn check_invariants(state: &GameState) {
    // 1. Money conservation
    let sum_cash: i64 = state.players.iter().map(|p| p.cash).sum();
    assert_eq!(
        sum_cash + state.bank.free_parking_pot + state.bank.net_flow,
        0,
        "money conservation violated"
    );

    // 2. Bank buildings + placed buildings == 32 houses and 12 hotels
    let mut placed_houses: u32 = 0;
    let mut placed_hotels: u32 = 0;
    let board = board_data();
    for (idx, ts) in state.tiles.iter().enumerate() {
        if !board.tiles[idx].is_buyable() {
            assert_eq!(ts.owner, None, "non-buyable tile {idx} has an owner");
        }
        if ts.buildings == 5 {
            placed_hotels += 1;
        } else {
            placed_houses += ts.buildings as u32;
        }
    }
    assert_eq!(
        state.bank.houses as u32 + placed_houses,
        32,
        "house conservation violated"
    );
    assert_eq!(
        state.bank.hotels as u32 + placed_hotels,
        12,
        "hotel conservation violated"
    );

    // 3. No player has negative cash
    for p in &state.players {
        assert!(p.cash >= 0, "player {} has negative cash {}", p.id, p.cash);
    }

    // 4. Current player exists and is not bankrupt (unless game over)
    if state.turn.phase != Phase::GameOver {
        let cur = state
            .players
            .iter()
            .find(|p| p.id == state.turn.current)
            .expect("current player exists");
        assert!(!cur.bankrupt, "current player is bankrupt");
    }
}

#[test]
fn auction_bidding_and_passing_flow() {
    let mut state = create_game(GameConfig::default(), three_players(), 99);
    state.turn.phase = Phase::BuyDecision;
    state.pending = Some(Pending::BuyOrAuction { tile: 1, price: 60 });

    // Decline starts auction
    let (s1, ev1) = apply(&state, 0, &Action::Decline).unwrap();
    assert_eq!(s1.turn.phase, Phase::Auction);
    assert!(ev1
        .iter()
        .any(|e| matches!(e, GameEvent::AuctionStarted { tile: 1 })));

    // Player 0 bids $10
    let (s2, _) = apply(&s1, 0, &Action::Bid { amount: 10 }).unwrap();
    // Player 1 tries to bid $10 -> rejected (BidTooLow)
    assert_eq!(
        validate(&s2, 1, &Action::Bid { amount: 10 }),
        Err(RuleError::BidTooLow)
    );
    // Player 1 bids $25
    let (s3, _) = apply(&s2, 1, &Action::Bid { amount: 25 }).unwrap();
    // Player 2 passes
    let (s4, _) = apply(&s3, 2, &Action::PassAuction).unwrap();
    // Player 0 passes -> Player 1 wins at $25!
    let (s5, ev5) = apply(&s4, 0, &Action::PassAuction).unwrap();
    assert_eq!(s5.turn.phase, Phase::PostRoll);
    assert_eq!(s5.tiles[1].owner, Some(1));
    assert_eq!(s5.players[1].cash, 1475);
    assert!(ev5.iter().any(|e| matches!(
        e,
        GameEvent::AuctionWon {
            winner: Some(1),
            tile: 1,
            amount: 25
        }
    )));
    check_invariants(&s5);

    // All pass -> bank keeps tile
    let (a1, _) = apply(&s1, 0, &Action::PassAuction).unwrap();
    let (a2, _) = apply(&a1, 1, &Action::PassAuction).unwrap();
    let (a3, ev_none) = apply(&a2, 2, &Action::PassAuction).unwrap();
    assert_eq!(a3.tiles[1].owner, None);
    assert_eq!(a3.turn.phase, Phase::PostRoll);
    assert!(ev_none.iter().any(|e| matches!(
        e,
        GameEvent::AuctionWon {
            winner: None,
            tile: 1,
            amount: 0
        }
    )));
}

#[test]
fn building_even_build_hotels_selling_and_house_shortage() {
    let mut state = create_game(GameConfig::default(), three_players(), 5);
    // Give player 0 complete Terracotta group (tiles 1 & 3, house_cost $50)
    state.tiles[1].owner = Some(0);
    state.tiles[3].owner = Some(0);

    // Cannot build on incomplete group (tile 6)
    state.tiles[6].owner = Some(0);
    assert_eq!(
        validate(&state, 0, &Action::Build { tile: 6 }),
        Err(RuleError::IncompleteGroup)
    );

    // Build 1 house on tile 1
    let (s1, _) = apply(&state, 0, &Action::Build { tile: 1 }).unwrap();
    assert_eq!(s1.tiles[1].buildings, 1);
    assert_eq!(s1.bank.houses, 31);
    assert_eq!(s1.players[0].cash, 1450);

    // Even-build forbids building 2nd house on tile 1 before tile 3 has 1
    assert_eq!(
        validate(&s1, 0, &Action::Build { tile: 1 }),
        Err(RuleError::UnevenBuild)
    );

    // Build evenly up to 4 houses on both, then upgrade to hotels
    let mut cur = s1;
    for round in 0..4 {
        let (n, _) = apply(&cur, 0, &Action::Build { tile: 3 }).unwrap();
        cur = n;
        if round < 3 {
            let (n2, _) = apply(&cur, 0, &Action::Build { tile: 1 }).unwrap();
            cur = n2;
        }
    }
    assert_eq!(cur.tiles[1].buildings, 4);
    assert_eq!(cur.tiles[3].buildings, 4);
    assert_eq!(cur.bank.houses, 24);

    // Upgrade tile 1 to hotel -> returns 4 houses to bank, takes 1 hotel
    let (h1, _) = apply(&cur, 0, &Action::Build { tile: 1 }).unwrap();
    assert_eq!(h1.tiles[1].buildings, 5);
    assert_eq!(h1.bank.houses, 28);
    assert_eq!(h1.bank.hotels, 11);
    check_invariants(&h1);

    // Cannot sell from tile 3 while tile 1 has hotel (even-build)
    assert_eq!(
        validate(&h1, 0, &Action::SellBuilding { tile: 3 }),
        Err(RuleError::UnevenBuild)
    );

    // Sell hotel on tile 1 -> downgrades to 4 houses
    let (sold1, _) = apply(&h1, 0, &Action::SellBuilding { tile: 1 }).unwrap();
    assert_eq!(sold1.tiles[1].buildings, 4);
    assert_eq!(sold1.bank.houses, 24);
    assert_eq!(sold1.bank.hotels, 12);
    check_invariants(&sold1);

    // Simulate bank house shortage (only 2 houses left in bank when selling hotel)
    let mut shortage = h1.clone();
    // Place 26 houses on other tiles to consume bank houses down to 2
    let mut to_place = 26u8;
    for idx in [6usize, 8, 9, 11, 13, 14, 16, 18, 19] {
        let take = to_place.min(3);
        shortage.tiles[idx].owner = Some(1);
        shortage.tiles[idx].buildings = take;
        shortage.bank.houses -= take;
        to_place -= take;
    }
    assert_eq!(shortage.bank.houses, 2);
    check_invariants(&shortage);

    let (downgraded, _) = apply(&shortage, 0, &Action::SellBuilding { tile: 1 }).unwrap();
    assert_eq!(downgraded.tiles[1].buildings, 2);
    assert_eq!(downgraded.bank.houses, 0);
    assert_eq!(downgraded.bank.hotels, 12);
    check_invariants(&downgraded);
}

#[test]
fn mortgage_unmortgage_and_traded_mortgage_10_percent_fee() {
    let mut state = create_game(GameConfig::default(), three_players(), 7);
    state.tiles[1].owner = Some(0); // Harbor Alley: price 60, mortgage 30, 10% = 3
    state.tiles[3].owner = Some(0);

    // Build a house -> cannot mortgage either street in group
    let (built, _) = apply(&state, 0, &Action::Build { tile: 1 }).unwrap();
    assert_eq!(
        validate(&built, 0, &Action::Mortgage { tile: 3 }),
        Err(RuleError::GroupHasBuildings)
    );

    // Sell house, then mortgage tile 1 -> +$30
    let (sold, _) = apply(&built, 0, &Action::SellBuilding { tile: 1 }).unwrap();
    let cash_before = sold.players[0].cash;
    let (mort, _) = apply(&sold, 0, &Action::Mortgage { tile: 1 }).unwrap();
    assert!(mort.tiles[1].mortgaged);
    assert_eq!(mort.players[0].cash, cash_before + 30);

    // Cannot build on tile 3 while tile 1 is mortgaged
    assert_eq!(
        validate(&mort, 0, &Action::Build { tile: 3 }),
        Err(RuleError::GroupHasMortgage)
    );

    // Trade mortgaged tile 1 to Player 1 for $10 -> Player 1 immediately pays 10% ($3) to bank
    let (proposed, _) = apply(
        &mort,
        0,
        &Action::ProposeTrade {
            to: 1,
            terms: TradeTerms {
                give_cash: 0,
                give_tiles: vec![1],
                give_jail_cards: vec![],
                receive_cash: 10,
                receive_tiles: vec![],
                receive_jail_cards: vec![],
            },
        },
    )
    .unwrap();
    let trade_id = proposed.trades[0].id;
    let (accepted, _) = apply(&proposed, 1, &Action::AcceptTrade { trade_id }).unwrap();
    assert_eq!(accepted.tiles[1].owner, Some(1));
    assert!(accepted.tiles[1].mortgaged);
    // Player 1 started at 1500, paid 10 to P0, and paid $3 (10% fee) to Bank = 1487
    assert_eq!(accepted.players[1].cash, 1487);
    check_invariants(&accepted);

    // Player 1 unmortgages tile 1 on their turn -> pays $33
    let mut p1_turn = accepted;
    p1_turn.turn.current = 1;
    let (unmort, _) = apply(&p1_turn, 1, &Action::Unmortgage { tile: 1 }).unwrap();
    assert!(!unmort.tiles[1].mortgaged);
    assert_eq!(unmort.players[1].cash, 1487 - 33);
    check_invariants(&unmort);
}

#[test]
fn trade_counter_reject_cancel_and_duplicate_rules() {
    let mut state = create_game(GameConfig::default(), three_players(), 8);
    state.tiles[1].owner = Some(0);
    state.tiles[6].owner = Some(1);

    let terms = TradeTerms {
        give_cash: 20,
        give_tiles: vec![1],
        give_jail_cards: vec![],
        receive_cash: 0,
        receive_tiles: vec![6],
        receive_jail_cards: vec![],
    };

    let (s1, _) = apply(
        &state,
        0,
        &Action::ProposeTrade {
            to: 1,
            terms: terms.clone(),
        },
    )
    .unwrap();
    // Duplicate trade between same pair rejected
    assert_eq!(
        validate(&s1, 1, &Action::ProposeTrade { to: 0, terms }),
        Err(RuleError::DuplicateTrade)
    );

    let tid = s1.trades[0].id;
    // Counter-offer swaps direction
    let (s2, _) = apply(
        &s1,
        1,
        &Action::CounterTrade {
            trade_id: tid,
            terms: TradeTerms {
                give_cash: 0,
                give_tiles: vec![6],
                give_jail_cards: vec![],
                receive_cash: 50,
                receive_tiles: vec![1],
                receive_jail_cards: vec![],
            },
        },
    )
    .unwrap();
    assert_eq!(s2.trades.len(), 1);
    assert_eq!(s2.trades[0].from, 1);
    assert_eq!(s2.trades[0].to, 0);

    // Sender cancels
    let tid2 = s2.trades[0].id;
    let (s3, _) = apply(&s2, 1, &Action::CancelTrade { trade_id: tid2 }).unwrap();
    assert!(s3.trades.is_empty());
}

#[test]
fn debt_settlement_and_both_bankruptcies_and_game_over() {
    // 1. Debt cleared by mortgaging
    let mut state = create_game(GameConfig::default(), three_players(), 12);
    state.players[0].cash = 10;
    state.bank.net_flow += 1490;
    state.tiles[1].owner = Some(0); // mortgage value 30
    state.tiles[39].owner = Some(1); // Starlight Spire base rent 50

    // Place player 0 so they land on 39
    let mut r = state.rng.clone();
    let total = r.roll_d6() + r.roll_d6();
    state.players[0].position = 39 - total;

    let (in_debt, ev_debt) = apply(&state, 0, &Action::RollDice).unwrap();
    assert_eq!(in_debt.turn.phase, Phase::Debt);
    assert!(ev_debt.iter().any(|e| matches!(
        e,
        GameEvent::DebtStarted {
            debtor: 0,
            amount: 50,
            ..
        }
    )));
    // Cannot end turn while in debt
    assert_eq!(
        validate(&in_debt, 0, &Action::EndTurn),
        Err(RuleError::DebtUnresolved)
    );

    // Mortgage tile 1 (+$30 -> $40, still < $50)
    let (still_debt, _) = apply(&in_debt, 0, &Action::Mortgage { tile: 1 }).unwrap();
    assert_eq!(still_debt.turn.phase, Phase::Debt);

    // Branch A: Declare bankruptcy to Player 1 -> Player 1 gets tile 1 (mortgaged) & cash & pays 10% ($3)
    let (bankrupt_p1, _) = apply(&still_debt, 0, &Action::DeclareBankruptcy).unwrap();
    assert!(bankrupt_p1.players[0].bankrupt);
    assert_eq!(bankrupt_p1.tiles[1].owner, Some(1));
    assert_eq!(bankrupt_p1.turn.current, 1);
    check_invariants(&bankrupt_p1);

    // 2. Bankruptcy to Bank auctions properties
    let mut s_bank = create_game(GameConfig::default(), three_players(), 15);
    s_bank.players[0].cash = 10;
    s_bank.bank.net_flow += 1490;
    s_bank.tiles[5].owner = Some(0);
    s_bank.turn.phase = Phase::Debt;
    s_bank.pending = Some(Pending::Debt(DebtState {
        debtor: 0,
        creditor: Creditor::Bank,
        amount: 200,
        queued: vec![],
        return_phase: Phase::PostRoll,
        pending_jail_move: None,
    }));
    let (after_b, ev_b) = apply(&s_bank, 0, &Action::DeclareBankruptcy).unwrap();
    assert!(after_b.players[0].bankrupt);
    assert_eq!(after_b.tiles[5].owner, None);
    assert_eq!(after_b.turn.phase, Phase::Auction);
    assert!(ev_b
        .iter()
        .any(|e| matches!(e, GameEvent::AuctionStarted { tile: 5 })));
    check_invariants(&after_b);

    // 3. Last player standing -> GameOver
    let mut s_two = create_game(GameConfig::default(), three_players()[..2].to_vec(), 19);
    s_two.turn.phase = Phase::Debt;
    s_two.pending = Some(Pending::Debt(DebtState {
        debtor: 0,
        creditor: Creditor::Player { player_id: 1 },
        amount: 9999,
        queued: vec![],
        return_phase: Phase::PostRoll,
        pending_jail_move: None,
    }));
    let (over, ev_over) = apply(&s_two, 0, &Action::DeclareBankruptcy).unwrap();
    assert_eq!(over.turn.phase, Phase::GameOver);
    assert_eq!(over.winner, Some(1));
    assert!(ev_over
        .iter()
        .any(|e| matches!(e, GameEvent::GameOver { winner: 1, .. })));
    check_invariants(&over);
}

#[test]
fn turn_limit_and_no_rent_in_jail_house_rules() {
    // 1. no_rent_in_jail
    let cfg = GameConfig {
        no_rent_in_jail: true,
        ..GameConfig::default()
    };
    let mut state = create_game(cfg, three_players(), 22);
    state.tiles[1].owner = Some(1);
    state.players[1].jail.in_jail = true;
    assert_eq!(calculate_rent(&state, 1, 7, 1, None), None);

    // 2. turn_limit picks highest net worth
    let cfg_lim = GameConfig {
        turn_limit: Some(1),
        ..GameConfig::default()
    };
    let mut s = create_game(cfg_lim, three_players(), 23);
    s.tiles[39].owner = Some(2); // boosts player 2 net worth by $400
    s.turn.phase = Phase::PostRoll;
    let (done, ev) = apply(&s, 0, &Action::EndTurn).unwrap();
    assert_eq!(done.turn.phase, Phase::GameOver);
    assert_eq!(done.winner, Some(2));
    assert!(ev
        .iter()
        .any(|e| matches!(e, GameEvent::GameOver { winner: 2, .. })));
}
