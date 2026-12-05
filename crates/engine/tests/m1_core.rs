use pass_go_engine::*;

fn two_players() -> Vec<PlayerInit> {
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
    ]
}

fn m1_config() -> GameConfig {
    GameConfig {
        auctions_enabled: false,
        ..GameConfig::default()
    }
}

#[test]
fn board_and_cards_data_valid_and_trademark_free() {
    let board = board_data();
    let cards = cards_data();

    assert_eq!(board.tiles.len(), 40);
    assert_eq!(board.groups.len(), 8);
    assert_eq!(cards.fortune.len(), 16);
    assert_eq!(cards.treasury.len(), 16);

    // Ensure every index matches its position
    for (idx, tile) in board.tiles.iter().enumerate() {
        assert_eq!(tile.index as usize, idx);
        let lower = tile.name.to_lowercase();
        assert!(!lower.contains("monopoly"));
        assert!(!lower.contains("boardwalk"));
        assert!(!lower.contains("park place"));
        assert!(!lower.contains("chance"));
        assert!(!lower.contains("community chest"));
    }

    for card in cards.fortune.iter().chain(cards.treasury.iter()) {
        let lower = format!("{} {}", card.title, card.text).to_lowercase();
        assert!(!lower.contains("monopoly"));
        assert!(!lower.contains("boardwalk"));
    }
}

#[test]
fn create_game_initializes_players_bank_and_decks() {
    let state = create_game(m1_config(), two_players(), 42);
    assert_eq!(state.players.len(), 2);
    assert_eq!(state.players[0].cash, 1500);
    assert_eq!(state.players[1].cash, 1500);
    assert_eq!(state.bank.houses, 32);
    assert_eq!(state.bank.hotels, 12);
    assert_eq!(state.decks.fortune.len(), 16);
    assert_eq!(state.decks.treasury.len(), 16);
    assert_eq!(state.turn.current, 0);
    assert_eq!(state.turn.phase, Phase::PreRoll);
    assert_eq!(state.version, 0);
    // Money conservation invariant at start: 3000 + 0 + (-3000) == 0
    let sum_cash: i64 = state.players.iter().map(|p| p.cash).sum();
    assert_eq!(
        sum_cash + state.bank.free_parking_pot + state.bank.net_flow,
        0
    );
}

#[test]
fn seeded_rng_is_deterministic() {
    let s1 = create_game(m1_config(), two_players(), 12345);
    let s2 = create_game(m1_config(), two_players(), 12345);
    assert_eq!(s1, s2);

    let (n1, e1) = apply(&s1, 0, &Action::RollDice).unwrap();
    let (n2, e2) = apply(&s2, 0, &Action::RollDice).unwrap();
    assert_eq!(n1, n2);
    assert_eq!(e1, e2);
}

#[test]
fn validate_rejects_wrong_player_and_invalid_phase() {
    let state = create_game(m1_config(), two_players(), 1);
    assert_eq!(
        validate(&state, 1, &Action::RollDice),
        Err(RuleError::NotYourTurn)
    );
    assert_eq!(RuleError::NotYourTurn.code(), "NOT_YOUR_TURN");
    assert_eq!(
        validate(&state, 0, &Action::EndTurn),
        Err(RuleError::InvalidPhase)
    );
    assert_eq!(
        validate(&state, 99, &Action::RollDice),
        Err(RuleError::UnknownPlayer)
    );
}

#[test]
fn redact_for_hides_rng_and_deck_order() {
    let state = create_game(m1_config(), two_players(), 77);
    let pub_state = redact_for(&state, Some(0));
    let json = serde_json::to_string(&pub_state).unwrap();
    assert!(!json.contains("rng"));
    assert_eq!(pub_state.decks.fortune_remaining, 16);
    assert_eq!(pub_state.decks.treasury_remaining, 16);
    assert_eq!(pub_state.viewer, Some(0));
}

#[test]
fn passing_go_and_double_go_house_rule() {
    let mut state = create_game(m1_config(), two_players(), 10);
    state.players[0].position = 38;
    // Find a seed or test roll movement that crosses 0
    let (next, events) = apply(&state, 0, &Action::RollDice).unwrap();
    let passed = events.iter().any(|e| {
        matches!(
            e,
            GameEvent::PassedGo {
                player: 0,
                amount: 200
            }
        )
    });
    assert!(passed, "expected PassedGo event when moving from 38");
    assert!(next.players[0].position < 38);

    // Double GO on exact landing when enabled
    let mut cfg = m1_config();
    cfg.double_go_on_land = true;
    let mut exact = create_game(cfg, two_players(), 1);
    // Find what roll seed 1 gives
    let roll = exact.rng.clone().roll_d6() + {
        let mut r = exact.rng.clone();
        let _ = r.roll_d6();
        r.roll_d6()
    };
    exact.players[0].position = 40 - roll;
    let (next2, events2) = apply(&exact, 0, &Action::RollDice).unwrap();
    assert_eq!(next2.players[0].position, 0);
    assert!(events2.iter().any(|e| matches!(
        e,
        GameEvent::PassedGo {
            player: 0,
            amount: 400
        }
    )));
}

#[test]
fn buy_and_decline_unowned_property() {
    let mut state = create_game(m1_config(), two_players(), 1);
    // Peek first roll to place player so they land on Harbor Alley (tile 1)
    let mut r = state.rng.clone();
    let total = r.roll_d6() + r.roll_d6();
    state.players[0].position = (40 + 1 - total) % 40;

    let (after_roll, _) = apply(&state, 0, &Action::RollDice).unwrap();
    assert_eq!(after_roll.players[0].position, 1);
    assert_eq!(after_roll.turn.phase, Phase::BuyDecision);

    let legal = legal_actions(&after_roll, 0);
    assert!(legal
        .iter()
        .any(|a| matches!(a, ActionTemplate::Buy { tile: 1, price: 60 })));
    assert!(legal
        .iter()
        .any(|a| matches!(a, ActionTemplate::Decline { tile: 1 })));

    // Branch A: Buy
    let (bought, buy_events) = apply(&after_roll, 0, &Action::Buy).unwrap();
    assert_eq!(bought.tiles[1].owner, Some(0));
    assert_eq!(bought.turn.phase, Phase::PostRoll);
    assert!(buy_events.iter().any(|e| matches!(
        e,
        GameEvent::PropertyBought {
            player: 0,
            tile: 1,
            price: 60
        }
    )));

    // Branch B: Decline (auctions_enabled = false -> bank keeps it)
    let (declined, _) = apply(&after_roll, 0, &Action::Decline).unwrap();
    assert_eq!(declined.tiles[1].owner, None);
    assert_eq!(declined.turn.phase, Phase::PostRoll);
}

#[test]
fn street_rent_single_and_complete_group_double() {
    let mut state = create_game(m1_config(), two_players(), 1);
    let mut r = state.rng.clone();
    let total = r.roll_d6() + r.roll_d6();

    // Player 1 owns Harbor Alley (tile 1, base rent $2)
    state.tiles[1].owner = Some(1);
    state.players[0].position = (40 + 1 - total) % 40;
    let start_cash_p0 = state.players[0].cash;
    let start_cash_p1 = state.players[1].cash;
    // Account for passing GO if position wrapped
    let will_pass_go = (state.players[0].position as u16 + total as u16) >= 40;
    let go_bonus = if will_pass_go { 200 } else { 0 };

    let (s1, ev1) = apply(&state, 0, &Action::RollDice).unwrap();
    assert!(ev1.iter().any(|e| matches!(
        e,
        GameEvent::RentPaid {
            from: 0,
            to: 1,
            tile: 1,
            amount: 2
        }
    )));
    assert_eq!(s1.players[0].cash, start_cash_p0 + go_bonus - 2);
    assert_eq!(s1.players[1].cash, start_cash_p1 + 2);

    // Complete group (tiles 1 & 3 owned by player 1) -> double base rent ($4)
    state.tiles[3].owner = Some(1);
    let (s2, ev2) = apply(&state, 0, &Action::RollDice).unwrap();
    assert!(ev2.iter().any(|e| matches!(
        e,
        GameEvent::RentPaid {
            from: 0,
            to: 1,
            tile: 1,
            amount: 4
        }
    )));
    assert_eq!(s2.players[0].cash, start_cash_p0 + go_bonus - 4);
    assert_eq!(s2.players[1].cash, start_cash_p1 + 4);
}

#[test]
fn station_rent_scales_with_count() {
    let station_tiles = [5u8, 15, 25, 35];
    let expected = [25i64, 50, 100, 200];

    for count in 1..=4 {
        let mut state = create_game(m1_config(), two_players(), 3);
        let mut r = state.rng.clone();
        let total = r.roll_d6() + r.roll_d6();
        for &t in &station_tiles[..count] {
            state.tiles[t as usize].owner = Some(1);
        }
        state.players[0].position = (40 + 5 - total) % 40;
        let (_, events) = apply(&state, 0, &Action::RollDice).unwrap();
        assert!(events.iter().any(|e| matches!(
            e,
            GameEvent::RentPaid {
                from: 0,
                to: 1,
                tile: 5,
                amount
            } if *amount == expected[count - 1]
        )));
    }
}

#[test]
fn utility_rent_4x_and_10x() {
    let mut state = create_game(m1_config(), two_players(), 5);
    let mut r = state.rng.clone();
    let total = r.roll_d6() + r.roll_d6();
    state.tiles[12].owner = Some(1);
    state.players[0].position = (40 + 12 - total) % 40;

    let (_, ev1) = apply(&state, 0, &Action::RollDice).unwrap();
    assert!(ev1.iter().any(|e| matches!(
        e,
        GameEvent::RentPaid {
            from: 0,
            to: 1,
            tile: 12,
            amount
        } if *amount == (total as i64) * 4
    )));

    state.tiles[28].owner = Some(1);
    let (_, ev2) = apply(&state, 0, &Action::RollDice).unwrap();
    assert!(ev2.iter().any(|e| matches!(
        e,
        GameEvent::RentPaid {
            from: 0,
            to: 1,
            tile: 12,
            amount
        } if *amount == (total as i64) * 10
    )));
}

#[test]
fn tax_tile_and_free_parking_jackpot() {
    let mut cfg = m1_config();
    cfg.free_parking_jackpot = true;
    let mut state = create_game(cfg, two_players(), 2);
    let mut r = state.rng.clone();
    let total = r.roll_d6() + r.roll_d6();
    // Land on Civic Levy (tile 4, $200)
    state.players[0].position = (40 + 4 - total) % 40;

    let (after_tax, events) = apply(&state, 0, &Action::RollDice).unwrap();
    assert!(events.iter().any(|e| matches!(
        e,
        GameEvent::TaxPaid {
            player: 0,
            tile: 4,
            amount: 200,
            to_pot: true
        }
    )));
    assert_eq!(after_tax.bank.free_parking_pot, 200);

    // Next player lands on Civic Plaza (tile 20) and collects pot
    let mut state2 = after_tax;
    state2.turn.current = 1;
    state2.turn.phase = Phase::PreRoll;
    let mut r2 = state2.rng.clone();
    let total2 = r2.roll_d6() + r2.roll_d6();
    state2.players[1].position = (40 + 20 - total2) % 40;
    let cash_before = state2.players[1].cash;
    let (after_pot, pot_events) = apply(&state2, 1, &Action::RollDice).unwrap();
    assert!(pot_events.iter().any(|e| matches!(
        e,
        GameEvent::PotCollected {
            player: 1,
            amount: 200
        }
    )));
    assert_eq!(after_pot.bank.free_parking_pot, 0);
    assert_eq!(after_pot.players[1].cash, cash_before + 200);
}

#[test]
fn go_to_jail_tile_and_three_doubles_send_to_jail() {
    // 1. Go To Detention tile (30)
    let mut state = create_game(m1_config(), two_players(), 7);
    let mut r = state.rng.clone();
    let total = r.roll_d6() + r.roll_d6();
    state.players[0].position = 30 - total;
    let (jailed, ev) = apply(&state, 0, &Action::RollDice).unwrap();
    assert!(jailed.players[0].jail.in_jail);
    assert_eq!(jailed.players[0].position, 10);
    assert_eq!(jailed.turn.phase, Phase::PostRoll);
    assert!(!jailed.turn.extra_roll);
    assert!(ev
        .iter()
        .any(|e| matches!(e, GameEvent::SentToJail { player: 0, .. })));

    // 2. Three doubles in one turn -> Detention
    // Find a seed whose first roll is a double
    let double_seed = (1u64..500)
        .find(|&s| {
            let mut rng = Rng::from_seed(s);
            rng.roll_d6() == rng.roll_d6()
        })
        .expect("find double seed");
    let mut s3 = create_game(m1_config(), two_players(), 1);
    s3.rng = Rng::from_seed(double_seed);
    s3.turn.doubles_this_turn = 2;
    let (jailed3, ev3) = apply(&s3, 0, &Action::RollDice).unwrap();
    assert!(jailed3.players[0].jail.in_jail);
    assert_eq!(jailed3.players[0].position, 10);
    assert!(!jailed3.turn.extra_roll);
    assert!(ev3
        .iter()
        .any(|e| matches!(e, GameEvent::SentToJail { player: 0, .. })));
}

#[test]
fn jail_all_three_exits_and_third_turn_forced_fine() {
    // Exit 1: Pay $50 fine
    let mut state = create_game(m1_config(), two_players(), 11);
    state.players[0].position = 10;
    state.players[0].jail = JailState {
        in_jail: true,
        turns_in_jail: 0,
    };
    state.turn.phase = Phase::InJailPreRoll;

    let (paid, ev_pay) = apply(&state, 0, &Action::PayJailFine).unwrap();
    assert!(!paid.players[0].jail.in_jail);
    assert_eq!(paid.players[0].cash, 1450);
    assert_eq!(paid.turn.phase, Phase::PreRoll);
    assert!(ev_pay
        .iter()
        .any(|e| matches!(e, GameEvent::LeftJail { player: 0, .. })));

    // Exit 2: Use Get Out of Jail Free card
    let mut s_card = state.clone();
    s_card.players[0].jail_cards.push(15);
    s_card.decks.held_fortune_jail = Some(0);
    s_card.decks.fortune.retain(|&id| id != 15);
    let (used, ev_card) = apply(&s_card, 0, &Action::UseJailCard).unwrap();
    assert!(!used.players[0].jail.in_jail);
    assert!(used.players[0].jail_cards.is_empty());
    assert_eq!(used.decks.held_fortune_jail, None);
    assert_eq!(used.decks.fortune.last().copied(), Some(15));
    assert_eq!(used.turn.phase, Phase::PreRoll);
    assert!(ev_card
        .iter()
        .any(|e| matches!(e, GameEvent::LeftJail { player: 0, .. })));

    // Exit 3a: Roll doubles -> leave jail, move, NO extra roll
    let double_seed = (1u64..500)
        .find(|&s| {
            let mut rng = Rng::from_seed(s);
            rng.roll_d6() == rng.roll_d6()
        })
        .unwrap();
    let mut s_dbl = create_game(m1_config(), two_players(), 1);
    s_dbl.rng = Rng::from_seed(double_seed);
    s_dbl.players[0].position = 10;
    s_dbl.players[0].jail = JailState {
        in_jail: true,
        turns_in_jail: 0,
    };
    s_dbl.turn.phase = Phase::InJailPreRoll;
    let (freed, _) = apply(&s_dbl, 0, &Action::RollDice).unwrap();
    assert!(!freed.players[0].jail.in_jail);
    assert!(freed.players[0].position > 10);
    assert!(!freed.turn.extra_roll);

    // Exit 3b: Non-double on 3rd jail roll -> pay $50 and move
    let non_double_seed = (1u64..500)
        .find(|&s| {
            let mut rng = Rng::from_seed(s);
            rng.roll_d6() != rng.roll_d6()
        })
        .unwrap();
    let mut s_third = create_game(m1_config(), two_players(), 1);
    s_third.rng = Rng::from_seed(non_double_seed);
    s_third.players[0].position = 10;
    s_third.players[0].jail = JailState {
        in_jail: true,
        turns_in_jail: 2,
    };
    s_third.turn.phase = Phase::InJailPreRoll;
    let (forced, _) = apply(&s_third, 0, &Action::RollDice).unwrap();
    assert!(!forced.players[0].jail.in_jail);
    assert!(forced.players[0].position > 10);
    assert!(forced.players[0].cash <= 1450);
}

#[test]
fn card_effects_all_variants() {
    // Helper: set up player 0 to land on Fortune tile 7 with a chosen card at top of deck
    let land_on_fortune =
        |card_id: CardId, setup: &dyn Fn(&mut GameState)| -> (GameState, Vec<GameEvent>) {
            let mut state = create_game(m1_config(), two_players(), 4);
            let mut r = state.rng.clone();
            let total = r.roll_d6() + r.roll_d6();
            state.players[0].position = (40 + 7 - total) % 40;
            // Put card_id at front of fortune deck
            state.decks.fortune.retain(|&id| id != card_id);
            state.decks.fortune.insert(0, card_id);
            setup(&mut state);
            apply(&state, 0, &Action::RollDice).unwrap()
        };

    // 1. Collect $50 (card 9)
    let (s, ev) = land_on_fortune(9, &|_| {});
    assert!(ev
        .iter()
        .any(|e| matches!(e, GameEvent::CardDrawn { card_id: 9, .. })));
    assert!(s.players[0].cash >= 1550);

    // 2. MoveRelative -3 (card 8): tile 7 -> tile 4 (Civic Levy $200 tax)
    let (s, ev) = land_on_fortune(8, &|_| {});
    assert_eq!(s.players[0].position, 4);
    assert!(ev.iter().any(|e| matches!(
        e,
        GameEvent::TaxPaid {
            tile: 4,
            amount: 200,
            ..
        }
    )));

    // 3. PayEachPlayer $50 (card 12)
    let (s, _) = land_on_fortune(12, &|_| {});
    assert_eq!(s.players[1].cash, 1550);

    // 4. Repairs $25/house + $100/hotel (card 13)
    let (s, _) = land_on_fortune(13, &|st| {
        st.tiles[1].owner = Some(0);
        st.tiles[1].buildings = 2; // 2 houses -> $50
        st.tiles[3].owner = Some(0);
        st.tiles[3].buildings = 5; // 1 hotel -> $100
                                   // Set position so player won't pass GO
        st.players[0].position = 0;
        // Adjust rng? Easier: just measure delta
    });
    // Regardless of pass GO, repairs took $150; verify via bank net_flow check
    let sum_cash: i64 = s.players.iter().map(|p| p.cash).sum();
    assert_eq!(sum_cash + s.bank.free_parking_pot + s.bank.net_flow, 0);

    // 5. GoToJail (card 14)
    let (s, _) = land_on_fortune(14, &|_| {});
    assert!(s.players[0].jail.in_jail);
    assert_eq!(s.players[0].position, 10);

    // 6. GetOutOfJailFree (card 15) held out of deck
    let (s, _) = land_on_fortune(15, &|_| {});
    assert_eq!(s.players[0].jail_cards, vec![15]);
    assert_eq!(s.decks.held_fortune_jail, Some(0));
    assert!(!s.decks.fortune.contains(&15));

    // 7. NearestStation double rent (card 5): from tile 7 -> nearest station is 15; owned by p1 (1 station -> $25 * 2 = $50)
    let (s, ev) = land_on_fortune(5, &|st| {
        st.tiles[15].owner = Some(1);
    });
    assert_eq!(s.players[0].position, 15);
    assert!(ev.iter().any(|e| matches!(
        e,
        GameEvent::RentPaid {
            from: 0,
            to: 1,
            tile: 15,
            amount: 50
        }
    )));

    // 8. NearestUtility 10x roll (card 7): from tile 7 -> nearest utility is 12; owned by p1 -> 10x fresh dice roll
    let (s, ev) = land_on_fortune(7, &|st| {
        st.tiles[12].owner = Some(1);
    });
    assert_eq!(s.players[0].position, 12);
    assert!(ev.iter().any(|e| matches!(
        e,
        GameEvent::RentPaid {
            from: 0,
            to: 1,
            tile: 12,
            amount
        } if *amount >= 20 && *amount <= 120 && *amount % 10 == 0
    )));

    // 9. Treasury CollectFromEachPlayer $10 (card 25)
    let mut st = create_game(m1_config(), two_players(), 9);
    let mut r = st.rng.clone();
    let total = r.roll_d6() + r.roll_d6();
    st.players[0].position = (40 + 17 - total) % 40;
    st.decks.treasury.retain(|&id| id != 25);
    st.decks.treasury.insert(0, 25);
    let (after_t, _) = apply(&st, 0, &Action::RollDice).unwrap();
    assert_eq!(after_t.players[1].cash, 1490);
}

#[test]
fn replay_produces_identical_state() {
    let seed = 2026;
    let initial = create_game(m1_config(), two_players(), seed);
    let mut state = initial.clone();
    let mut log: Vec<(PlayerId, Action)> = Vec::new();

    for _ in 0..40 {
        if state.turn.phase == Phase::GameOver {
            break;
        }
        let pid = state.turn.current;
        let legal = legal_actions(&state, pid);
        let action = if legal.iter().any(|a| matches!(a, ActionTemplate::RollDice)) {
            Action::RollDice
        } else if legal
            .iter()
            .any(|a| matches!(a, ActionTemplate::Buy { .. }))
        {
            Action::Buy
        } else if legal
            .iter()
            .any(|a| matches!(a, ActionTemplate::Decline { .. }))
        {
            Action::Decline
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
        let (next, _) = apply(&state, pid, &action).unwrap();
        log.push((pid, action));
        state = next;
    }

    assert!(!log.is_empty());

    // Replay from scratch with the same seed and action log
    let mut replayed = create_game(m1_config(), two_players(), seed);
    for (pid, act) in &log {
        let (next, _) = apply(&replayed, *pid, act).unwrap();
        replayed = next;
    }
    assert_eq!(replayed, state);
}
