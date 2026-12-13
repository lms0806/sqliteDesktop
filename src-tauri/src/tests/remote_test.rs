use super::{Profile, quote, transport};

#[test]
fn shell_paths_are_quoted() {
    assert_eq!(quote("/tmp/a'b.db"), "'/tmp/a'\\''b.db'");
    assert_eq!(quote("/tmp/$(id).db"), "'/tmp/$(id).db'");
}

#[test]
fn rejects_option_injection() {
    let p = Profile {
        host: "-oProxyCommand=bad".into(),
        port: 22,
        user: "user".into(),
        key: String::new(),
    };
    assert!(transport(&p, false).is_err());
}

#[test]
fn openssh_uses_strict_noninteractive_authentication() {
    let p = Profile {
        host: "server".into(),
        port: 2222,
        user: "user".into(),
        key: String::new(),
    };
    let c = transport(&p, false).expect("valid profile");
    let args: Vec<_> = c
        .get_args()
        .map(|a| a.to_string_lossy().into_owned())
        .collect();
    assert!(args.contains(&"StrictHostKeyChecking=yes".into()));
    assert!(args.contains(&"BatchMode=yes".into()));
}
