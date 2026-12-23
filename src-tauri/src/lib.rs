mod contacts;
mod database;
mod expenses;
mod inventory;
mod ledger;
mod payments;
mod purchases;
mod reports;
mod sales;
mod workspace;
use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            workspace::workspace_info,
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
            reports::trial_balance,
            reports::sme::sme_statements,
            ledger::create_account,
            expenses::record_expense,
            ledger::post_entry,
            ledger::post_split_entry,
            ledger::reverse_manual_journal
        ])
        .plugin(tauri_plugin_dialog::init())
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
            let workspace =
                tauri::async_runtime::block_on(workspace::WorkspaceDb::open(&directory))
                    .map_err(std::io::Error::other)?;
            app.manage(workspace);
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while building tauri application");
}
