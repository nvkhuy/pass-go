use pass_go_protocol::{ClientMsg, Envelope};
use proptest::prelude::*;

proptest! {
    #![proptest_config(ProptestConfig::with_cases(512))]

    #[test]
    fn fuzz_client_msg_deserialization_never_panics(input in ".*") {
        let _ = serde_json::from_str::<Envelope<ClientMsg>>(&input);
    }
}
