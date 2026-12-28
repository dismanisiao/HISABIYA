mod contacts;
mod database;
mod expenses;
mod inventory;
mod ledger;
mod payments;
mod purchases;
mod reports;
mod sales;
mod stock_changes;
mod workspace;
use tauri::Manager;
use tauri_plugin_dialog::{DialogExt, MessageDialogKind};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            workspace::workspace_info,
            workspace::business_name,
            workspace::save_business_name,
            workspace::create_workspace_file,
            workspace::open_workspace_file,
            workspace::save_workspace_as,
            ledger::ledger,
            payments::payment_register,
            payments::post_payment,
            sales::post_sale,
            sales::sales_summary,
            sales::sales_history,
            purchases::post_purchase,
            purchases::purchase_history,
            contacts::list_contacts,
            contacts::save_contact,
            inventory::products,
            inventory::create_product,
            inventory::stock_value,
            stock_changes::post_stock_change,
            stock_changes::add_product_unit,
            reports::trial_balance,
            ledger::create_account,
            expenses::record_expense,
            ledger::post_entry
        ])
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            // Finish migrations before the UI can request business data.
            let directory = app.path().app_local_data_dir()?;
            match tauri::async_runtime::block_on(workspace::WorkspaceDb::open(&directory)) {
                Ok(workspace) => {
                    app.manage(workspace);
                }
                Err(error) => {
                    eprintln!("Could not open HISABIYA workspace: {error}");
                    if let Some(window) = app.get_webview_window("main") {
                        let _ = window.hide();
                    }
                    let handle = app.handle().clone();
                    app.dialog()
                        .message(format!("{error}\n\nClose HISABIYA and retry after correcting the problem. If the file was moved, restore it to its original location."))
                        .title("Cannot open accounting file")
                        .kind(MessageDialogKind::Error)
                        .show(move |_| handle.exit(1));
                }
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while building tauri application");
}
