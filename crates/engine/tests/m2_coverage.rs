use pass_go_engine::*;

fn players(n: usize) -> Vec<PlayerInit> {
    (0..n)
        .map(|i| PlayerInit {
            name: format!("P{i}"),
            character: format!("char-{i}"),
            is_bot: false,
        })
        .collect()
}

#[test]
fn all_rule_error_codes_are_stable_and_non_empty() {
    let errors = [
        RuleError::GameOver,
        RuleError::UnknownPlayer,
        RuleError::PlayerBankrupt,
        RuleError::NotYourTurn,
        RuleError::InvalidPhase,
        RuleError::InsufficientFunds,
        RuleError::InvalidTile,
        RuleError::NotOwner,
        RuleError::NotStreet,
        RuleError::IncompleteGroup,
        RuleError::GroupHasMortgage,
        RuleError::UnevenBuild,
        RuleError::MaxBuildingsReached,
        RuleError::NoBuildingsToSell,
        RuleError::BankBuildingShortage,
        RuleError::AlreadyMortgaged,
        RuleError::NotMortgaged,
        RuleError::GroupHasBuildings,
        RuleError::NoJailCard,
        RuleError::NotAuctionBidder,
        RuleError::BidTooLow,
        RuleError::TradeNotAllowed,
        RuleError::InvalidTrade,
        RuleError::DuplicateTrade,
        RuleError::TradeNotFound,
        RuleError::NotTradeParticipant,
        RuleError::DebtUnresolved,
        RuleError::NotInDebt,
    ];
    for err in &errors {
        assert!(!err.code().is_empty());
        assert!(!err.to_string().is_empty());
    }
}

#[test]
fn validation_edge_cases_and_error_branches() {
    let mut state = create_game(GameConfig::default(), players(3), 101);
    state.players[2].bankrupt = true;

    // Bankrupt player rejected
    assert_eq!(
        validate(&state, 2, &Action::RollDice),
        Err(RuleError::PlayerBankrupt)
    );
    assert!(legal_actions(&state, 2).is_empty());
    assert_eq!(net_worth(&state, 2), 0);
    assert_eq!(net_worth(&state, 99), 0);

    // Invalid tile & not street & not owner
    assert_eq!(
        validate(&state, 0, &Action::Build { tile: 99 }),
        Err(RuleError::InvalidTile)
    );
    assert_eq!(
        validate(&state, 0, &Action::Build { tile: 0 }),
        Err(RuleError::NotStreet)
    );
    assert_eq!(
        validate(&state, 0, &Action::Build { tile: 1 }),
        Err(RuleError::NotOwner)
    );
    assert_eq!(
        validate(&state, 0, &Action::SellBuilding { tile: 99 }),
        Err(RuleError::InvalidTile)
    );
    assert_eq!(
        validate(&state, 0, &Action::SellBuilding { tile: 0 }),
        Err(RuleError::NotStreet)
    );
    assert_eq!(
        validate(&state, 0, &Action::SellBuilding { tile: 1 }),
        Err(RuleError::NotOwner)
    );
    assert_eq!(
        validate(&state, 0, &Action::Mortgage { tile: 99 }),
        Err(RuleError::InvalidTile)
    );
    assert_eq!(
        validate(&state, 0, &Action::Mortgage { tile: 0 }),
        Err(RuleError::InvalidTile)
    );
    assert_eq!(
        validate(&state, 0, &Action::Mortgage { tile: 1 }),
        Err(RuleError::NotOwner)
    );
    assert_eq!(
        validate(&state, 0, &Action::Unmortgage { tile: 99 }),
        Err(RuleError::InvalidTile)
    );
    assert_eq!(
        validate(&state, 0, &Action::Unmortgage { tile: 1 }),
        Err(RuleError::NotOwner)
    );

    // Give player 0 group 0 (1 & 3) and test max buildings, no buildings, bank shortage, insufficient funds
    state.tiles[1].owner = Some(0);
    state.tiles[3].owner = Some(0);
    assert_eq!(
        validate(&state, 0, &Action::SellBuilding { tile: 1 }),
        Err(RuleError::NoBuildingsToSell)
    );
    assert_eq!(
        validate(&state, 0, &Action::Unmortgage { tile: 1 }),
        Err(RuleError::NotMortgaged)
    );
    state.tiles[1].mortgaged = true;
    assert_eq!(
        validate(&state, 0, &Action::Mortgage { tile: 1 }),
        Err(RuleError::AlreadyMortgaged)
    );
    state.players[0].cash = 5;
    assert_eq!(
        validate(&state, 0, &Action::Unmortgage { tile: 1 }),
        Err(RuleError::InsufficientFunds)
    );
    state.tiles[1].mortgaged = false;
    assert_eq!(
        validate(&state, 0, &Action::Build { tile: 1 }),
        Err(RuleError::InsufficientFunds)
    );
    state.players[0].cash = 2000;
    state.bank.houses = 0;
    assert_eq!(
        validate(&state, 0, &Action::Build { tile: 1 }),
        Err(RuleError::BankBuildingShortage)
    );
    state.tiles[1].buildings = 4;
    state.tiles[3].buildings = 4;
    state.bank.hotels = 0;
    assert_eq!(
        validate(&state, 0, &Action::Build { tile: 1 }),
        Err(RuleError::BankBuildingShortage)
    );
    state.tiles[1].buildings = 5;
    assert_eq!(
        validate(&state, 0, &Action::Build { tile: 1 }),
        Err(RuleError::MaxBuildingsReached)
    );

    // Jail fine / card validation errors
    assert_eq!(
        validate(&state, 0, &Action::PayJailFine),
        Err(RuleError::InvalidPhase)
    );
    assert_eq!(
        validate(&state, 0, &Action::UseJailCard),
        Err(RuleError::InvalidPhase)
    );
    state.players[0].jail.in_jail = true;
    state.turn.phase = Phase::InJailPreRoll;
    assert_eq!(
        validate(&state, 0, &Action::UseJailCard),
        Err(RuleError::NoJailCard)
    );
    state.players[0].cash = 10;
    assert_eq!(
        validate(&state, 0, &Action::PayJailFine),
        Err(RuleError::InsufficientFunds)
    );
    assert_eq!(
        validate(&state, 1, &Action::PayJailFine),
        Err(RuleError::NotYourTurn)
    );
    assert_eq!(
        validate(&state, 1, &Action::UseJailCard),
        Err(RuleError::NotYourTurn)
    );
}

#[test]
fn trade_validation_reject_and_jail_card_trade() {
    let mut state = create_game(GameConfig::default(), players(3), 102);
    state.tiles[1].owner = Some(0);
    state.tiles[6].owner = Some(1);
    state.players[0].jail_cards.push(15);
    state.decks.held_fortune_jail = Some(0);
    state.players[1].jail_cards.push(31);
    state.decks.held_treasury_jail = Some(1);

    let empty = TradeTerms {
        give_cash: 0,
        give_tiles: vec![],
        give_jail_cards: vec![],
        receive_cash: 0,
        receive_tiles: vec![],
        receive_jail_cards: vec![],
    };
    // Self trade & empty trade & negative cash
    assert_eq!(
        validate(
            &state,
            0,
            &Action::ProposeTrade {
                to: 0,
                terms: empty.clone()
            }
        ),
        Err(RuleError::InvalidTrade)
    );
    assert_eq!(
        validate(
            &state,
            0,
            &Action::ProposeTrade {
                to: 1,
                terms: empty
            }
        ),
        Err(RuleError::InvalidTrade)
    );
    assert_eq!(
        validate(
            &state,
            0,
            &Action::ProposeTrade {
                to: 1,
                terms: TradeTerms {
                    give_cash: -10,
                    give_tiles: vec![],
                    give_jail_cards: vec![],
                    receive_cash: 10,
                    receive_tiles: vec![],
                    receive_jail_cards: vec![],
                }
            }
        ),
        Err(RuleError::InvalidTrade)
    );

    // Trade jail cards + tiles both ways
    let (s1, _) = apply(
        &state,
        0,
        &Action::ProposeTrade {
            to: 1,
            terms: TradeTerms {
                give_cash: 10,
                give_tiles: vec![1],
                give_jail_cards: vec![15],
                receive_cash: 5,
                receive_tiles: vec![6],
                receive_jail_cards: vec![31],
            },
        },
    )
    .unwrap();
    let tid = s1.trades[0].id;
    // Wrong participant cannot reject/accept/cancel
    assert_eq!(
        validate(&s1, 0, &Action::RejectTrade { trade_id: tid }),
        Err(RuleError::NotTradeParticipant)
    );
    assert_eq!(
        validate(&s1, 1, &Action::CancelTrade { trade_id: tid }),
        Err(RuleError::NotTradeParticipant)
    );
    assert_eq!(
        validate(&s1, 1, &Action::AcceptTrade { trade_id: 999 }),
        Err(RuleError::TradeNotFound)
    );

    // Reject path
    let (rej, ev_rej) = apply(&s1, 1, &Action::RejectTrade { trade_id: tid }).unwrap();
    assert!(rej.trades.is_empty());
    assert!(ev_rej
        .iter()
        .any(|e| matches!(e, GameEvent::TradeRejected { .. })));

    // Accept path transfers jail cards & updates deck holder
    let (acc, _) = apply(&s1, 1, &Action::AcceptTrade { trade_id: tid }).unwrap();
    assert_eq!(acc.players[0].jail_cards, vec![31]);
    assert_eq!(acc.players[1].jail_cards, vec![15]);
    assert_eq!(acc.decks.held_fortune_jail, Some(1));
    assert_eq!(acc.decks.held_treasury_jail, Some(0));
}

#[test]
fn timeouts_player_left_state_hash_and_shortage_auction() {
    let mut state = create_game(GameConfig::default(), players(3), 103);
    let h1 = state_hash(&state);
    assert_ne!(h1, 0);

    // PlayerLeft sets connected = false
    let (left, _) = apply(&state, 1, &Action::PlayerLeft).unwrap();
    assert!(!left.players[1].connected);
    assert_ne!(state_hash(&left), h1);

    // Timeout in PreRoll rolls dice
    let (rolled, _) = apply(&state, 0, &Action::Timeout).unwrap();
    assert_ne!(rolled.turn.phase, Phase::PreRoll);

    // Timeout in BuyDecision declines (starts auction)
    state.turn.phase = Phase::BuyDecision;
    state.pending = Some(Pending::BuyOrAuction { tile: 1, price: 60 });
    let (auc, _) = apply(&state, 0, &Action::Timeout).unwrap();
    assert_eq!(auc.turn.phase, Phase::Auction);

    // Timeout in Auction passes current bidder
    let (passed, _) = apply(&auc, 0, &Action::Timeout).unwrap();
    assert_eq!(passed.turn.phase, Phase::Auction);

    // Timeout in PostRoll ends turn
    state.turn.phase = Phase::PostRoll;
    state.pending = None;
    let (ended, _) = apply(&state, 0, &Action::Timeout).unwrap();
    assert_eq!(ended.turn.current, 1);

    // Timeout in Debt declares bankruptcy
    state.turn.phase = Phase::Debt;
    state.pending = Some(Pending::Debt(DebtState {
        debtor: 0,
        creditor: Creditor::Bank,
        amount: 5000,
        queued: vec![],
        return_phase: Phase::PostRoll,
        pending_jail_move: None,
    }));
    let (bk, _) = apply(&state, 0, &Action::Timeout).unwrap();
    assert!(bk.players[0].bankrupt);

    // HouseShortageAuction bidding & passing
    let mut hs = create_game(GameConfig::default(), players(2), 104);
    hs.turn.phase = Phase::Auction;
    hs.pending = Some(Pending::HouseShortageAuction(HouseShortageAuctionState {
        is_hotel: false,
        available_count: 1,
        highest_bid: 0,
        highest_bidder: None,
        active_bidders: vec![0, 1],
        current_bidder_idx: 0,
        return_phase: Phase::PostRoll,
    }));
    let legal = legal_actions(&hs, 0);
    assert!(legal
        .iter()
        .any(|a| matches!(a, ActionTemplate::Bid { .. })));
    let (hs1, _) = apply(&hs, 0, &Action::Bid { amount: 60 }).unwrap();
    let (hs2, _) = apply(&hs1, 1, &Action::PassAuction).unwrap();
    assert_eq!(hs2.turn.phase, Phase::PostRoll);
    assert_eq!(hs2.players[0].cash, 1440);
}

#[test]
fn debt_from_third_jail_roll_and_queued_obligations_settle_cleanly() {
    // 1. Third jail roll fails with insufficient cash -> Debt -> mortgage -> settles & moves!
    let non_double_seed = (1u64..500)
        .find(|&s| {
            let mut rng = Rng::from_seed(s);
            rng.roll_d6() != rng.roll_d6()
        })
        .unwrap();
    let mut state = create_game(GameConfig::default(), players(2), 55);
    state.rng = Rng::from_seed(non_double_seed);
    state.players[0].cash = 10;
    state.bank.net_flow += 1490;
    state.tiles[5].owner = Some(0); // mortgage value 100
    state.players[0].position = 10;
    state.players[0].jail = JailState {
        in_jail: true,
        turns_in_jail: 2,
    };
    state.turn.phase = Phase::InJailPreRoll;

    let (debt, _) = apply(&state, 0, &Action::RollDice).unwrap();
    assert_eq!(debt.turn.phase, Phase::Debt);

    // Mortgage station (+$100 -> $110 >= $50 fine) -> clears debt, leaves jail, moves!
    let (freed, ev) = apply(&debt, 0, &Action::Mortgage { tile: 5 }).unwrap();
    assert!(!freed.players[0].jail.in_jail);
    assert!(freed.players[0].position > 10);
    assert!(ev
        .iter()
        .any(|e| matches!(e, GameEvent::DebtCleared { debtor: 0 })));
    assert!(ev
        .iter()
        .any(|e| matches!(e, GameEvent::LeftJail { player: 0, .. })));

    // 2. PayEachPlayer with queued obligations enters debt and settles both creditors
    let mut s2 = create_game(GameConfig::default(), players(3), 56);
    s2.players[0].cash = 60;
    s2.bank.net_flow += 1440;
    s2.tiles[5].owner = Some(0); // mortgage 100
    let mut r = s2.rng.clone();
    let total = r.roll_d6() + r.roll_d6();
    s2.players[0].position = (40 + 7 - total) % 40;
    s2.decks.fortune.retain(|&id| id != 12);
    s2.decks.fortune.insert(0, 12); // PayEachPlayer $50 -> pays P1 $50 (left $10), owes P2 $50!
                                    // Make sure doesn't pass GO
    if (s2.players[0].position as u16 + total as u16) < 40 {
        let (d2, _) = apply(&s2, 0, &Action::RollDice).unwrap();
        assert_eq!(d2.turn.phase, Phase::Debt);
        let (cleared, _) = apply(&d2, 0, &Action::Mortgage { tile: 5 }).unwrap();
        assert_eq!(cleared.turn.phase, Phase::PostRoll);
        assert_eq!(cleared.players[1].cash, 1550);
        assert_eq!(cleared.players[2].cash, 1550);
    }

    // 3. GameOver rejects further actions
    let mut over = create_game(GameConfig::default(), players(2), 57);
    let mut evs = Vec::new();
    finish_by_net_worth(&mut over, "TIME_LIMIT", &mut evs);
    assert_eq!(over.turn.phase, Phase::GameOver);
    assert_eq!(
        validate(&over, 0, &Action::RollDice),
        Err(RuleError::GameOver)
    );
    assert!(legal_actions(&over, 0).is_empty());
}

#[test]
fn remaining_error_and_liquidation_branches() {
    let mut state = create_game(GameConfig::default(), players(3), 201);
    assert_eq!(
        validate(&state, 1, &Action::Buy),
        Err(RuleError::NotYourTurn)
    );
    assert_eq!(
        validate(&state, 0, &Action::Buy),
        Err(RuleError::InvalidPhase)
    );
    assert_eq!(
        validate(&state, 1, &Action::Decline),
        Err(RuleError::NotYourTurn)
    );
    assert_eq!(
        validate(&state, 0, &Action::Decline),
        Err(RuleError::InvalidPhase)
    );
    assert_eq!(
        validate(&state, 0, &Action::Bid { amount: 10 }),
        Err(RuleError::InvalidPhase)
    );
    assert_eq!(
        validate(&state, 0, &Action::PassAuction),
        Err(RuleError::InvalidPhase)
    );
    assert_eq!(
        validate(&state, 0, &Action::DeclareBankruptcy),
        Err(RuleError::NotInDebt)
    );

    state.turn.phase = Phase::BuyDecision;
    state.pending = Some(Pending::BuyOrAuction {
        tile: 39,
        price: 400,
    });
    state.players[0].cash = 100;
    state.bank.net_flow += 1400;
    assert_eq!(
        validate(&state, 0, &Action::Buy),
        Err(RuleError::InsufficientFunds)
    );

    let (auc, _) = apply(&state, 0, &Action::Decline).unwrap();
    assert_eq!(
        validate(&auc, 1, &Action::Bid { amount: 10 }),
        Err(RuleError::NotAuctionBidder)
    );
    assert_eq!(
        validate(&auc, 1, &Action::PassAuction),
        Err(RuleError::NotAuctionBidder)
    );
    assert_eq!(
        validate(&auc, 0, &Action::Bid { amount: 500 }),
        Err(RuleError::InsufficientFunds)
    );
    assert_eq!(
        validate(
            &auc,
            0,
            &Action::ProposeTrade {
                to: 1,
                terms: TradeTerms {
                    give_cash: 10,
                    give_tiles: vec![],
                    give_jail_cards: vec![],
                    receive_cash: 0,
                    receive_tiles: vec![],
                    receive_jail_cards: vec![],
                },
            }
        ),
        Err(RuleError::TradeNotAllowed)
    );

    let mut bk = create_game(GameConfig::default(), players(3), 202);
    bk.tiles[1].owner = Some(0);
    bk.tiles[3].owner = Some(0);
    bk.tiles[1].buildings = 5;
    bk.tiles[3].buildings = 4;
    bk.bank.hotels -= 1;
    bk.bank.houses -= 4;
    bk.tiles[39].owner = Some(0);
    bk.tiles[39].mortgaged = true;
    bk.players[0].jail_cards = vec![15, 31];
    bk.decks.held_fortune_jail = Some(0);
    bk.decks.held_treasury_jail = Some(0);
    bk.players[1].cash = 5;
    bk.bank.net_flow += 1495;
    assert!(net_worth(&bk, 0) > 1500);

    bk.turn.phase = Phase::Debt;
    bk.pending = Some(Pending::Debt(DebtState {
        debtor: 0,
        creditor: Creditor::Player { player_id: 1 },
        amount: 9999,
        queued: vec![],
        return_phase: Phase::PostRoll,
        pending_jail_move: None,
    }));
    let (after, _) = apply(&bk, 0, &Action::DeclareBankruptcy).unwrap();
    assert!(after.players[0].bankrupt);
    assert_eq!(after.bank.houses, 32);
    assert_eq!(after.bank.hotels, 12);
    assert_eq!(after.players[1].jail_cards.len(), 2);

    let mut bk_bank = create_game(GameConfig::default(), players(3), 203);
    bk_bank.players[0].jail_cards = vec![15, 31];
    bk_bank.decks.fortune.retain(|&c| c != 15);
    bk_bank.decks.treasury.retain(|&c| c != 31);
    bk_bank.decks.held_fortune_jail = Some(0);
    bk_bank.decks.held_treasury_jail = Some(0);
    bk_bank.turn.phase = Phase::Debt;
    bk_bank.pending = Some(Pending::Debt(DebtState {
        debtor: 0,
        creditor: Creditor::Bank,
        amount: 9999,
        queued: vec![],
        return_phase: Phase::PostRoll,
        pending_jail_move: None,
    }));
    let (after_bank, _) = apply(&bk_bank, 0, &Action::DeclareBankruptcy).unwrap();
    assert!(after_bank.decks.fortune.contains(&15));
    assert!(after_bank.decks.treasury.contains(&31));

    let mut td = create_game(GameConfig::default(), players(3), 204);
    td.tiles[39].owner = Some(0);
    td.tiles[39].mortgaged = true;
    td.players[1].cash = 5;
    td.bank.net_flow += 1495;
    let (p, _) = apply(
        &td,
        0,
        &Action::ProposeTrade {
            to: 1,
            terms: TradeTerms {
                give_cash: 0,
                give_tiles: vec![39],
                give_jail_cards: vec![],
                receive_cash: 0,
                receive_tiles: vec![],
                receive_jail_cards: vec![],
            },
        },
    )
    .unwrap();
    let tid = p.trades[0].id;
    let (acc_debt, _) = apply(&p, 1, &Action::AcceptTrade { trade_id: tid }).unwrap();
    assert_eq!(acc_debt.turn.phase, Phase::Debt);

    let mut cf = create_game(GameConfig::default(), players(3), 205);
    cf.players[1].cash = 5;
    cf.bank.net_flow += 1495;
    let mut r = cf.rng.clone();
    let total = r.roll_d6() + r.roll_d6();
    cf.players[0].position = (40 + 17 - total) % 40;
    cf.decks.treasury.retain(|&id| id != 25);
    cf.decks.treasury.insert(0, 25);
    let (cf_debt, _) = apply(&cf, 0, &Action::RollDice).unwrap();
    assert_eq!(cf_debt.turn.phase, Phase::Debt);
}
