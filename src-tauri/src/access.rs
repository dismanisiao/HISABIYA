//! Optional deployment policy for Linux desktops. No role comes from the webview.
#[derive(PartialEq, Debug, Copy, Clone)]
pub(crate) enum Role {
    Owner,
    Bookkeeper,
    Viewer,
    Denied,
}

impl Role {
    #[cfg(target_os = "linux")]
    pub(crate) fn current() -> Self {
        use std::os::unix::fs::MetadataExt;
        let policy = match std::fs::read_to_string("/etc/hisabiya/roles.json") {
            Ok(data) => data,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Self::Owner,
            Err(_) => return Self::Denied,
        };
        let Ok(meta) = std::fs::metadata("/proc/self") else {
            return Self::Denied;
        };
        Self::parse(&policy, meta.uid())
    }
    #[cfg(not(target_os = "linux"))]
    pub(crate) fn current() -> Self {
        Self::Owner
    }

    fn parse(data: &str, uid: u32) -> Self {
        let Ok(roles) = serde_json::from_str::<std::collections::HashMap<String, String>>(data)
        else {
            return Self::Denied;
        };
        match roles.get(&uid.to_string()).map(String::as_str) {
            Some("owner") => Self::Owner,
            Some("bookkeeper") => Self::Bookkeeper,
            Some("viewer") => Self::Viewer,
            _ => Self::Denied,
        }
    }

    pub(crate) fn allows(self, command: &str) -> bool {
        match command {
            "workspace_info" | "business_name" => self != Self::Denied,
            "open_workspace_file" | "create_workspace_file" | "save_workspace_as"
            | "save_business_name" => self == Self::Owner,
            "ledger" | "review_books" | "payment_register" | "sales_summary" | "sales_history"
            | "purchase_history" | "list_contacts" | "products" | "stock_value"
            | "stock_options" | "trial_balance" | "sme_statements" => self != Self::Denied,
            "post_payment" | "post_sale" | "post_purchase" | "save_contact" | "create_product"
            | "post_stock_change" | "add_product_unit" | "record_expense" | "post_entry" => {
                matches!(self, Self::Owner | Self::Bookkeeper)
            }
            "create_account" | "add_year" | "close_year" | "map_sme_account" => self == Self::Owner,
            _ => false,
        }
    }
}
#[test]
fn enforce_policy() {
    let policy = r#"{"10":"owner","12":"bookkeeper","14":"viewer"}"#;
    assert!(Role::parse(policy, 10).allows("close_year"));
    assert!(Role::Owner.allows("map_sme_account"));
    assert!(!Role::Bookkeeper.allows("map_sme_account"));
    assert!(!Role::Viewer.allows("map_sme_account"));
    assert!(!Role::parse(policy, 12).allows("close_year"));
    assert!(Role::parse(policy, 12).allows("post_sale"));
    assert!(!Role::parse(policy, 14).allows("post_sale"));
    assert!(Role::parse(policy, 14).allows("ledger"));
    assert!(!Role::parse(policy, 99).allows("ledger"));
    assert!(!Role::parse("bad", 10).allows("ledger"));
    assert!(!Role::Owner.allows("unknown"));
}

#[test]
fn workspace_permissions() {
    for command in ["workspace_info", "business_name"] {
        assert!(Role::Viewer.allows(command));
        assert!(Role::Bookkeeper.allows(command));
        assert!(Role::Owner.allows(command));
        assert!(!Role::Denied.allows(command));
    }
    for command in [
        "open_workspace_file",
        "create_workspace_file",
        "save_workspace_as",
        "save_business_name",
    ] {
        assert!(Role::Owner.allows(command));
        assert!(!Role::Bookkeeper.allows(command));
        assert!(!Role::Viewer.allows(command));
        assert!(!Role::Denied.allows(command));
    }
}
